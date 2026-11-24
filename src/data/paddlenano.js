/**
 * paddlenano.js — tiny rule-based "nano model" that rates and compares paddles
 * from the free-text `specs` in public/paddle-summary.json.
 *
 * Metrics (0–10, higher = more of that trait):
 *   power       Drive speed — ball exit velocity on full swings (serves, baseline drives).
 *   pop         Punch-volley speed — rebound off short, compact swings at the kitchen.
 *   control     Control & dwell time — how long the ball stays on the face / shock absorption.
 *   handSpeed   Maneuverability — driven by swingweight (<115 quick, 120+ heavy plow-through).
 *   spin        RPM potential + grit (2,200+ RPM = high spin). Also reports grit durability.
 *   forgiveness Sweet-spot stability — driven by twistweight (6.5+ = stable on off-center hits).
 *
 * Measured numbers (swing weight, twist weight, RPM) are used when the specs list them;
 * otherwise they are estimated from thickness, core, face, shape and weight and flagged `estimated`.
 *
 * Usage (app / worker): import { rate, compare } from './paddlenano.js' — works on any `{ id, specs }`.
 *   const model = createModel(paddles); model.compare('slk-halo-power', 'slk-halo-control', 'crbn3')
 *
 * Usage (CLI, reads public/paddle-summary.json):
 *   bun run paddles:compare <id|partial-id> <id|partial-id> [...]
 *   bun run paddles:compare --top power 10
 */

export const METRICS = {
  power: { label: 'Power (Drive Speed)', unit: null },
  pop: { label: 'Pop (Punch Volley Speed)', unit: null },
  control: { label: 'Control & Dwell Time', unit: null },
  handSpeed: { label: 'Hand Speed (Maneuverability)', unit: 'swingweight' },
  spin: { label: 'Spin (RPM & Grit Durability)', unit: 'rpm' },
  forgiveness: { label: 'Forgiveness (Sweet Spot Stability)', unit: 'twistweight' },
}
const KEYS = Object.keys(METRICS)

const clamp = (v, lo = 0, hi = 10) => Math.min(hi, Math.max(lo, v))
const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d
const avg = xs => xs.reduce((a, b) => a + b, 0) / xs.length
const num = s => Number(String(s).replace(/,/g, ''))

/* ------------------------------------------------------------------ parsing */

