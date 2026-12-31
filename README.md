# NTS wrapped

Your 2026 on [NTS Radio](https://www.nts.live): hours, shows, genres and artists. An unofficial fan project, not made by NTS.

**[Make yours, or see an example](https://alexkatsalukha.com/nts)**

![Preview with a globe and example figures: 189 hours, top genre Ambient](site/card.png)

## How it works

1. You run a [small script](site/collector.js) on nts.live, where you are signed in. It only reads your play history.
2. It opens the page with the list of your plays, and your browser does the rest.

It never sees your password, and your plays are never sent to this site's server. There are no accounts and no cookies. The server keeps [daily totals](counts.js) of visits and wrappeds made, and nothing about visitors.

If you make a link to your report, your browser [encrypts it](site/lib/link.js) first. The server keeps the encrypted copy for a year or until you delete it, and cannot open it, because the key is only in the link.

It counts archive episodes you played for a minute or more. Live radio is not in NTS history, so it is not included.

## Run it yourself

With Node 20 or later, run `npm start` and open `http://localhost:4100/nts`. There is nothing to install. The totals are at `/stats`. Set `DATA_DIR` to a folder to keep them between restarts and to turn on report links.

The typeface is [Archivo](site/fonts/OFL.txt), under the SIL Open Font License. The globe uses city data from [GeoNames](https://www.geonames.org), under CC BY 4.0, and land shapes from [Natural Earth](https://www.naturalearthdata.com).
