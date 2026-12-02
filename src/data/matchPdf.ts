import type { jsPDF as JsPDF } from 'jspdf'
import { modeOf, standings, type Session } from './opMatch.ts'
import { SITE_NAME, SITE_URL } from './seo.ts'

/** Site theme (see :root in index.css). */
const C = {
  ink: [23, 59, 48], muted: [82, 99, 91], accent: [25, 99, 68], soft: [230, 239, 223], bright: [216, 238, 131],
  bg: [248, 247, 242], line: [229, 232, 222], gold: [253, 241, 199], goldInk: [138, 90, 0], white: [255, 255, 255],
} as const satisfies Record<string, readonly [number, number, number]>
type RGB = readonly [number, number, number]

/** Court photo (cover-cropped JPEG data URL) and details for the PDF header. */
export type PdfCourt = { name: string; detail: string | null; url: string | null; image: string | null }

/** Built-in PDF fonts only cover Latin-1: swap smart quotes/dashes, drop the rest (emoji etc.). */
const latin1 = (text: string) => text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/·/g, '·').replace(/[^\x20-\xff]/g, '').trim()
const fileName = (title: string) => `${title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'match'}.pdf`
const stamp = (at: number) => new Date(at).toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const clock = (at: number) => new Date(at).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })

export function buildMatchPdf(jsPDF: typeof JsPDF, session: Session, court: PdfCourt | null, logo: string | null = null, now = Date.now()): JsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 40, inner = W - M * 2
  const fill = (c: RGB) => doc.setFillColor(c[0], c[1], c[2])
  const stroke = (c: RGB) => doc.setDrawColor(c[0], c[1], c[2])
  const color = (c: RGB) => doc.setTextColor(c[0], c[1], c[2])
  const font = (size: number, weight: 'normal' | 'bold' = 'normal', c: RGB = C.ink) => { doc.setFont('helvetica', weight); doc.setFontSize(size); color(c) }
  const king = modeOf(session) === 'king'
  let y = 0

  const pageBg = () => { fill(C.bg); doc.rect(0, 0, W, H, 'F') }
  const ensure = (need: number, onBreak?: () => void) => {
    if (y + need <= H - 56) return
    doc.addPage(); pageBg(); y = M; onBreak?.()
  }
  const heading = (text: string, note?: string) => {
    ensure(48)
    font(13, 'bold'); doc.text(latin1(text), M, y + 12)
    if (note) { font(8.5, 'normal', C.muted); doc.text(latin1(note), W - M, y + 12, { align: 'right' }) }
    stroke(C.accent); doc.setLineWidth(1.5); doc.line(M, y + 20, M + 28, y + 20)
    y += 34
  }

  // Header band
  pageBg()
  fill(C.ink); doc.rect(0, 0, W, 118, 'F')
  fill(C.bright); doc.rect(0, 118, W, 4, 'F')
  if (logo) { fill(C.white); doc.roundedRect(M, 30, 44, 44, 10, 10, 'F'); doc.addImage(logo, 'PNG', M + 6, 36, 32, 32) }
  const tx = logo ? M + 58 : M
  font(8, 'bold', C.bright); doc.text(king ? 'MATCH  ·  KING OF THE COURT' : 'MATCH  ·  OPEN PLAY', tx, 40, { charSpace: 1 })
  font(22, 'bold', C.white); doc.text(doc.splitTextToSize(latin1(session.title), W - tx - M)[0], tx, 64)
  font(9, 'normal', [224, 233, 220]); doc.text(latin1(`${session.format === 'doubles' ? 'Doubles' : 'Singles'}  ·  ${session.courts} court${session.courts === 1 ? '' : 's'}  ·  Exported ${stamp(now)}`), tx, 84)
  y = 142

  // Court card
  if (court) {
    const h = 96
    fill(C.white); stroke(C.line); doc.setLineWidth(1); doc.roundedRect(M, y, inner, h, 12, 12, 'FD')
    const imgW = 136
    if (court.image) doc.addImage(court.image, 'JPEG', M + 10, y + 10, imgW, h - 20)
    else { fill(C.soft); doc.roundedRect(M + 10, y + 10, imgW, h - 20, 8, 8, 'F'); if (logo) doc.addImage(logo, 'PNG', M + 10 + imgW / 2 - 18, y + h / 2 - 18, 36, 36) }
    const cx = M + imgW + 26, cw = inner - imgW - 40
    font(7.5, 'bold', C.accent); doc.text('COURT', cx, y + 26, { charSpace: 1 })
    font(15, 'bold'); doc.text(doc.splitTextToSize(latin1(court.name), cw)[0], cx, y + 46)
    if (court.detail) { font(9, 'normal', C.muted); doc.text(doc.splitTextToSize(latin1(court.detail), cw).slice(0, 2), cx, y + 62) }
    if (court.url) { font(8.5, 'normal', C.accent); doc.textWithLink(court.url.replace(/^https?:\/\//, ''), cx, y + h - 12, { url: court.url }) }
    y += h + 18
  }

  // Summary tiles
  const table = standings(session)
  const results = session.rounds.reduce((n, r) => n + r.matches.filter(m => m.winner !== null).length, 0)
  const tiles: [string, string][] = [['Players', String(session.players.filter(p => p.active).length)], ['Rounds', String(session.rounds.length)], ['Matches played', String(results)], ['Leader', table[0]?.wins ? table[0].player.name : '-']]
  const gap = 10, tw = (inner - gap * (tiles.length - 1)) / tiles.length
  tiles.forEach(([label, value], i) => {
    const x = M + i * (tw + gap)
    fill(i === 3 ? C.soft : C.white); stroke(C.line); doc.roundedRect(x, y, tw, 52, 10, 10, 'FD')
    font(7.5, 'bold', C.muted); doc.text(label.toUpperCase(), x + 12, y + 18, { charSpace: .6 })
    font(i === 3 ? 12 : 17, 'bold', i === 3 ? C.accent : C.ink); doc.text(doc.splitTextToSize(latin1(value), tw - 24)[0], x + 12, y + 40)
  })
  y += 74

  // Players & standings
  heading('Players & standings', 'Ranked by wins, then win rate')
  const cols = [{ label: '#', x: M + 12 }, { label: 'PLAYER', x: M + 40 }, { label: 'PLAYED', x: M + inner - 200, right: true }, { label: 'W', x: M + inner - 140, right: true }, { label: 'L', x: M + inner - 90, right: true }, { label: 'WIN %', x: M + inner - 14, right: true }]
  const head = () => {
    fill(C.ink); doc.roundedRect(M, y, inner, 24, 6, 6, 'F')
    font(7.5, 'bold', C.white)
    cols.forEach(c => doc.text(c.label, c.x, y + 15.5, { align: c.right ? 'right' : 'left', charSpace: .6 }))
    y += 24
  }
  head()
  table.forEach(({ player, played, wins, losses }, i) => {
    ensure(22, head)
    fill(i < 3 && wins > 0 ? (i === 0 ? C.gold : C.soft) : i % 2 ? C.bg : C.white); doc.rect(M, y, inner, 22, 'F')
    stroke(C.line); doc.setLineWidth(.5); doc.line(M, y + 22, M + inner, y + 22)
    const dim = player.active ? C.ink : C.muted
    font(9, 'bold', i === 0 && wins > 0 ? C.goldInk : C.muted); doc.text(String(i + 1), cols[0].x, y + 14.5)
    font(10, 'bold', dim)
    const name = doc.splitTextToSize(latin1(player.name), cols[2].x - cols[1].x - 70)[0] as string
    doc.text(name, cols[1].x, y + 14.5)
    const nameW = doc.getTextWidth(name)
    if (!player.active) { font(7, 'bold', C.muted); doc.text('ON BREAK', cols[1].x + nameW + 8, y + 14.5, { charSpace: .4 }) }
    font(10, 'normal', dim)
    doc.text(String(played), cols[2].x, y + 14.5, { align: 'right' })
    font(10, 'bold', C.accent); doc.text(String(wins), cols[3].x, y + 14.5, { align: 'right' })
    font(10, 'normal', dim); doc.text(String(losses), cols[4].x, y + 14.5, { align: 'right' })
    doc.text(played ? `${Math.round((wins / played) * 100)}%` : '-', cols[5].x, y + 14.5, { align: 'right' })
    y += 22
  })
  y += 26

  // Activity (newest first, as in the app)
  heading('Activity', `${session.log.length} entr${session.log.length === 1 ? 'y' : 'ies'}`)
  for (const entry of session.log) {
    const lines = doc.splitTextToSize(latin1(entry.text), inner - 110) as string[]
    const h = lines.length * 12 + 10
    ensure(h)
    fill(C.accent); doc.circle(M + 4, y + 7, 2.5, 'F')
    font(8.5, 'bold', C.muted); doc.text(latin1(clock(entry.at)), M + 16, y + 10)
    font(9.5, 'normal'); doc.text(lines, M + 90, y + 10)
    stroke(C.line); doc.setLineWidth(.5); doc.line(M + 90, y + h - 2, M + inner, y + h - 2)
    y += h
  }

  // Footer on every page
  const pages = doc.getNumberOfPages()
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p)
    stroke(C.line); doc.setLineWidth(.75); doc.line(M, H - 36, W - M, H - 36)
    font(8, 'bold', C.accent); doc.textWithLink(`${SITE_NAME}  ·  ${SITE_URL.replace(/^https?:\/\//, '')}`, M, H - 22, { url: SITE_URL })
    font(8, 'normal', C.muted); doc.text(`Page ${p} of ${pages}`, W - M, H - 22, { align: 'right' })
  }
  return doc
}

