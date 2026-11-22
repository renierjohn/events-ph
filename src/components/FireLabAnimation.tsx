import { useEffect, useState } from 'react'
import type { FireLabAnimationKind } from '../data/firelab.ts'
import './FireLabAnimation.css'

const LABELS: Record<FireLabAnimationKind, string> = {
  rally: 'Animated court: the serve and return each bounce once before players volley, and nobody volleys inside the kitchen.',
  scoring: 'Animated scoreboard calling a doubles score: serving team, receiving team, then server number.',
  shoes: 'Animated court shoe shuffling side to side, showing lateral support and a herringbone sole.',
  dupr: 'Animated DUPR rating scale from 2 to 8: a rating marker moves up after beating a stronger team, up a little after a close loss to a stronger team, and down after a big loss to a weaker team.',
  paddle: 'Animated paddle changing shape: a standard shape with a big sweet spot for control, an elongated shape with a smaller sweet spot for power, then a hybrid shape for all-court play.',
  erne: 'Animated court: during a dink rally near the sideline, a player steps around the corner of the kitchen without touching it and volleys the ball from outside the court next to the net, an Erne.',
  starter: 'Animated beginner checklist: court shoes, the four key rules, a warm-up, serve and dink practice, then beginner open play, each ticked off in turn.',
  safety: 'Animated court: a lob goes over a player at the kitchen line. Running straight backward is crossed out; instead the player turns sideways and shuffles back to reach the ball safely.',
  strategy: 'Animated court: the serving team hits a third shot drop into the kitchen, moves up together to the kitchen line, then both teams dink.',
}

/**
 * Article animation. Full size: plays on load with a Pause/Play button (WCAG 2.2.2), still for reduced motion.
 * Compact (list cards): decorative and still until `playing` (card hovered or focused).
 */
export default function FireLabAnimation({ kind, compact = false, playing: playingProp }: { kind: FireLabAnimationKind; compact?: boolean; playing?: boolean }) {
  const reduced = useReducedMotion()
  const [paused, setPaused] = useState(false)
  const playing = !reduced && (compact ? !!playingProp : !paused)
  const scene = kind === 'rally' ? <Rally /> : kind === 'scoring' ? <Scoring compact={compact} playing={playing} /> : kind === 'shoes' ? <Shoes /> : kind === 'dupr' ? <Dupr /> : kind === 'paddle' ? <Paddle /> : kind === 'erne' ? <Erne /> : kind === 'starter' ? <Starter /> : kind === 'safety' ? <Safety /> : <Strategy />
  if (compact) return <div className={`fl-anim fl-anim-${kind} fl-anim-compact${playing ? '' : ' fl-paused'}`} aria-hidden="true">{scene}</div>
  return (
    <figure className="fl-figure">
      <div className={`fl-anim fl-anim-${kind}${playing ? '' : ' fl-paused'}`} role="img" aria-label={LABELS[kind]}>{scene}</div>
      {!reduced && (
        <button type="button" className="fl-toggle" aria-pressed={paused} onClick={() => setPaused(p => !p)}>
          <span aria-hidden="true">{paused ? '▶' : '❚❚'}</span>{paused ? 'Play animation' : 'Pause animation'}
        </button>
      )}
    </figure>
  )
}

/** Top-down court: serve → bounce 1 → return → bounce 2 → volley at the kitchen line. */
function Rally() {
  return (
    <svg viewBox="0 0 440 220" aria-hidden="true">
      <rect className="fl-court" x="10" y="10" width="420" height="200" rx="6" />
      {/* kitchen (non-volley zone) on both sides of the net */}
      <rect className="fl-kitchen" x="185" y="10" width="35" height="200" />
      <rect className="fl-kitchen" x="220" y="10" width="35" height="200" />
      <line className="fl-line" x1="10" y1="110" x2="185" y2="110" />
      <line className="fl-line" x1="255" y1="110" x2="430" y2="110" />
      <line className="fl-net" x1="220" y1="4" x2="220" y2="216" />
      <text className="fl-label" x="220" y="200" textAnchor="middle">KITCHEN</text>
      {/* players */}
      <circle className="fl-player fl-player-a" cx="30" cy="160" r="9" />
      <circle className="fl-player fl-player-b" cx="410" cy="60" r="9" />
      {/* bounce markers */}
      <g className="fl-bounce fl-bounce-1"><circle cx="350" cy="55" r="12" /><text x="350" y="59" textAnchor="middle">1</text></g>
      <g className="fl-bounce fl-bounce-2"><circle cx="95" cy="150" r="12" /><text x="95" y="154" textAnchor="middle">2</text></g>
      <g className="fl-ball-track"><circle className="fl-ball" r="6" /></g>
      <text className="fl-caption fl-cap-1" x="220" y="38" textAnchor="middle">Serve bounces</text>
      <text className="fl-caption fl-cap-2" x="220" y="38" textAnchor="middle">Return bounces</text>
      <text className="fl-caption fl-cap-3" x="220" y="38" textAnchor="middle">Now you can volley</text>
    </svg>
  )
}

