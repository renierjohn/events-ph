import { COMPARE_COLORS, METRIC_KEYS, METRIC_SHORT, paddleName, type PaddleComparison } from './paddleCompare.ts'

/**
 * Dependency-free 1200×630 PNG score chart for share previews (og:image).
 * Crawlers don't run JS and most reject SVG previews, so the worker rasterises the chart itself:
 * flat rectangles + a 5×7 bitmap font, deflated with the runtime's CompressionStream.
 */

export const IMAGE_W = 1200
export const IMAGE_H = 630

// 5×7 glyphs, one hex byte per row (low 5 bits, MSB = left column).
const FONT: Record<string, string> = {
  A: '0E1111111F1111', B: '1E11111E11111E', C: '0E11101010110E', D: '1C12111111121C',
  E: '1F10101E10101F', F: '1F10101E101010', G: '0E11101711110F', H: '1111111F111111',
  I: '0E04040404040E', J: '0702020202120C', K: '11121418141211', L: '1010101010101F',
  M: '111B1515111111', N: '11111915131111', O: '0E11111111110E', P: '1E11111E101010',
  Q: '0E11111115120D', R: '1E11111E141211', S: '0F10100E01011E', T: '1F040404040404',
  U: '1111111111110E', V: '11111111110A04', W: '1111111515150A', X: '11110A040A1111',
  Y: '1111110A040404', Z: '1F01020408101F',
  0: '0E11131519110E', 1: '040C040404040E', 2: '0E11010204081F', 3: '1F02040201110E',
  4: '02060A121F0202', 5: '1F101E0101110E', 6: '0608101E11110E', 7: '1F010204080808',
  8: '0E11110E11110E', 9: '0E11110F01020C',
  '.': '00000000000C0C', ',': '000000000C0408', '-': '0000001F000000', ':': '000C0C000C0C00',
  '/': '00010204081000', '&': '0C12140815120D', '(': '02040808080402', ')': '08040202020408',
  '+': '0004041F040400', "'": '0C040800000000', '·': '0000000C0C0000', '#': '0A0A1F0A1F0A0A',
  '%': '18190204081303', '?': '0E110102040004', '!': '04040404040004', '"': '0A0A0000000000', ' ': '00000000000000',
}
const GLYPHS = new Map(Object.entries(FONT).map(([ch, hex]) => [ch, Array.from({ length: 7 }, (_, i) => Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16))]))

type RGB = [number, number, number]
const hex = (c: string): RGB => [1, 3, 5].map(i => Number.parseInt(c.slice(i, i + 2), 16)) as RGB

class Canvas {
  readonly px: Uint8Array
  readonly w: number
  readonly h: number
  constructor(w: number, h: number, bg: RGB) {
    this.w = w
    this.h = h
    this.px = new Uint8Array(w * h * 3)
    this.rect(0, 0, w, h, bg)
  }
  rect(x: number, y: number, w: number, h: number, [r, g, b]: RGB) {
    const x0 = Math.max(0, Math.round(x)), y0 = Math.max(0, Math.round(y))
    const x1 = Math.min(this.w, Math.round(x + w)), y1 = Math.min(this.h, Math.round(y + h))
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
      const i = (yy * this.w + xx) * 3
      this.px[i] = r; this.px[i + 1] = g; this.px[i + 2] = b
    }
  }
  /** Draws upper-cased text; returns the advance width. Unknown glyphs render as blanks. */
  text(s: string, x: number, y: number, scale: number, color: RGB): number {
    let cx = x
    for (const ch of s.toUpperCase()) {
      const rows = GLYPHS.get(ch) ?? GLYPHS.get(' ')!
      rows.forEach((bits, ry) => { for (let rx = 0; rx < 5; rx++) if (bits & (16 >> rx)) this.rect(cx + rx * scale, y + ry * scale, scale, scale, color) })
      cx += 6 * scale
    }
    return cx - x
  }
}

export const textWidth = (s: string, scale: number) => [...s].length * 6 * scale
/** Truncates with "..." so the text fits `max` pixels at `scale`. */
export function fit(s: string, scale: number, max: number): string {
  const n = Math.floor(max / (6 * scale))
  return [...s].length <= n ? s : `${[...s].slice(0, Math.max(0, n - 3)).join('').trimEnd()}...`
}
/** Strips characters the bitmap font can't draw (accents are folded first). */
const ascii = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-')

const C = {
  bg: hex('#f7f5ef'), header: hex('#173b30'), white: hex('#ffffff'), text: hex('#1d2621'), muted: hex('#6b746e'),
  grid: hex('#e4e1d8'), panel: hex('#ffffff'), line: hex('#d9d5ca'), accent: hex('#b8e05a'),
}

