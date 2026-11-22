import { useEffect, useEffectEvent, useId, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { Paddle } from '../types/paddle.ts'
import { paddleImageSrc, paddleSourceUrl, selectFeaturedPaddles } from '../data/paddles.ts'
import { Link } from 'react-router'
import './PaddleCarousel.css'

const palette = [
  ['#e3eddd', '#385342'], ['#f2e6d3', '#896039'], ['#dce7ed', '#3e596b'],
  ['#e9dfe7', '#715268'], ['#e9ead7', '#65713a'], ['#e5e0d8', '#60554a'],
]

function trackGeometry(element: HTMLDivElement | null, count: number) {
  const card = element?.querySelector<HTMLElement>('.paddle-card')
  if (!element || !card) return null
  const gap = Number.parseFloat(getComputedStyle(element).columnGap) || 16
  const step = card.offsetWidth + gap
  const visibleCards = Math.max(1, Math.round((element.clientWidth + gap) / step))
  return { element, step, last: Math.max(0, count - visibleCards) }
}

function PaddleArtwork({ index }: { index: number }) {
  const id = useId()
  return (
    <svg className="paddle-artwork" viewBox="0 0 260 210" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <pattern id={id} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <path d="M0 0V5" stroke="currentColor" strokeOpacity=".12" />
        </pattern>
      </defs>
      <circle cx="130" cy="100" r="77" fill="currentColor" opacity=".07" />
      <ellipse cx="139" cy="190" rx="49" ry="7" fill="currentColor" opacity=".1" />
      <g transform={`rotate(${index % 2 ? 14 : -14} 130 110)`}>
        <path d="M111 132H149L141 152V184Q130 191 119 184V152Z" fill="#272d28" />
        <path d="M119 158L141 164M119 166L141 172M119 174L141 180" stroke="#fff" strokeOpacity=".3" strokeWidth="2" />
        <path d="M93 29Q130 17 167 29Q183 37 183 58V108Q181 128 149 142H111Q79 128 77 108V58Q77 37 93 29Z" fill="currentColor" stroke="#ffffff" strokeOpacity=".65" strokeWidth="3" />
        <path d="M93 29Q130 17 167 29Q183 37 183 58V108Q181 128 149 142H111Q79 128 77 108V58Q77 37 93 29Z" fill={`url(#${id})`} />
        <path d="M95 48H165M95 56H147" stroke="#fff" strokeOpacity=".28" strokeWidth="2" />
        <path d="M116 94L130 74L144 94L130 114Z" stroke="#fff" strokeOpacity=".7" strokeWidth="2" />
      </g>
      <circle cx="206" cy="162" r="13" fill="currentColor" opacity=".6" />
      <g fill="#fff" opacity=".65"><circle cx="202" cy="157" r="2" /><circle cx="211" cy="161" r="2" /><circle cx="201" cy="166" r="2" /></g>
    </svg>
  )
}

function PaddleVisual({ paddle, index }: { paddle: Paddle; index: number }) {
  const [failed, setFailed] = useState<string | null>(null)
  const src = paddleImageSrc(paddle)
  const photo = src && src !== failed
  return <>{photo ? <img className="paddle-photo" src={src} alt={paddle.model} width={260} height={210} loading="lazy" onError={() => setFailed(src)} /> : <PaddleArtwork index={index} />}<span className="paddle-illustration-label">{photo ? 'PRODUCT IMAGE' : 'PADDLE ILLUSTRATION'}</span></>
}

export default function PaddleCarousel({ paddles, error, onRetry }: { paddles: Paddle[] | null; error: boolean; onRetry: () => void }) {
  const headingId = useId()
  const trackId = useId()
  const section = useRef<HTMLElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const position = useRef(0)
  const featured = selectFeaturedPaddles(paddles ?? [], 6)
  const count = featured.length
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  const [playing, setPlaying] = useState(() => !(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false))
  const [hovered, setHovered] = useState(false)
  const [visible, setVisible] = useState(true)
  const [documentVisible, setDocumentVisible] = useState(() => document.visibilityState !== 'hidden')

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!media) return
    const change = () => {
      setReducedMotion(media.matches)
      if (media.matches) setPlaying(false)
    }
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  useEffect(() => {
    const change = () => setDocumentVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', change)
    return () => document.removeEventListener('visibilitychange', change)
  }, [])
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || !section.current) return
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: .15 })
    observer.observe(section.current)
    return () => observer.disconnect()
  }, [])

  const advance = (direction: number) => {
    const dimensions = trackGeometry(track.current, count)
    if (!dimensions) return
    const { element, step, last } = dimensions
    const next = position.current + direction
    position.current = next > last ? 0 : next < 0 ? last : next
    element.scrollTo({ left: position.current * step, behavior: reducedMotion ? 'instant' : 'smooth' })
  }
  const autoAdvance = useEffectEvent(() => advance(1))
  useEffect(() => {
    if (!playing || reducedMotion || hovered || !visible || !documentVisible || count < 2) return
    const timer = window.setInterval(autoAdvance, 4000)
    return () => window.clearInterval(timer)
  }, [playing, reducedMotion, hovered, visible, documentVisible, count])

  return (
    <section ref={section} className="wrap discovery-section paddle-carousel" aria-labelledby={headingId} aria-roledescription="carousel" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <div className="section-heading">
        <div><p className="eyebrow">FIND YOUR NEXT PADDLE</p><h2 id={headingId}>Popular Paddles</h2></div>
        {count > 0 && !error && <div className="paddle-controls">
          <button type="button" className="paddle-playback" aria-controls={trackId} aria-label={playing && !reducedMotion ? 'Pause automatic scrolling' : 'Start automatic scrolling'} disabled={reducedMotion || count < 2} onClick={() => setPlaying(value => !value)}>{playing && !reducedMotion ? 'Ⅱ Pause' : '▷ Start'}</button>
          <button type="button" className="paddle-arrow" aria-controls={trackId} aria-label="Previous paddles" disabled={count < 2} onFocus={() => setPlaying(false)} onClick={() => advance(-1)}>←</button>
          <button type="button" className="paddle-arrow" aria-controls={trackId} aria-label="Next paddles" disabled={count < 2} onFocus={() => setPlaying(false)} onClick={() => advance(1)}>→</button>
        </div>}
      </div>
      <p className="paddle-intro">A starting point for your next game. Explore a different brand with every paddle.</p>
      {error ? <div className="paddle-state"><p role="alert">We couldn’t load the paddle collection.</p><button type="button" className="btn" onClick={onRetry}>Try again</button></div>
        : paddles === null ? <p className="paddle-state" role="status">Loading paddles…</p>
        : count === 0 ? <p className="paddle-state">No paddles available yet. Check back soon.</p>
        : <>
          <div ref={track} id={trackId} className="paddle-track" role="list" aria-label="Featured paddles. Use left and right arrow keys to browse." tabIndex={0}
            onFocusCapture={() => setPlaying(false)}
            onPointerDown={() => setPlaying(false)}
            onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) { event.preventDefault(); advance(event.key === 'ArrowRight' ? 1 : -1) } }}
            onScroll={() => { const dimensions = trackGeometry(track.current, count); if (dimensions) position.current = Math.max(0, Math.min(dimensions.last, Math.round(dimensions.element.scrollLeft / dimensions.step))) }}>
            {featured.map((paddle, index) => {
              const source = paddleSourceUrl(paddle.sourceUrl)
              return <div key={paddle.id} className="paddle-card" role="listitem" style={{ '--paddle-tint': palette[index][0], '--paddle-ink': palette[index][1] } as CSSProperties}>
                <div className="paddle-visual"><span className="paddle-brand">{paddle.brand}</span><span className="paddle-number" aria-hidden="true">0{index + 1}</span><PaddleVisual paddle={paddle} index={index} /></div>
                <div className="paddle-card-body"><h3>{paddle.model}</h3><p className="paddle-price">{new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 2 }).format(paddle.pricePhp)} <span>est.</span></p>
                  <p className="paddle-specs">{paddle.specs || paddle.productReference || 'Explore the brand for paddle details.'}</p>
                  {paddle.specs && paddle.productReference && <p className="paddle-reference">{paddle.productReference}</p>}
                  {paddle.image && paddleSourceUrl(paddle.image.pageUrl || paddle.image.sourceUrl) && <a className="paddle-image-source" href={paddleSourceUrl(paddle.image.pageUrl || paddle.image.sourceUrl)!} target="_blank" rel="noopener noreferrer" aria-label={`Buy Here: ${paddle.model} (opens in a new tab)`}>Buy Here <span aria-hidden="true">↗</span></a>}
                  {source ? <a className="paddle-source" href={source} target="_blank" rel="noopener noreferrer" aria-label={`Explore ${paddle.brand} source (opens in a new tab)`}>Explore {paddle.brand} <span aria-hidden="true">↗</span></a> : <span className="paddle-source-unavailable">Source unavailable</span>}
                </div>
              </div>
            })}
          </div>
          <div className="paddle-footer"><p>Swipe or use the arrows to explore.</p><p>Estimated PHP prices · Check brand sources for current details.</p><Link className="paddle-all" to="/paddles">Compare all paddles →</Link></div>
        </>}
    </section>
  )
}