/** Extract structured features from a free-text spec string. */
export function parseSpecs(specs = '') {
  const t = String(specs)
  const f = { raw: t }

  // Thickness (mm). Variants like "10mm/13mm/16mm" are averaged.
  const mm = [...t.matchAll(/(?<![\d.])(\d{1,2}(?:\.\d)?)\s*mm/gi)].map(m => num(m[1])).filter(v => v >= 8 && v <= 22)
  if (mm.length) { f.thicknessMm = round(avg(mm)); if (new Set(mm).size > 1) f.thicknessVariants = [...new Set(mm)] }

  // Weight (oz, or grams → oz).
  const ozRange = t.match(/(?<![±\d.]\s?)(\d{1,2}(?:\.\d+)?)\s*(?:oz)?\s*[-–]\s*(\d{1,2}(?:\.\d+)?)\s*oz/i)
  const ozOne = t.match(/(?<![±\d.]\s?)(\d{1,2}(?:\.\d+)?)\s*oz/i)
  const grams = t.match(/(\d{3})\s*(?:±\s*\d+\s*)?g\b/i)
  if (ozRange) f.weightOz = round(avg([num(ozRange[1]), num(ozRange[2])]), 2)
  else if (ozOne) f.weightOz = num(ozOne[1])
  else if (grams) f.weightOz = round(num(grams[1]) / 28.35, 2)
  if (f.weightOz && (f.weightOz < 6 || f.weightOz > 11)) delete f.weightOz
  if (!f.weightOz && /midweight|mid-weight/i.test(t)) f.weightOz = 8.0
  else if (!f.weightOz && /lightweight|light weight/i.test(t)) f.weightOz = 7.7

  // Lab numbers.
  const sw = t.match(/swing\s*(?:wt|weight)\.?\s*:?\s*(\d{2,3})(?:\s*[-–]\s*(\d{2,3}))?/i)
  if (sw) f.swingweight = sw[2] ? avg([num(sw[1]), num(sw[2])]) : num(sw[1])
  const tw = t.match(/twist\s*(?:wt|weight)\.?\s*:?\s*(\d+(?:\.\d+)?)/i)
  if (tw) f.twistweight = num(tw[1])
  const rpm = t.match(/(\d{1,2},?\d{3})\s*rpm/i)
  if (rpm) f.rpm = num(rpm[1])

  // Dimensions → shape (inches or cm).
  const dimIn = t.match(/(1[4-7](?:\.\d+)?)\s*(?:"|in)?\s*(?:L)?\s*x\s*(\d(?:\.\d+)?)\s*(?:"|in)?/i)
  const dimCm = t.match(/(\d{2}(?:\.\d+)?)\s*x\s*(\d{2}(?:\.\d+)?)\s*cm/i)
  if (dimIn) { f.lengthIn = num(dimIn[1]); f.widthIn = num(dimIn[2]) }
  else if (dimCm) { f.lengthIn = round(num(dimCm[1]) / 2.54, 2); f.widthIn = round(num(dimCm[2]) / 2.54, 2) }

  const shapes = new Set()
  if (/elongat|dynasty|invikta|crbn ?1|\bpower shape/i.test(t)) shapes.add('elongated')
  if (/hybrid/i.test(t)) shapes.add('hybrid')
  if (/wide\s?body|\bquad\b|traditional|tempo|\bepic\b|\bhyper\b/i.test(t)) shapes.add('widebody')
  if (!shapes.size && f.lengthIn) shapes.add(f.lengthIn >= 16.4 ? 'elongated' : f.widthIn >= 7.9 ? 'widebody' : 'hybrid')
  if (shapes.size) f.shape = shapes.size === 1 ? [...shapes][0] : 'multiple'
  if (shapes.size > 1) f.shapeVariants = [...shapes]

  // Face material.
  if (/kevlar|aramid/i.test(t)) f.face = 'kevlar'
  else if (/titanium/i.test(t)) f.face = 'titanium'
  else if (/t[78]00|toray|raw\s*(?:t\d+\s*)?carbon|carbon\s*x|florek/i.test(t)) f.face = /t800/i.test(t) ? 't800-carbon' : 'raw-carbon'
  else if (/3k|12k|18k|carbon/i.test(t)) f.face = 'woven-carbon'
  else if (/fiberglass|fibreglass|glass/i.test(t)) f.face = 'fiberglass'
  else if (/\bwood|\bply\b|-ply/i.test(t)) f.face = 'wood'
  f.hybridFace = /carbon/i.test(t) && /fiberglass|glass/i.test(t)
  f.rawFace = /\braw\b/i.test(t)

  // Core.
  if (/nomex/i.test(t)) f.core = 'nomex'
  else if (/purefoam|trufoam|reactcore|boomcore|floating\s*(?:foam|core)|gen[- ]?\d\s*(?:floating\s*)?foam|foam\s*(?:core|hybrid)|mpp-?z|\bfoam\b(?!-injected|\s*perimeter|\s*edge)/i.test(t)) f.core = 'foam'
  else if (/honeycomb|polypropylene|\bpp\b|polymer/i.test(t)) f.core = 'honeycomb'
  else if (/sstcore|rib structure/i.test(t)) f.core = 'ribbed-polymer'
  else if (f.face === 'wood') f.core = 'wood'
  f.evaRing = /eva/i.test(t)

  // Construction.
  f.thermoformed = /thermo-?formed|unibody/i.test(t)
  f.doubleThermo = /double[- ]thermo/i.test(t)
  f.foamPerimeter = /foam\s*(?:perimeter|-injected|edge)|edgeless|therafoam/i.test(t)
  f.adjustableMoi = /adjustable\s*moi|weight\s*system/i.test(t)
  f.throatDampening = /dampen|air dynamic throat|shock/i.test(t)

  // Surface / grit.
  if (/infinigrit/i.test(t)) f.grit = /ultra/i.test(t) ? 'infinigrit-ultra' : 'infinigrit'
  else if (/sharktooth|groove/i.test(t)) f.grit = 'grooved'
  else if (/gritbite|grit|sand|coating/i.test(t)) f.grit = 'coated-grit'
  else if (/textur|spin tech|rough/i.test(t)) f.grit = 'textured'
  else if (f.rawFace) f.grit = 'raw-carbon'

  // Marketing / play-style hints.
  f.hints = {
    power: /\bpower\b|powerflex|plow/i.test(t),
    control: /\bcontrol\b/i.test(t),
    spin: /\bspin\b/i.test(t),
    pop: /\bpop\b|plush power/i.test(t),
    beginner: /beginner|recreational|starter/i.test(t),
    forgiving: /forgiv|large sweet spot|stability/i.test(t),
  }
  return f
}

