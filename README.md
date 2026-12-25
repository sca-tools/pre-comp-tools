# WCA Pre-Competition Tools

https://tools.speedcubingaustria.at/pre-comp-tools/

A static page for WCA competition organisers. Pick a competition, then:

- **Overlaps**: see who is registered for events that run at the same time
- **Attendance**: see which competitors come on which days
- **Timetable**: preview the schedule and download it as an A4 landscape PDF
- **Live**: see the most personal records and the closest misses to the next round

Data comes live from the public WCA API. There is no backend or login; overlap sets are saved in your browser.

## Development

Requires Node 24.

```sh
npm install
npm run dev      # local server
npm run build    # type-check and build to dist/
```

## Deployment

Pushing to `main` publishes to https://tools.speedcubingaustria.at/pre-comp-tools/ through GitHub Pages. Once per repository, set Settings → Pages → Source to "GitHub Actions".

The domain is configured in `sca-tools/sca-tools.github.io` and applies to every repository of the organisation, so leave the custom domain empty here and add no `CNAME` file. The path is the repository name.

See [FEATURES.md](FEATURES.md) for the full feature list and code layout.
