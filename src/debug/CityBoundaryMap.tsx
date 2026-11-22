import { useEffect, useRef, useState } from 'react'
import type * as Leaflet from 'leaflet'
import { api, type CourtSummary } from './api.ts'
import { hasArea, pointInGeometry, type Boundary } from './geo.ts'

type Props = {
  city: string
  province: string
  courts: CourtSummary[]
  /** Adds the given courts to the page selection so the bulk editor can set their city. */
  onSelect: (slugs: string[]) => void
}

const pin = (color: string) =>
  `<span style="display:block;width:14px;height:14px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 0 0 1px rgb(0 0 0 / .35)"></span>`

/** City group map: pins every court, draws the OSM boundary for a place and lists the courts that fall outside it. */
export function CityBoundaryMap({ city, province, courts, onSelect }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<Leaflet.Map | null>(null)
  const lib = useRef<typeof Leaflet | null>(null)
  const markers = useRef<Map<string, Leaflet.Marker>>(new Map())
  const shape = useRef<Leaflet.GeoJSON | null>(null)
  const [visible, setVisible] = useState(false)
  const [ready, setReady] = useState(false)
  const [place, setPlace] = useState([city, province].filter(Boolean).join(', '))
  const [boundary, setBoundary] = useState<Boundary | null>(null)
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null })
  const [picked, setPicked] = useState<Set<string>>(new Set())

  const located = courts.filter((c) => c.coordinates)
  const outside = boundary && hasArea(boundary.geojson) ? located.filter((c) => !pointInGeometry(c.coordinates!.lat, c.coordinates!.lng, boundary.geojson)) : []
  const outsideKey = outside.map((c) => c.slug).join(',')

  // Every city group starts open, so only build maps that scroll into view.
  useEffect(() => {
    const el = box.current
    if (!el || visible) return
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setVisible(true), { rootMargin: '200px' })
    io.observe(el)
    return () => io.disconnect()
  }, [visible])

  useEffect(() => {
    if (!visible || !box.current) return
    let cancelled = false
    const pins = markers.current
    void Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]).then(([mod]) => {
      const L = (mod as unknown as { default?: typeof Leaflet }).default ?? (mod as unknown as typeof Leaflet)
      if (cancelled || !box.current) return
      const m = L.map(box.current, { scrollWheelZoom: false })
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(m)
      lib.current = L
      map.current = m
      setReady(true)
    })
    return () => {
      cancelled = true
      map.current?.remove()
      map.current = null
      pins.clear()
      shape.current = null
      setReady(false)
    }
  }, [visible])

  // (Re)draw pins whenever the court list or the out-of-bound set changes.
  useEffect(() => {
    const L = lib.current
    const m = map.current
    if (!ready || !L || !m) return
    markers.current.forEach((mk) => mk.remove())
    markers.current.clear()
    const out = new Set(outsideKey.split(','))
    for (const c of located) {
      const bad = out.has(c.slug)
      const mk = L.marker([c.coordinates!.lat, c.coordinates!.lng], {
        icon: L.divIcon({ className: '', html: pin(bad ? '#dc2626' : '#16a34a'), iconSize: [18, 18], iconAnchor: [9, 9] }),
        title: c.name,
        zIndexOffset: bad ? 500 : 0,
      })
        .addTo(m)
        .bindTooltip(`${c.name}${bad ? ' (outside)' : ''}`)
      markers.current.set(c.slug, mk)
    }
    if (!shape.current && located.length) m.fitBounds(L.latLngBounds(located.map((c) => [c.coordinates!.lat, c.coordinates!.lng])), { padding: [24, 24], maxZoom: 15 })
    // located is derived from courts; outsideKey captures the boundary result.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, courts, outsideKey])

  // Draw the boundary and frame it together with the pins.
  useEffect(() => {
    const L = lib.current
    const m = map.current
    if (!ready || !L || !m) return
    shape.current?.remove()
    shape.current = null
    if (!boundary) return
    const layer = L.geoJSON(boundary.geojson as GeoJSON.GeoJsonObject, { style: { color: '#2563eb', weight: 2, fillOpacity: 0.08 }, interactive: false }).addTo(m)
    shape.current = layer
    const bounds = layer.getBounds()
    for (const c of located) bounds.extend([c.coordinates!.lat, c.coordinates!.lng])
    m.fitBounds(bounds, { padding: [24, 24] })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, boundary])

  // Default to every out-of-bound court picked.
  useEffect(() => setPicked(new Set(outsideKey ? outsideKey.split(',') : [])), [outsideKey])

  const check = async () => {
    setState({ busy: true, error: null })
    try {
      setBoundary(await api.boundary(place.trim()))
      setState({ busy: false, error: null })
    } catch (e) {
      setBoundary(null)
      setState({ busy: false, error: (e as Error).message })
    }
  }

  const focus = (slug: string) => {
    const mk = markers.current.get(slug)
    if (!mk || !map.current) return
    map.current.setView(mk.getLatLng(), Math.max(map.current.getZoom(), 15))
    mk.openTooltip()
  }

  return (
    <div className="dbg-citymap">
      <form
        className="dbg-row"
        onSubmit={(e) => {
          e.preventDefault()
          if (place.trim()) void check()
        }}
      >
        <input value={place} placeholder="Place, e.g. Dumaguete, Negros Oriental" aria-label={`Boundary place for ${city}`} onChange={(e) => setPlace(e.target.value)} />
        <button className="btn" disabled={state.busy || !place.trim()}>
          {state.busy ? 'Loading…' : 'Check boundary'}
        </button>
        {courts.length > located.length && <span className="muted small">{courts.length - located.length} without coordinates</span>}
      </form>
      <div ref={box} className="dbg-citymap-map" />
      {state.error && <p className="dbg-error">{state.error}</p>}
      {boundary && (
        <div className="dbg-citymap-result">
          <div className="muted small">Boundary: {boundary.name}</div>
          {outside.length === 0 ? (
            <p className="dbg-ok">All {located.length} courts are inside this boundary.</p>
          ) : (
            <>
              <div className="dbg-row">
                <strong className="dbg-warn">{outside.length} out of bound</strong>
                <button type="button" className="btn btn-primary" disabled={!picked.size} onClick={() => onSelect([...picked])}>
                  Select {picked.size} for bulk update
                </button>
              </div>
              <ul className="dbg-list">
                {outside.map((c) => (
                  <li key={c.slug}>
                    <label className="dbg-check">
                      <input
                        type="checkbox"
                        checked={picked.has(c.slug)}
                        onChange={(e) =>
                          setPicked((prev) => {
                            const next = new Set(prev)
                            if (e.target.checked) next.add(c.slug); else next.delete(c.slug)
                            return next
                          })
                        }
                      />
                      {c.name}
                    </label>
                    <span className="dbg-row">
                      <span className="muted small">{c.address}</span>
                      <button type="button" className="dbg-link" onClick={() => focus(c.slug)}>
                        Show
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  )
}