/* ------------------------------------------------------------------ scoring */

function addAll(s, reasons, d, why) {
  for (const k of KEYS) if (d[k]) { s[k] += d[k]; reasons[k].push(`${why} (${d[k] > 0 ? '+' : ''}${round(d[k])})`) }
}

const FACE = {
  'kevlar':       { power: 0.8, pop: 1.2, spin: 1.0, control: 0.2, forgiveness: 0.3 },
  'titanium':     { power: 1.2, pop: 1.0, control: -0.6 },
  't800-carbon':  { spin: 1.6, control: 1.0, pop: 0.3 },
  'raw-carbon':   { spin: 1.5, control: 1.0 },
  'woven-carbon': { spin: 0.4, control: 0.6 },
  'fiberglass':   { power: 1.0, pop: 1.0, control: -0.8, spin: -0.6 },
  'wood':         { power: -3.5, pop: -1.5, control: -1.0, spin: -2.5, handSpeed: -1.5 },
}
const CORE = {
  'foam':           { power: 1.0, pop: 1.2, control: 0.4, forgiveness: 0.8 },
  'honeycomb':      { control: 0.6, pop: -0.3 },
  'nomex':          { power: 1.0, pop: 1.3, control: -0.8 },
  'ribbed-polymer': { power: 0.6, pop: 0.8, forgiveness: 0.4 },
  'wood':           { power: -1.0, control: -0.5, forgiveness: -1.0 },
}
const GRIT = {
  'infinigrit-ultra': { spin: 1.6, durability: 'high' },
  'infinigrit':       { spin: 1.2, durability: 'high' },
  'grooved':          { spin: 1.3, durability: 'high' },
  'raw-carbon':       { spin: 0.6, durability: 'medium' },
  'textured':         { spin: 0.7, durability: 'medium' },
  'coated-grit':      { spin: 0.8, durability: 'low' },
}

