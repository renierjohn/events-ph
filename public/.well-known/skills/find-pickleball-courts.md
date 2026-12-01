---
name: find-pickleball-courts
description: Find pickleball courts in the Philippines (hours, phone, rating, directions) and compare pickleball paddles, using the Events PH public JSON data.
---

# Find pickleball courts in the Philippines

Use the public, read-only JSON served by [Events PH](https://events-ph.com/). No authentication is needed.

## Search anything (fastest)

Call `https://events-ph.com/api/search?q=<query>&limit=<1-50>` with the user's words. One query covers courts, paddles and FireLab guides, and phrases become filters:

- Courts: a city or court name plus `open now`, `open tonight`, `open late`, `open 24 hours`, `best`, `most reviewed`.
- Paddles: spec words `soft`, `hard`, `foam`, `carbon`, `16mm`, `elongated`, `lightweight`, `power`, `control`, `spin`, `beginner`, and price `cheap`, `premium`, `under 5k`.

The response's `understood` field shows which filters were applied; `links.results` is the page to send the user to.

## Find courts

1. Fetch [the court index](https://events-ph.com/courts/index.json). Each item has `slug`, `name`, `rating`, `reviews`, `city`, `province`, `coordinates` (`lat`, `lng`), `thumbnail` and `address`.
2. Filter by `name`, `city` or `address` (case-insensitive), or sort by distance from the user's `coordinates`.
3. For details, fetch `https://events-ph.com/courts/<slug>/meta.json`: `hours` (per weekday), `phone`, `website`, `mapsUrl`, `images`.
4. Link the user to the court page: `https://events-ph.com/courts/<slug>`.

## Compare paddles

Fetch [the paddle catalog](https://events-ph.com/paddle.json) for models, specs and estimated PHP prices, or send the user to [the paddle comparison page](https://events-ph.com/paddles?q=<text>).

## Notes

- Hours come from Google Maps; tell the user to confirm with the venue.
- Prices are estimates in PHP; check the brand source for current pricing.
