// Shares the marks of the Assignments tab within a team. Whoever has the code from the team's link can read and change
// them; creating a link, replacing it and deleting everything needs the admin password.
//
// Requests are POSTs with a JSON body, sent as text/plain: that spares the browser a preflight request each time.

interface Env {
  DB: D1Database;
  ADMIN_PASSWORD: string;
  ALLOWED_ORIGINS: string;
}

interface Change {
  key: string;
  marked: boolean;
  age: number | null; // ms since the tap, which doesn't depend on the phone's clock; null for marks from before the team
}

class RequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const MAX_BODY = 100_000;
const MAX_CHANGES = 200;
const MAX_MARKS = 10_000; // per competition; big championships need about 1,500
const MIN_PASSWORD = 12;

const isKey = (key: unknown): key is string => typeof key === "string" && key.length <= 160 && /^[a-z0-9-]+\/staff-[a-z]+\/[^\p{Cc}]+$/u.test(key);

async function sameSecret(a: string, b: string) {
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))));
  return crypto.subtle.timingSafeEqual(x, y);
}

async function requireAdmin({ ADMIN_PASSWORD }: Env, password: unknown) {
  if (!ADMIN_PASSWORD || ADMIN_PASSWORD.length < MIN_PASSWORD) throw new RequestError(500, "ADMIN_PASSWORD is missing or too short");
  if (typeof password !== "string" || !(await sameSecret(password, ADMIN_PASSWORD))) throw new RequestError(403, "Wrong password");
}

const newCode = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

// The code of the team's link, creating the team if needed. `renew` replaces the code, so the old link stops working.
async function share(env: Env, comp: string, { password, renew }: Record<string, unknown>) {
  await requireAdmin(env, password);
  const onConflict = renew === true ? "code = excluded.code" : "code = code";
  const team = await env.DB.prepare(`INSERT INTO teams (comp, code) VALUES (?, ?) ON CONFLICT (comp) DO UPDATE SET ${onConflict} RETURNING code`).bind(comp, newCode()).first<{ code: string }>();
  return { code: team!.code };
}

async function remove(env: Env, comp: string, { password }: Record<string, unknown>) {
  await requireAdmin(env, password);
  await env.DB.batch([env.DB.prepare("DELETE FROM marks WHERE comp = ?").bind(comp), env.DB.prepare("DELETE FROM teams WHERE comp = ?").bind(comp)]);
  return {};
}

// Takes a phone's taps and returns every change after `since`.
async function sync(env: Env, comp: string, { code, since, changes }: Record<string, unknown>) {
  const team = await env.DB.prepare("SELECT code, seq FROM teams WHERE comp = ?").bind(comp).first<{ code: string; seq: number }>();
  if (!team) throw new RequestError(410, "Not shared");
  if (typeof code !== "string" || !(await sameSecret(code, team.code))) throw new RequestError(403, "Wrong code");
  if (!Number.isSafeInteger(since) || !Array.isArray(changes) || changes.length > MAX_CHANGES) throw new RequestError(400, "Bad request");

  const now = Date.now();
  const taps = (changes as (Change | null)[]).map((change) => {
    const { key, marked, age } = change ?? {};
    if (!isKey(key) || typeof marked !== "boolean" || !(age === null || (typeof age === "number" && Number.isFinite(age)))) throw new RequestError(400, "Bad change");
    return { key, marked: Number(marked), at: age === null ? 0 : Math.round(now - Math.max(0, age)) };
  });
  if (taps.length > 0) {
    const { count } = (await env.DB.prepare("SELECT COUNT(*) AS count FROM marks WHERE comp = ?").bind(comp).first<{ count: number }>())!;
    if (count + taps.length > MAX_MARKS) throw new RequestError(413, "Too many marks");
    // One transaction, so nobody can read the new count without the marks. The code is checked again: the link may just have been replaced.
    // For each name the latest tap wins, whenever it arrives.
    await env.DB.batch([
      env.DB.prepare("UPDATE teams SET seq = seq + 1 WHERE comp = ? AND code = ?").bind(comp, code),
      env.DB
        .prepare(
          `INSERT INTO marks (comp, key, marked, tapped_at, seq)
           SELECT teams.comp, tap.value ->> 'key', tap.value ->> 'marked', tap.value ->> 'at', teams.seq
           FROM teams, json_each(?2) AS tap WHERE teams.comp = ?1 AND teams.code = ?3
           ON CONFLICT (comp, key) DO UPDATE SET marked = excluded.marked, tapped_at = excluded.tapped_at, seq = excluded.seq
           WHERE excluded.tapped_at >= marks.tapped_at`
        )
        .bind(comp, JSON.stringify(taps), code),
    ]);
  }

  // A count from before a team was deleted and shared again says nothing about the new one: start over.
  const from = (since as number) > team.seq ? 0 : since;
  const { results } = await env.DB.prepare("SELECT key, marked, seq FROM marks WHERE comp = ? AND seq > ?").bind(comp, from).all<{ key: string; marked: number; seq: number }>();
  return {
    seq: Math.max(team.seq, ...results.map(({ seq }) => seq)),
    marks: results.map(({ key, marked }) => ({ key, marked: marked === 1 })),
  };
}

const ACTIONS: Record<string, (env: Env, comp: string, body: Record<string, unknown>) => Promise<object>> = { share, sync, delete: remove };

async function handle(request: Request, env: Env): Promise<object> {
  const [, action, comp, rest] = new URL(request.url).pathname.split("/");
  if (!Object.hasOwn(ACTIONS, action) || !/^[A-Za-z0-9]{1,64}$/.test(comp ?? "") || rest !== undefined) throw new RequestError(404, "Not found");
  if (request.method !== "POST") throw new RequestError(405, "Use POST");
  const text = await request.text();
  if (text.length > MAX_BODY) throw new RequestError(413, "Too large");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new RequestError(400, "Bad JSON");
  }
  if (typeof body !== "object" || body === null) throw new RequestError(400, "Bad request");
  return ACTIONS[action](env, comp, body as Record<string, unknown>);
}

export default {
  async fetch(request, env) {
    const headers = new Headers({ "Cache-Control": "no-store", Vary: "Origin" });
    const origin = request.headers.get("Origin");
    if (origin && env.ALLOWED_ORIGINS.split(" ").includes(origin)) headers.set("Access-Control-Allow-Origin", origin);
    try {
      return Response.json(await handle(request, env), { headers });
    } catch (err) {
      if (!(err instanceof RequestError)) console.error(err);
      const { status, message } = err instanceof RequestError ? err : { status: 500, message: "Something went wrong" };
      return Response.json({ error: message }, { status, headers });
    }
  },
} satisfies ExportedHandler<Env>;