// A short doubles game, called the way the server says it (serving – receiving – server).
const CALLS: { score: [number, number, number]; note: string }[] = [
  { score: [0, 0, 2], note: 'Start: one server for the first team' },
  { score: [1, 0, 2], note: 'Serving team wins the rally: +1' },
  { score: [2, 0, 2], note: 'Server switches sides and serves again' },
  { score: [0, 2, 1], note: 'Side out: the other team serves' },
  { score: [1, 2, 1], note: 'Point to the serving team' },
  { score: [1, 2, 2], note: 'Server 1 loses: partner serves' },
  { score: [2, 1, 1], note: 'Side out: score is flipped for the new server' },
]

function useReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)'
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && (window.matchMedia?.(query).matches ?? false))
  useEffect(() => {
    const media = window.matchMedia?.(query)
    if (!media) return
    const onChange = () => setReduced(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])
  return reduced
}

function Scoring({ compact, playing }: { compact: boolean; playing: boolean }) {
  const [step, setStep] = useState(0)
  useEffect(() => {
    if (!playing) return
    const id = window.setInterval(() => setStep(s => (s + 1) % CALLS.length), 1800)
    return () => window.clearInterval(id)
  }, [playing])
  const { score, note } = CALLS[step]
  const labels = ['Serving', 'Receiving', 'Server #']
  return (
    <div className="fl-board" aria-hidden="true">
      <div className="fl-digits">
        {score.map((n, i) => (
          <div className="fl-digit-wrap" key={i}>
            <span className={`fl-digit${i === 2 ? ' fl-digit-server' : ''}`} key={`${step}-${n}`}>{n}</span>
            <span className="fl-digit-label">{labels[i]}</span>
          </div>
        ))}
      </div>
      {!compact && <p className="fl-note" key={step}>{note}</p>}
    </div>
  )
}

/** Side view of a court shoe shuffling sideways, with a herringbone outsole. */
function Shoes() {
  return (
    <svg viewBox="0 0 440 220" aria-hidden="true">
      <defs>
        <pattern id="fl-herringbone" width="12" height="10" patternUnits="userSpaceOnUse">
          <path d="M0 10 L6 0 L12 10" className="fl-tread" />
        </pattern>
      </defs>
      <line className="fl-ground" x1="20" y1="176" x2="420" y2="176" />
      <g className="fl-arrows">
        <path d="M70 120 l-24 0 m0 0 l10 -8 m-10 8 l10 8" />
        <path d="M370 120 l24 0 m0 0 l-10 -8 m10 8 l-10 8" />
      </g>
      <g className="fl-shoe">
        <ellipse className="fl-shadow" cx="220" cy="180" rx="95" ry="6" />
        <g className="fl-shoe-body">
          {/* outsole with herringbone tread */}
          <path className="fl-sole" d="M128 160 H312 Q326 160 326 168 Q326 176 312 176 H136 Q124 176 124 168 Q124 160 128 160 Z" />
          <path d="M132 164 H318 V174 H132 Z" fill="url(#fl-herringbone)" />
          {/* midsole */}
          <path className="fl-midsole" d="M128 148 H316 Q328 150 326 160 H124 Q122 150 128 148 Z" />
          {/* upper */}
          <path className="fl-upper" d="M132 148 Q128 104 156 96 L196 90 Q214 74 236 72 L250 72 Q262 104 300 120 Q326 130 322 148 Z" />
          {/* reinforced toe cap and lateral support strap */}
          <path className="fl-toe" d="M290 117 Q324 128 322 148 L286 148 Q290 132 290 117 Z" />
          <path className="fl-strap" d="M182 92 Q206 120 200 148" />
          <path className="fl-strap" d="M220 82 Q246 118 238 148" />
          <path className="fl-laces" d="M240 78 L262 98 M248 76 L270 96 M256 76 L276 94" />
          <path className="fl-heel" d="M132 148 Q128 108 152 98 L160 148 Z" />
        </g>
      </g>
      <text className="fl-label" x="220" y="204" textAnchor="middle">LATERAL SUPPORT · HERRINGBONE GRIP</text>
    </svg>
  )
}