/** Rate one paddle `{ id, specs }`. Returns scores, measures, reasons and confidence. */
export function rate(paddle) {
  const f = parseSpecs(paddle.specs)
  const s = Object.fromEntries(KEYS.map(k => [k, 5]))
  const r = Object.fromEntries(KEYS.map(k => [k, []]))

  // Thickness: thin = fast/poppy, thick = dwell/control.
  if (f.thicknessMm) {
    const d = f.thicknessMm - 14
    addAll(s, r, { power: -d * 0.4, pop: -d * 0.35, control: d * 0.45, forgiveness: d * 0.15 }, `${f.thicknessMm}mm core`)
  }
  if (f.face) addAll(s, r, FACE[f.face], `${f.face} face`)
  if (f.hybridFace) addAll(s, r, { pop: 0.4, power: 0.3, spin: -0.3 }, 'carbon + fiberglass hybrid face')
  if (f.core) addAll(s, r, CORE[f.core], `${f.core} core`)
  if (f.evaRing) addAll(s, r, { power: 0.5, pop: 0.4 }, 'EVA foam/ring')
  if (f.thermoformed) addAll(s, r, { power: 0.8, pop: 0.6, forgiveness: 0.5, control: -0.3 }, 'thermoformed/unibody')
  if (f.doubleThermo) addAll(s, r, { power: 0.3, pop: 0.2 }, 'double-thermoformed')
  if (f.foamPerimeter) addAll(s, r, { forgiveness: 0.6, power: 0.2 }, 'foam-injected edge')
  if (f.adjustableMoi) addAll(s, r, { forgiveness: 0.5 }, 'adjustable MOI')
  if (f.throatDampening) addAll(s, r, { control: 0.5 }, 'throat/shock dampening')
  if (f.grit) addAll(s, r, { spin: GRIT[f.grit].spin }, `${f.grit} surface`)

  if (f.shape === 'elongated') addAll(s, r, { power: 0.8, spin: 0.3, handSpeed: -0.5, forgiveness: -0.8 }, 'elongated shape')
  if (f.shape === 'widebody') addAll(s, r, { power: -0.4, handSpeed: 0.5, forgiveness: 0.8, control: 0.3 }, 'widebody shape')

  if (f.weightOz) {
    const d = clamp(f.weightOz - 8.0, -1, 1)
    addAll(s, r, { power: d * 1.2, forgiveness: d * 0.9, handSpeed: -d * 1.5 }, `${f.weightOz} oz`)
  }

  const h = f.hints
  if (h.power && !h.control) addAll(s, r, { power: 0.7, pop: 0.3 }, 'power-oriented model')
  if (h.control && !h.power) addAll(s, r, { control: 0.7, power: -0.3 }, 'control-oriented model')
  if (h.spin) addAll(s, r, { spin: 0.4 }, 'marketed for spin')
  if (h.pop) addAll(s, r, { pop: 0.4 }, 'marketed for pop')
  if (h.beginner) addAll(s, r, { forgiveness: 0.6, power: -0.4, spin: -0.4 }, 'beginner-oriented')
  if (h.forgiving) addAll(s, r, { forgiveness: 0.5 }, 'large/stable sweet spot')

  // Swingweight → hand speed.
  const lenFactor = f.shape === 'elongated' ? 4 : f.shape === 'widebody' ? -3 : 0
  const swEst = 112 + ((f.weightOz ?? 8.0) - 8.0) * 12 + lenFactor + (f.adjustableMoi ? 1 : 0)
  const swVal = f.swingweight ?? round(swEst, 0)
  const swScore = clamp(10 - (swVal - 100) * 0.32)
  const swW = f.swingweight ? 0.75 : 0.4
  s.handSpeed = s.handSpeed * (1 - swW) + swScore * swW
  s.power += clamp(swVal - 112, -10, 10) * 0.1
  r.handSpeed.push(`swingweight ${swVal}${f.swingweight ? '' : ' (est.)'}: ${swVal < 115 ? 'quick' : swVal >= 120 ? 'heavy plow-through' : 'balanced'}`)

  // Twistweight → forgiveness.
  const twEst = 6.2 + (f.shape === 'widebody' ? 0.5 : f.shape === 'elongated' ? -0.35 : 0)
    + (f.foamPerimeter ? 0.2 : 0) + (f.adjustableMoi ? 0.2 : 0) + ((f.weightOz ?? 8.0) - 8.0) * 0.4
  const twVal = f.twistweight ?? round(twEst, 2)
  const twScore = clamp(5 + (twVal - 6.0) * 4)
  const twW = f.twistweight ? 0.75 : 0.35
  s.forgiveness = s.forgiveness * (1 - twW) + twScore * twW
  r.forgiveness.push(`twistweight ${twVal}${f.twistweight ? '' : ' (est.)'}: ${twVal >= 6.5 ? 'stable off-center' : 'twists on mishits'}`)

  // RPM ↔ spin.
  if (f.rpm) { s.spin = s.spin * 0.25 + clamp((f.rpm - 1500) / 100) * 0.75; r.spin.push(`measured ${f.rpm} RPM`) }

  const scores = Object.fromEntries(KEYS.map(k => [k, round(clamp(s[k]))]))
  const rpmVal = f.rpm ?? Math.round((1500 + scores.spin * 100) / 10) * 10

  const signals = ['thicknessMm', 'face', 'core', 'shape', 'weightOz', 'grit', 'swingweight', 'twistweight', 'rpm']
    .filter(k => f[k] !== undefined).length + (f.thermoformed ? 1 : 0)
  const confidence = round(clamp(signals / 7, 0, 1), 2)

  const pc = scores.power - scores.control
  const style = pc >= 1.5 ? 'power' : pc <= -1.5 ? 'control' : 'all-court'

  return {
    id: paddle.id,
    style,
    scores,
    measures: {
      swingweight: { value: swVal, estimated: !f.swingweight },
      twistweight: { value: twVal, estimated: !f.twistweight },
      rpm: { value: rpmVal, estimated: !f.rpm, highSpin: rpmVal >= 2200 },
      spinDurability: f.grit ? GRIT[f.grit].durability : 'unknown',
    },
    confidence,
    features: f,
    reasons: r,
  }
}

