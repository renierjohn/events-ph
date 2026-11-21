import { useEffect, useRef, useState } from 'react'
import type * as Leaflet from 'leaflet'
import type { NearbyCourt } from '../data/courts.ts'
import type { Court } from '../types/court.ts'

type Props = {
  court: Court
  nearby: NearbyCourt[]
  radiusKm: number
  /** Slug of the card being hovered; its pin is highlighted. */
  highlight: string | null
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** Leaflet + OpenStreetMap, loaded only once the map scrolls into view. */
export function NearbyMap({ court, nearby, radiusKm, highlight }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<Leaflet.Map | null>(null)
  const pins = useRef(new Map<string, Leaflet.Marker>())
  const fit = useRef<() => void>(() => {})
  // Without IntersectionObserver (old browsers), load right away.
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined')
  const [full, setFull] = useState(false)

  useEffect(() => {
    const el = box.current
    if (!el || visible) return
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setVisible(true), { rootMargin: '300px' })
    io.observe(el)
    return () => io.disconnect()
  }, [visible])

  useEffect(() => {
    if (!visible || !box.current) return
    let cancelled = false
    void Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]).then(([mod]) => {
      const L = (mod as unknown as { default?: typeof Leaflet }).default ?? (mod as unknown as typeof Leaflet)
      if (cancelled || !box.current) return
      const { lat, lng } = court.coordinates
      // A view must exist before circle.getBounds() can project the radius.
      const m = L.map(box.current, { scrollWheelZoom: false, zoomControl: false }).setView([lat, lng], 13)
      L.control.zoom({ position: 'bottomright' }).addTo(m)
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(m)
      const circle = L.circle([lat, lng], {
        radius: radiusKm * 1000,
        color: '#16a34a',
        weight: 2,
        dashArray: '6 6',
        fillColor: '#16a34a',
        fillOpacity: 0.06,
        interactive: false,
      }).addTo(m)
      L.marker([lat, lng], {
        icon: L.divIcon({ className: '', html: '<div class="pin-here"><span>🏓</span></div>', iconSize: [40, 48], iconAnchor: [20, 46] }),
        zIndexOffset: 1000,
        title: court.name,
      })
        .addTo(m)
        .bindPopup(`<strong>${esc(court.name)}</strong><br><span class="muted">You are here</span>`)
      pins.current.clear()
      nearby.forEach(({ court: c, km }, i) => {
        const marker = L.marker([c.coordinates.lat, c.coordinates.lng], {
          icon: L.divIcon({ className: '', html: `<div class="pin-num">${i + 1}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] }),
          title: c.name,
        })
          .addTo(m)
          .bindPopup(
            `<strong>${esc(c.name)}</strong><br><span class="muted">${km < 1 ? Math.round(km * 1000) + ' m' : km.toFixed(1) + ' km'} away</span>` +
              `<br><a href="/courts/${esc(c.slug)}">View court →</a>`,
          )
        pins.current.set(c.slug, marker)
      })
      fit.current = () => m.fitBounds(circle.getBounds(), { padding: [16, 16] })
      fit.current()
      map.current = m
    })
    return () => {
      cancelled = true
      map.current?.remove()
      map.current = null
    }
  }, [visible, court, nearby, radiusKm])

  useEffect(() => {
    for (const [slug, marker] of pins.current) {
      const el = marker.getElement()?.querySelector('.pin-num')
      el?.classList.toggle('active', slug === highlight)
      marker.setZIndexOffset(slug === highlight ? 900 : 0)
    }
  }, [highlight])

  useEffect(() => {
    const t = setTimeout(() => {
      map.current?.invalidateSize()
      fit.current()
    }, 50)
    if (!full) return () => clearTimeout(t)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setFull(false)
    window.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(t)
      window.removeEventListener('keydown', onKey)
    }
  }, [full])

  return (
    <div className={`nmap${full ? ' nmap-full' : ''}`}>
      <div className="nmap-chips">
        <span className="chip-map">
          <i className="dot dot-court" /> Courts ({nearby.length})
        </span>
        <button type="button" className="chip-map" onClick={() => fit.current()}>
          ↺ Reset
        </button>
        <span className="chip-map">
          <i className="dot dot-ring" /> Within {radiusKm} km
        </span>
      </div>
      <button
        type="button"
        className="nmap-full-btn"
        aria-label={full ? 'Exit full screen' : 'Full screen'}
        onClick={() => setFull((f) => !f)}
      >
        {full ? '✕' : '⛶'}
      </button>
      <div ref={box} className="nmap-canvas" role="region" aria-label={`Map of courts near ${court.name}`} />
    </div>
  )
}