/** Load a same-origin image and cover-crop it to a JPEG data URL (PDFs can't embed WebP). */
function loadImage(src: string, w: number, h: number, type: 'image/jpeg' | 'image/png' = 'image/jpeg'): Promise<string | null> {
  return new Promise(resolve => {
    const img = new Image()
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = w; canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) return resolve(null)
        const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight)
        const sw = w / scale, sh = h / scale
        ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, w, h)
        resolve(canvas.toDataURL(type, .86))
      } catch { resolve(null) }
    }
    img.onerror = () => resolve(null)
    img.src = src
  })
}

/** Court details for the PDF: listed courts load their photo and address; typed-in names get the logo. */
async function pdfCourt(session: Session): Promise<PdfCourt | null> {
  const court = session.court
  if (!court) return null
  if (!court.slug) return { name: court.name, detail: 'Court added by the organiser', url: null, image: null }
  let detail: string | null = null, photo: string | null = null
  try {
    const meta = await (await fetch(`/courts/${encodeURIComponent(court.slug)}/meta.json`)).json() as { address?: string | null; city?: string; province?: string; thumbnail?: string | null; images?: { src: string }[] }
    detail = meta.address || [meta.city, meta.province].filter(Boolean).join(', ') || null
    photo = meta.thumbnail || meta.images?.[0]?.src || null
  } catch { /* offline: name only */ }
  return { name: court.name, detail, url: `${SITE_URL}/courts/${court.slug}`, image: photo ? await loadImage(photo, 544, 304) : null }
}

export async function downloadMatchPdf(session: Session) {
  const [{ jsPDF }, court, logo] = await Promise.all([import('jspdf'), pdfCourt(session), loadImage('/logo.png', 128, 128, 'image/png')])
  buildMatchPdf(jsPDF, session, court, logo).save(fileName(session.title))
}