/* ---------------------------------------------------------------- comparing */

/** Compare 2+ paddles `{ id, specs }`. Ties are margins < 0.3. */
export function compare(...paddles) {
  const rated = paddles.flat().map(p => (p.scores ? p : rate(p)))
  if (rated.length < 2) throw new Error('compare() needs at least 2 paddles')
  const metrics = {}
  const wins = Object.fromEntries(rated.map(p => [p.id, 0]))
  for (const k of KEYS) {
    const ranking = [...rated].sort((a, b) => b.scores[k] - a.scores[k]).map(p => ({ id: p.id, score: p.scores[k] }))
    const margin = round(ranking[0].score - ranking[1].score)
    const tie = margin < 0.3
    if (!tie) wins[ranking[0].id]++
    metrics[k] = { label: METRICS[k].label, winner: tie ? null : ranking[0].id, margin, ranking }
  }
  const overall = Object.entries(wins).sort((a, b) => b[1] - a[1])
  const summary = KEYS.map(k => {
    const m = metrics[k]
    return m.winner ? `${m.label}: ${m.winner} by ${m.margin}` : `${m.label}: even`
  })
  return { paddles: rated, metrics, wins: Object.fromEntries(overall), summary }
}

/** Bind the model to a dataset (array of `{ id, specs }`, e.g. paddle-summary.json). */
export function createModel(data) {
  const byId = new Map(data.map(p => [p.id, p]))
  const cache = new Map()
  const find = q => {
    if (byId.has(q)) return byId.get(q)
    const hit = data.find(p => p.id.includes(q))
    if (!hit) throw new Error(`No paddle matches "${q}"`)
    return hit
  }
  const get = q => {
    const p = find(q)
    if (!cache.has(p.id)) cache.set(p.id, rate(p))
    return cache.get(p.id)
  }
  return {
    rate: get,
    compare: (...ids) => compare(ids.flat().map(get)),
    top: (metric, n = 10) => {
      if (!METRICS[metric]) throw new Error(`Unknown metric "${metric}". Use: ${KEYS.join(', ')}`)
      return data.map(p => get(p.id)).sort((a, b) => b.scores[metric] - a.scores[metric]).slice(0, n)
    },
    all: () => data.map(p => get(p.id)),
  }
}
