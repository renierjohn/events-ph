import type { CourtIndexItem } from '../types/court.ts'
import { distanceLabel } from './courts.ts'

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

type PopupCourt = Pick<CourtIndexItem, 'slug' | 'name' | 'thumbnail' | 'rating' | 'reviews' | 'city'>

/** Leaflet popup for a map pin: photo on top, then name, rating, distance and a link. No `km` = the court itself. */
export function pinPopupHtml(c: PopupCourt, km?: number): string {
  const img = c.thumbnail
    ? `<img class="pop-img" src="${esc(c.thumbnail)}" alt="${esc(c.name)}" width="240" height="135" loading="lazy">`
    : `<div class="pop-img pop-img-empty card-img-empty"><img class="card-img-logo" src="/logo.png" alt="" width="64" height="64"></div>`
  const rating =
    c.rating != null
      ? `<span class="pop-rating">★ ${c.rating.toFixed(1)}${c.reviews != null ? ` <span class="pop-muted">(${c.reviews})</span>` : ''}</span>`
      : ''
  const meta = km != null ? `<span class="pop-muted">${distanceLabel(km)}</span>` : `<span class="pop-muted">You are here</span>`
  const link = km != null ? `<a class="pop-link" href="/courts/${esc(c.slug)}">View court →</a>` : ''
  return (
    `<div class="pop">${img}<div class="pop-body"><strong class="pop-name">${esc(c.name)}</strong>` +
    `<div class="pop-meta">${rating}${meta}</div>${link}</div></div>`
  )
}
