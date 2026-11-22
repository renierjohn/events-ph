import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type * as Leaflet from 'leaflet'
import type { NearbyCourt } from '../data/courts.ts'
import { pinPopupHtml } from '../data/popup.ts'
import type { Coordinates, Court } from '../types/court.ts'

type Props = ({ court: Court; location?: never } | { court?: never; location: Coordinates }) & {
  nearby: NearbyCourt[]
  radiusKm: number
  /** Slug of the card being hovered; its pin is highlighted. */
  highlight: string | null
  /** Open over the entire viewport rather than expanding within the page. */
  fullscreen?: boolean
}

// Pan the map so the whole popup (photo included) clears the chips at the top.
const POPUP = { minWidth: 240, maxWidth: 240, className: 'pin-pop', autoPanPaddingTopLeft: [12, 96] as [number, number], autoPanPaddingBottomRight: [12, 12] as [number, number] }

/** Leaflet + OpenStreetMap, loaded only once the map scrolls into view. */
export function NearbyMap({ court, location, nearby, radiusKm, highlight, fullscreen = false }: Props) {
  const mapId = useId()
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<Leaflet.Map | null>(null)
  const container = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const previousModal = useRef(false)
  const pins = useRef(new Map<string, Leaflet.Marker>())
  const fit = useRef<() => void>(() => {})
  // Without IntersectionObserver (old browsers), load right away.
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined')
  const [full, setFull] = useState(false)
  const modal = full && fullscreen

  useEffect(() => {
    if (modal || previousModal.current) toggle.current?.focus()
    previousModal.current = modal
  }, [modal])

  useEffect(() => {
    if (!modal) return
    const root = document.getElementById('root')
    const wasInert = root?.inert ?? false
    const overflow = document.body.style.overflow
    if (root) root.inert = true
    document.body.style.overflow = 'hidden'
    const trapFocus = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const controls = [...(container.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])') ?? [])]
        .filter(el => !el.closest('[hidden], [aria-hidden="true"]') && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden')
      if (!controls.length) return
      const first = controls[0], last = controls[controls.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    window.addEventListener('keydown', trapFocus)
    return () => {
      window.removeEventListener('keydown', trapFocus)
      if (root) root.inert = wasInert
      document.body.style.overflow = overflow
    }
  }, [modal])

  useEffect(() => {
    const el = box.current
    if (!el || visible) return
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setVisible(true), { rootMargin: '300px' })
    io.observe(el)
    return () => io.disconnect()
  }, [visible, modal])

  useEffect(() => {
    if (!visible || !box.current) return
    let cancelled = false
    void Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]).then(([mod]) => {
      const L = (mod as unknown as { default?: typeof Leaflet }).default ?? (mod as unknown as typeof Leaflet)
      if (cancelled || !box.current) return
      const { lat, lng } = court ? court.coordinates : location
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
      const origin = L.marker([lat, lng], {
        icon: L.divIcon({ className: court ? '' : 'location-marker', html: court ? '<div class="pin-here"><span><img src="/logo.png" alt="" width="26" height="26"></span></div>' : '<div class="pin-location"><span></span></div>', iconSize: [40, 48], iconAnchor: court ? [20, 46] : [20, 24] }),
        zIndexOffset: 1000,
        interactive: Boolean(court),
        keyboard: Boolean(court),
        title: court ? court.name : 'Your location',
        alt: court ? court.name : 'Your location',
      })
        .addTo(m)
      if (court) origin.bindPopup(pinPopupHtml(court), POPUP)
      else origin.bindTooltip('Your location', { direction: 'top' })
      pins.current.clear()
      nearby.forEach(({ court: c, km }, i) => {
        const marker = L.marker([c.coordinates.lat, c.coordinates.lng], {
          icon: L.divIcon({ className: '', html: `<div class="pin-num">${i + 1}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] }),
          title: c.name,
          alt: c.name,
        })
          .addTo(m)
          .bindPopup(pinPopupHtml(c, km), POPUP)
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
  }, [visible, court, location, nearby, radiusKm, modal])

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

  const content = (
    <div ref={container} className={`nmap${modal ? ' nmap-full' : full ? ' nmap-expanded' : ''}`} role={modal ? 'dialog' : undefined} aria-modal={modal ? true : undefined} aria-label={modal ? 'Nearby courts map' : undefined}>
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
        ref={toggle}
        type="button"
        className="nmap-full-btn"
        aria-label={fullscreen ? full ? 'Exit full screen' : 'Enter full screen' : full ? 'Collapse map' : 'Expand map'}
        aria-expanded={full}
        aria-controls={mapId}
        onClick={() => setFull((f) => !f)}
      >
        {full ? '✕' : '⛶'}
      </button>
      <div id={mapId} ref={box} className="nmap-canvas" role="region" aria-label={court ? `Map of courts near ${court.name}` : 'Map of courts near your location'} />
    </div>
  )
  return modal ? createPortal(content, document.body) : content
}