/** Raw RGB pixels of the chart (exported for tests). */
export function drawCompareChart(result: PaddleComparison): Canvas {
  const cv = new Canvas(IMAGE_W, IMAGE_H, C.bg)
  const n = result.items.length
  const colors = COMPARE_COLORS.map(hex)

  // Header.
  cv.rect(0, 0, IMAGE_W, 84, C.header)
  cv.rect(0, 84, IMAGE_W, 6, C.accent)
  cv.text('PADDLE COMPARISON', 40, 28, 4, C.white)
  const site = 'EVENTS-PH.COM'
  cv.text(site, IMAGE_W - 40 - textWidth(site, 3), 32, 3, C.accent)

  // Chart: one row per metric, one bar per paddle (score 0–10).
  const chartX = 40, labelW = 214, barX = chartX + labelW, barMax = 430, top = 108, rowH = 82
  const barGap = n > 3 ? 2 : 5
  const barH = Math.floor((rowH - 6 - barGap * (n - 1)) / n)
  for (let t = 0; t <= 10; t += 2.5) cv.rect(barX + (barMax * t) / 10, top - 4, 1, rowH * 6, C.grid)
  METRIC_KEYS.forEach((k, r) => {
    const y = top + r * rowH
    const winner = result.metrics[k].winner
    cv.text(METRIC_SHORT[k], chartX, y + (rowH - 6) / 2 - 11, 3, C.text)
    if (r < 5) cv.rect(chartX, y + rowH - 3, labelW + barMax + 70, 1, C.line)
    result.paddles.forEach((p, i) => {
      const score = p.scores[k]
      const by = y + i * (barH + barGap)
      const w = Math.max(3, (barMax * score) / 10)
      cv.rect(barX, by, w, barH, colors[i])
      const label = score.toFixed(1)
      const ts = 2
      const ty = by + Math.round((barH - 7 * ts) / 2)
      cv.text(label, barX + w + 8, ty, ts, winner === p.id ? C.text : C.muted)
      if (winner === p.id) cv.rect(barX + w + 8 + textWidth(label, ts) + 6, ty + 2 * ts, 3 * ts, 3 * ts, colors[i])
    })
  })

  // Legend panel: colour, name, metrics won.
  const px = 770, pw = IMAGE_W - px - 40, py = 110, ph = rowH * 6 - 12
  cv.rect(px, py, pw, ph, C.line)
  cv.rect(px + 1, py + 1, pw - 2, ph - 2, C.panel)
  cv.text('PADDLES', px + 20, py + 18, 2, C.muted)
  const slot = Math.min(88, Math.floor((ph - 50) / n))
  result.items.forEach((paddle, i) => {
    const y = py + 48 + i * slot
    const wins = result.wins[paddle.id] ?? 0
    cv.rect(px + 20, y, 22, 22, colors[i])
    const name = ascii(paddleName(paddle))
    const maxW = pw - 20 - 56
    const words = name.split(/\s+/)
    let line1 = ''
    for (const w of words) { const next = line1 ? `${line1} ${w}` : w; if (textWidth(next, 2) > maxW) break; line1 = next }
    if (!line1) line1 = fit(name, 2, maxW)
    const rest = name.slice(line1.length).trim()
    cv.text(line1, px + 56, y + 1, 2, C.text)
    if (rest && slot >= 70) cv.text(fit(rest, 2, maxW), px + 56, y + 21, 2, C.text)
    const style = result.paddles[i].style.toUpperCase()
    cv.text(`${style} · ${wins} WIN${wins === 1 ? '' : 'S'}`, px + 56, y + (rest && slot >= 70 ? 43 : 23), 2, C.muted)
  })

  cv.text('SCORES 0-10 ESTIMATED FROM PUBLISHED SPECS', chartX, IMAGE_H - 22, 2, C.muted)
  return cv
}

/* ------------------------------------------------------------------ PNG */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 }
  return t
})()
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}
async function zlib(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Response(data).body!.pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export async function encodePng(w: number, h: number, rgb: Uint8Array): Promise<Uint8Array> {
  const raw = new Uint8Array(h * (w * 3 + 1))
  for (let y = 0; y < h; y++) raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1) // filter byte 0
  const ihdr = new Uint8Array(13)
  const v = new DataView(ihdr.buffer)
  v.setUint32(0, w); v.setUint32(4, h)
  ihdr[8] = 8; ihdr[9] = 2 // 8-bit truecolour
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', await zlib(raw)), chunk('IEND', new Uint8Array())]
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0))
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

export async function compareChartPng(result: PaddleComparison): Promise<Uint8Array> {
  const cv = drawCompareChart(result)
  return encodePng(cv.w, cv.h, cv.px)
}
