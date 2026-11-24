import { useId, type CSSProperties } from 'react'
import { COMPARE_COLORS, METRIC_HELP, METRIC_KEYS, METRIC_SHORT, paddleName, type PaddleComparison } from '../data/paddleCompare.ts'
import { paddleImageSrc } from '../data/paddles.ts'
import { ShareBar } from './ShareBar.tsx'
import './PaddleCompare.css'

const php = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 })
const STYLE_LABEL = { power: 'Power', control: 'Control', 'all-court': 'All-court' } as const

/** Six-axis radar of the 0–10 scores, one translucent polygon per paddle. */
function Radar({ result }: { result: PaddleComparison }) {
  const titleId = useId()
  const size = 320, c = size / 2, r = 112
  const point = (i: number, v: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / METRIC_KEYS.length
    return [c + Math.cos(a) * (r * v) / 10, c + Math.sin(a) * (r * v) / 10] as const
  }
  const ring = (v: number) => METRIC_KEYS.map((_, i) => point(i, v).join(',')).join(' ')
  return (
    <svg className="compare-radar" viewBox={`0 0 ${size} ${size}`} role="img" aria-labelledby={titleId}>
      <title id={titleId}>{`Radar chart of ${METRIC_KEYS.map(k => METRIC_SHORT[k]).join(', ')} scores`}</title>
      {[2.5, 5, 7.5, 10].map(v => <polygon key={v} points={ring(v)} className="compare-radar-ring" />)}
      {METRIC_KEYS.map((k, i) => {
        const [x, y] = point(i, 10)
        const [lx, ly] = point(i, 12.4)
        return <g key={k}><line x1={c} y1={c} x2={x} y2={y} className="compare-radar-ring" /><text x={lx} y={ly} textAnchor={Math.abs(lx - c) < 4 ? 'middle' : lx > c ? 'start' : 'end'} dominantBaseline="middle" className="compare-radar-label">{METRIC_SHORT[k]}</text></g>
      })}
      {result.paddles.map((p, n) => (
        <polygon key={p.id} points={METRIC_KEYS.map((k, i) => point(i, p.scores[k]).join(',')).join(' ')} fill={COMPARE_COLORS[n]} fillOpacity={0.14} stroke={COMPARE_COLORS[n]} strokeWidth={2} />
      ))}
    </svg>
  )
}

export function PaddleCompare({ result, shareUrl, shareTitle, onEdit, onClose }: { result: PaddleComparison; shareUrl: string; shareTitle: string; onEdit: () => void; onClose: () => void }) {
  const names = result.items.map(paddleName)
  return (
    <section className="compare-panel" aria-labelledby="compare-heading">
      <div className="compare-head">
        <div>
          <p className="eyebrow">PADDLE COMPARISON</p>
          <h2 id="compare-heading">{names.join(' vs ')}</h2>
          <p className="muted small">Scores 0–10 are estimated from each brand’s published specs. Measured swingweight, twistweight and RPM are used when listed (* = estimated).</p>
        </div>
        <div className="compare-actions">
          <button type="button" className="btn btn-outline" onClick={onEdit}>Edit selection</button>
          <button type="button" className="btn" onClick={onClose} aria-label="Close comparison">Close</button>
        </div>
      </div>

      <ul className="compare-paddles" aria-label="Compared paddles">
        {result.items.map((paddle, i) => {
          const src = paddleImageSrc(paddle)
          const rating = result.paddles[i]
          const wins = result.wins[paddle.id] ?? 0
          return (
            <li key={paddle.id} style={{ '--swatch': COMPARE_COLORS[i] } as CSSProperties}>
              <span className="compare-swatch" aria-hidden="true" />
              {src ? <img src={src} alt="" width={64} height={64} loading="lazy" /> : <span className="compare-thumb" aria-hidden="true">🏓</span>}
              <div>
                <p className="compare-brand">{paddle.brand}</p>
                <p className="compare-name">{names[i]}</p>
                <p className="compare-meta">{STYLE_LABEL[rating.style]} · {wins} metric{wins === 1 ? '' : 's'} won · {php.format(paddle.pricePhp)} est.</p>
              </div>
            </li>
          )
        })}
      </ul>

      <div className="compare-body">
        <Radar result={result} />
        <div className="compare-table-wrap">
          <table className="compare-table">
            <caption className="visually-hidden">Scores by metric (0–10, higher is more)</caption>
            <thead><tr><th scope="col">Metric</th>{names.map((n, i) => <th key={result.items[i].id} scope="col"><span className="compare-dot" style={{ background: COMPARE_COLORS[i] }} aria-hidden="true" />{n}</th>)}</tr></thead>
            <tbody>
              {METRIC_KEYS.map(k => {
                const winner = result.metrics[k].winner
                return (
                  <tr key={k}>
                    <th scope="row"><span>{METRIC_SHORT[k]}</span><small>{METRIC_HELP[k]}</small></th>
                    {result.paddles.map((p, i) => (
                      <td key={p.id} className={winner === p.id ? 'win' : undefined}>
                        <span className="compare-score">{p.scores[k].toFixed(1)}{winner === p.id && <span className="visually-hidden"> (best)</span>}</span>
                        <span className="compare-bar" aria-hidden="true"><span style={{ width: `${p.scores[k] * 10}%`, background: COMPARE_COLORS[i] }} /></span>
                        {k === 'handSpeed' && <small>SW {p.measures.swingweight.value}{p.measures.swingweight.estimated ? '*' : ''}</small>}
                        {k === 'forgiveness' && <small>TW {p.measures.twistweight.value}{p.measures.twistweight.estimated ? '*' : ''}</small>}
                        {k === 'spin' && <small>~{p.measures.rpm.value.toLocaleString()} RPM{p.measures.rpm.estimated ? '*' : ''} · grit {p.measures.spinDurability}</small>}
                      </td>
                    ))}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ul className="compare-summary" aria-label="Winners by metric">
        {METRIC_KEYS.map(k => {
          const m = result.metrics[k]
          const i = result.items.findIndex(p => p.id === m.winner)
          return <li key={k}><strong>{METRIC_SHORT[k]}:</strong> {i >= 0 ? <>{names[i]} <span className="muted">by {m.margin}</span></> : <span className="muted">too close to call</span>}</li>
        })}
      </ul>

      <ShareBar className="compare-share" url={shareUrl} title={shareTitle} label="Share comparison" />
    </section>
  )
}