/** Top-down court: third shot drop lands in the kitchen, the serving team moves up together, then a dink exchange. */
function Strategy() {
  return (
    <svg viewBox="0 0 440 220" aria-hidden="true">
      <rect className="fl-court" x="10" y="10" width="420" height="200" rx="6" />
      <rect className="fl-kitchen" x="185" y="10" width="35" height="200" />
      <rect className="fl-kitchen fl-kitchen-target" x="220" y="10" width="35" height="200" />
      <line className="fl-line" x1="10" y1="110" x2="185" y2="110" />
      <line className="fl-line" x1="255" y1="110" x2="430" y2="110" />
      <line className="fl-net" x1="220" y1="4" x2="220" y2="216" />
      <text className="fl-label" x="220" y="200" textAnchor="middle">KITCHEN</text>
      {/* receiving team already at the kitchen line */}
      <circle className="fl-player fl-player-r" cx="268" cy="60" r="9" />
      <circle className="fl-player fl-player-r" cx="268" cy="160" r="9" />
      {/* serving team: starts at the baseline, moves up together */}
      <g className="fl-team"><circle className="fl-player" cx="30" cy="60" r="9" /><circle className="fl-player" cx="30" cy="160" r="9" />
        <line className="fl-rope" x1="30" y1="69" x2="30" y2="151" /></g>
      <g className="fl-drop-track"><circle className="fl-ball" r="6" /></g>
      <text className="fl-caption fl-cap-s1" x="220" y="38" textAnchor="middle">Third shot drop</text>
      <text className="fl-caption fl-cap-s2" x="220" y="38" textAnchor="middle">Move up together</text>
      <text className="fl-caption fl-cap-s3" x="220" y="38" textAnchor="middle">Dink and be patient</text>
    </svg>
  )
}

/** Erne: dink near the sideline, step around the kitchen corner, volley from outside the court by the net post. */
function Erne() {
  return (
    <svg viewBox="0 0 440 220" aria-hidden="true">
      <rect className="fl-court" x="10" y="10" width="420" height="160" rx="6" />
      <rect className="fl-kitchen" x="185" y="10" width="35" height="160" />
      <rect className="fl-kitchen" x="220" y="10" width="35" height="160" />
      <line className="fl-line" x1="10" y1="90" x2="185" y2="90" />
      <line className="fl-line" x1="255" y1="90" x2="430" y2="90" />
      <line className="fl-net" x1="220" y1="4" x2="220" y2="176" />
      <circle className="fl-post" cx="220" cy="176" r="4" />
      <text className="fl-label" x="220" y="122" textAnchor="middle">KITCHEN</text>
      <text className="fl-label fl-label-out" x="110" y="198" textAnchor="middle">OUTSIDE THE COURT</text>
      <circle className="fl-player fl-player-r" cx="268" cy="50" r="9" />
      <circle className="fl-player fl-player-r" cx="268" cy="140" r="9" />
      <circle className="fl-player" cx="175" cy="50" r="9" />
      <g className="fl-erne-player"><circle className="fl-player" cx="175" cy="140" r="9" /></g>
      <g className="fl-erne-track"><circle className="fl-ball" r="6" /></g>
      <text className="fl-caption fl-cap-e1" x="220" y="38" textAnchor="middle">Dinks near the sideline</text>
      <text className="fl-caption fl-cap-e2" x="220" y="38" textAnchor="middle">Step around the kitchen</text>
      <text className="fl-caption fl-cap-e3" x="220" y="38" textAnchor="middle">Volley from outside: Erne!</text>
    </svg>
  )
}

/** Lob safety: running straight backward is crossed out, then the player turns sideways and shuffles back. */
function Safety() {
  return (
    <svg viewBox="0 0 440 220" aria-hidden="true">
      <rect className="fl-court" x="10" y="10" width="420" height="200" rx="6" />
      <rect className="fl-kitchen" x="185" y="10" width="35" height="200" />
      <rect className="fl-kitchen" x="220" y="10" width="35" height="200" />
      <line className="fl-line" x1="10" y1="110" x2="185" y2="110" />
      <line className="fl-line" x1="255" y1="110" x2="430" y2="110" />
      <line className="fl-net" x1="220" y1="4" x2="220" y2="216" />
      <text className="fl-label" x="220" y="200" textAnchor="middle">KITCHEN</text>
      <circle className="fl-player fl-player-r" cx="300" cy="140" r="9" />
      {/* wrong: straight back, crossed out */}
      <g className="fl-backpedal">
        <line className="fl-arrow-bad" x1="160" y1="140" x2="80" y2="140" />
        <path className="fl-arrow-bad" d="M90 132 l-10 8 l10 8" />
        <path className="fl-cross" d="M108 128 l24 24 M132 128 l-24 24" />
      </g>
      {/* right: turn sideways, shuffle back on an angle */}
      <path className="fl-arrow-good fl-shuffle-path" d="M168 128 C150 100 120 84 90 76" />
      <g className="fl-safety-player"><circle className="fl-player" cx="175" cy="140" r="9" /></g>
      <g className="fl-safety-track"><circle className="fl-ball" r="6" /></g>
      <text className="fl-caption fl-cap-sa1" x="220" y="38" textAnchor="middle">Lob over your head</text>
      <text className="fl-caption fl-cap-sa2" x="220" y="38" textAnchor="middle">Never run backward</text>
      <text className="fl-caption fl-cap-sa3" x="220" y="38" textAnchor="middle">Turn sideways and shuffle</text>
    </svg>
  )
}

