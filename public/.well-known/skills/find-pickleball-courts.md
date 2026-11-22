---
name: find-pickleball-courts
description: Find pickleball courts in the Philippines (hours, phone, rating, directions) and compare pickleball paddles, using the Events PH public JSON data.
---

# Find pickleball courts in the Philippines

Use the public, read-only JSON served by [Events PH](https://events-ph.com/). No authentication is needed.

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
