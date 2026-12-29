# WCA Pre-Competition Tools

https://tools.speedcubingaustria.at/pre-comp-tools/

A static page for WCA competition organisers. Pick a competition, then:

- **Overlaps**: see who is registered for events that run at the same time
- **Attendance**: see which competitors come on which days
- **Timetable**: preview the schedule and download it as an A4 landscape PDF
- **Assignments**: see who scrambles, runs and judges in each group, download it as an A4 PDF, tap who is there and see who helped most
- **Live**: see the most personal records and the closest misses to the next round

Data comes live from the public WCA API. There is no login; overlap sets and marks are saved in your browser. Only marks shared with a team go through a small server, see [worker/README.md](worker/README.md).

## Development

Requires Node 24.

```sh
npm install
npm run dev
npm run build
```

## Deployment

Pushing to `main` publishes to https://tools.speedcubingaustria.at/pre-comp-tools/ through GitHub Pages.
See [FEATURES.md](FEATURES.md) for the full feature list and code layout.