const STARTER_STEPS = ['Court shoes', 'Four key rules', 'Warm up', 'Serve and dink', 'Beginner open play']

/** Beginner checklist: each step is ticked off in turn. */
function Starter() {
  return (
    <svg viewBox="0 0 440 220" aria-hidden="true">
      {STARTER_STEPS.map((step, i) => (
        <g key={step} className={`fl-step fl-step-${i + 1}`} transform={`translate(120 ${30 + i * 34})`}>
          <rect className="fl-step-box" width="22" height="22" rx="6" />
          <path className="fl-step-tick" d="M5 11.5 l4.5 4.5 l8 -9" pathLength="1" />
          <text className="fl-step-text" x="36" y="16">{step}</text>
        </g>
      ))}
      <text className="fl-label" x="220" y="210" textAnchor="middle">YOUR FIRST MONTH</text>
    </svg>
  )
}

/** DUPR scale (2.000 to 8.000): the rating marker moves with each result. Changes are exaggerated so they are visible. */
function Dupr() {
  const ticks = [2, 3, 4, 5, 6, 7, 8]
  return (
    <svg viewBox="0 0 440 220" aria-hidden="true">
      <text className="fl-label" x="220" y="200" textAnchor="middle">DUPR RATING · 2.000 TO 8.000</text>
      <rect className="fl-dupr-track" x="40" y="118" width="360" height="12" rx="6" />
      <rect className="fl-dupr-fill" x="40" y="118" width="360" height="12" rx="6" />
      {ticks.map(t => (
        <g key={t}>
          <line className="fl-line" x1={40 + (t - 2) * 60} y1="136" x2={40 + (t - 2) * 60} y2="144" />
          <text className="fl-dupr-tick" x={40 + (t - 2) * 60} y="162" textAnchor="middle">{t}</text>
        </g>
      ))}
      <g className="fl-dupr-marker">
        <path className="fl-dupr-pin" d="M0 112 L-9 98 H9 Z" />
        <circle className="fl-dupr-dot" cx="0" cy="124" r="10" />
      </g>
      <text className="fl-caption fl-cap-d0" x="220" y="52" textAnchor="middle">Your rating: 3.500</text>
      <text className="fl-caption fl-cap-d1" x="220" y="52" textAnchor="middle">Beat a stronger team: up</text>
      <text className="fl-caption fl-cap-d2" x="220" y="52" textAnchor="middle">Close loss to a stronger team: up a little</text>
      <text className="fl-caption fl-cap-d3" x="220" y="52" textAnchor="middle">Big loss to a weaker team: down</text>
    </svg>
  )
}

/** Top-down paddle that changes shape: standard (control), elongated (power), hybrid (all-court). The sweet spot shrinks as the face gets longer. */
function Paddle() {
  return (
    <svg viewBox="0 0 440 220" aria-hidden="true">
      <g className="fl-pad-speed">
        <path d="M352 92 h44 M362 110 h52 M352 128 h44" />
      </g>
      <rect className="fl-pad-handle" x="52" y="98" width="96" height="24" rx="8" />
      <rect className="fl-pad-collar" x="140" y="94" width="14" height="32" rx="4" />
      <g className="fl-pad-face">
        <rect className="fl-pad-edge" x="150" y="56" width="180" height="108" rx="42" />
        <rect className="fl-pad-surface" x="157" y="63" width="166" height="94" rx="36" />
        <ellipse className="fl-pad-sweet" cx="246" cy="110" rx="34" ry="30" />
      </g>
      <text className="fl-caption fl-cap-p1" x="220" y="36" textAnchor="middle">Standard: big sweet spot, more control</text>
      <text className="fl-caption fl-cap-p2" x="220" y="36" textAnchor="middle">Elongated: more reach and power</text>
      <text className="fl-caption fl-cap-p3" x="220" y="36" textAnchor="middle">Hybrid: a bit of both</text>
      <text className="fl-label" x="220" y="200" textAnchor="middle">SHAPE · SWEET SPOT · POWER</text>
    </svg>
  )
}
