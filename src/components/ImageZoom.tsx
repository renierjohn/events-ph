import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'

const MIN = 1
const MAX = 5
type View = { scale: number; x: number; y: number }
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/**
 * Full-screen image viewer with interactive zoom: wheel / pinch / buttons / double-click to zoom,
 * drag to pan, arrow keys to pan, + / - / 0 keys, Escape to close.
 */
export function ImageZoom({ src, alt, caption, onClose }: { src: string; alt: string; caption?: string; onClose: () => void }) {
  const [view, setView] = useState<View>({ scale: 1, x: 0, y: 0 })
  const stage = useRef<HTMLDivElement>(null)
  const image = useRef<HTMLImageElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{ distance: number; scale: number; x: number; y: number; cx: number; cy: number } | null>(null)
  const dragged = useRef(false)

  /** Keep the image covering the stage once zoomed: no panning past its edges. */
  const bound = useCallback((next: View): View => {
    const el = stage.current, img = image.current
    const scale = clamp(next.scale, MIN, MAX)
    if (!el || !img || scale === 1) return { scale, x: 0, y: 0 }
    const maxX = Math.max(0, (img.offsetWidth * scale - el.clientWidth) / 2)
    const maxY = Math.max(0, (img.offsetHeight * scale - el.clientHeight) / 2)
    return { scale, x: clamp(next.x, -maxX, maxX), y: clamp(next.y, -maxY, maxY) }
  }, [])

  /** Zoom to `scale`, keeping the point (px, py) — relative to the stage centre — fixed under the cursor/fingers. */
  const zoomAt = useCallback((scale: number, px = 0, py = 0, from?: View) => {
    setView(current => {
      const base = from ?? current
      const target = clamp(scale, MIN, MAX)
      const ratio = target / base.scale
      return bound({ scale: target, x: px - (px - base.x) * ratio, y: py - (py - base.y) * ratio })
    })
  }, [bound])

  const centreOffset = (clientX: number, clientY: number) => {
    const rect = stage.current!.getBoundingClientRect()
    return { px: clientX - rect.left - rect.width / 2, py: clientY - rect.top - rect.height / 2 }
  }

  // Wheel needs a non-passive listener to stop the page scrolling.
  useEffect(() => {
    const el = stage.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const { px, py } = centreOffset(e.clientX, e.clientY)
      setView(current => {
        const target = clamp(current.scale * Math.exp(-e.deltaY * 0.0025), MIN, MAX)
        const ratio = target / current.scale
        return bound({ scale: target, x: px - (px - current.x) * ratio, y: py - (py - current.y) * ratio })
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [bound])

  // Modal behaviour: lock scroll, inert the app, trap focus, restore focus on close.
  useEffect(() => {
    const returnFocus = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const root = document.getElementById('root')
    const wasInert = root?.inert ?? false
    if (root) root.inert = true
    closeButton.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      const step = 60
      if (e.key === 'Escape') { e.preventDefault(); onClose() }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); setView(v => bound({ ...v, scale: v.scale * 1.5, x: v.x * 1.5, y: v.y * 1.5 })) }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); setView(v => bound({ scale: v.scale / 1.5, x: v.x / 1.5, y: v.y / 1.5 })) }
      else if (e.key === '0') { e.preventDefault(); setView({ scale: 1, x: 0, y: 0 }) }
      else if (e.key.startsWith('Arrow')) {
        e.preventDefault()
        const dx = e.key === 'ArrowLeft' ? step : e.key === 'ArrowRight' ? -step : 0
        const dy = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0
        setView(v => bound({ ...v, x: v.x + dx, y: v.y + dy }))
      } else if (e.key === 'Tab') {
        const buttons = dialog.current?.querySelectorAll<HTMLElement>('button, a[href]')
        if (!buttons?.length) return
        const first = buttons[0], last = buttons[buttons.length - 1]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
    window.addEventListener('keydown', onKey)
    const onResize = () => setView(v => bound(v))
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
      document.body.style.overflow = previousOverflow
      if (root) root.inert = wasInert
      returnFocus?.focus()
    }
  }, [bound, onClose])

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    dragged.current = false
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      const { px, py } = centreOffset((a.x + b.x) / 2, (a.y + b.y) / 2)
      gesture.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), scale: view.scale, x: view.x, y: view.y, cx: px, cy: py }
    }
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const previous = pointers.current.get(e.pointerId)
    if (!previous) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2 && gesture.current) {
      const [a, b] = [...pointers.current.values()]
      const g = gesture.current
      dragged.current = true
      zoomAt(g.scale * (Math.hypot(a.x - b.x, a.y - b.y) / g.distance), g.cx, g.cy, { scale: g.scale, x: g.x, y: g.y })
    } else if (pointers.current.size === 1 && view.scale > 1) {
      const dx = e.clientX - previous.x, dy = e.clientY - previous.y
      if (Math.abs(dx) + Math.abs(dy) > 1) dragged.current = true
      setView(v => bound({ ...v, x: v.x + dx, y: v.y + dy }))
    }
  }
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId)
    if (pointers.current.size < 2) gesture.current = null
  }
  const onDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const { px, py } = centreOffset(e.clientX, e.clientY)
    if (view.scale > 1) setView({ scale: 1, x: 0, y: 0 })
    else zoomAt(2.5, px, py)
  }

  const percent = Math.round(view.scale * 100)
  return createPortal(
    <div className="lightbox zoom-lightbox" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="lightbox-dialog zoom-dialog" ref={dialog} role="dialog" aria-modal="true" aria-label={`Zoomed image: ${alt}`}>
        <button ref={closeButton} type="button" className="lightbox-close" aria-label="Close image" onClick={onClose}>✕</button>
        <div ref={stage} className={`zoom-stage${view.scale > 1 ? ' zoomed' : ''}`}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
          onDoubleClick={onDoubleClick}>
          <img ref={image} src={src} alt={alt} draggable={false}
            style={{ transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})` }} />
        </div>
        {caption && <p className="zoom-caption">{caption}</p>}
        <div className="lightbox-toolbar zoom-toolbar">
          <button type="button" className="btn" aria-label="Zoom out" disabled={view.scale <= MIN} onClick={() => zoomAt(view.scale / 1.5)}>−</button>
          <span className="zoom-level" role="status" aria-live="polite">{percent}%</span>
          <button type="button" className="btn" aria-label="Zoom in" disabled={view.scale >= MAX} onClick={() => zoomAt(view.scale * 1.5)}>+</button>
          <button type="button" className="btn" disabled={view.scale === 1} onClick={() => setView({ scale: 1, x: 0, y: 0 })}>Reset</button>
        </div>
        <p className="lightbox-help">Scroll, pinch or double-click to zoom · drag to move · Escape to close</p>
      </div>
    </div>, document.body,
  )
}
