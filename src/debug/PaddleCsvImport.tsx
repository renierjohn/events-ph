import { Fragment, useMemo, useState } from 'react'
import type { Paddle } from '../types/paddle.ts'
import { api, type PaddleCsvCandidate, type PaddleCsvReport } from './api.ts'

type Change = PaddleCsvReport['changes'][number]
type Filter = 'all' | 'update' | 'add' | 'similar' | 'up' | 'down' | 'same' | 'skipped'

const php = (n: number) => `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const money = (n: number, currency: string) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${currency}`
const delta = (c: Change) => c.before ? c.after.pricePhp - c.before.pricePhp : 0
const trend = (c: Change): 'up' | 'down' | 'same' | null => !c.before ? null : Math.abs(delta(c)) < 0.005 ? 'same' : delta(c) > 0 ? 'up' : 'down'
const hasSimilar = (c: Change) => !!c.candidates?.length || !!c.picked || !!c.auto

function PriceDelta({ change }: { change: Change }) {
  const t = trend(change)
  if (!change.before || !t) return <span className="dbg-badge dbg-badge-info">new</span>
  if (t === 'same') return <span className="muted small">no change</span>
  const d = delta(change)
  const pct = change.before.pricePhp > 0 ? ` (${d > 0 ? '+' : ''}${((d / change.before.pricePhp) * 100).toFixed(1)}%)` : ''
  return <span className={`dbg-delta dbg-delta-${t}`}>{t === 'up' ? '▲' : '▼'} {php(Math.abs(d))}{pct}</span>
}

/** Similar paddles with their current price; rowPricePhp (this CSV row's converted price) shows how far apart they are. */
function Candidates({ items, rowPricePhp, disabled, onPick }: { items: PaddleCsvCandidate[]; rowPricePhp?: number; disabled: boolean; onPick: (id: string) => void }) {
  return (
    <div className="dbg-csv-similar">
      <span className="muted small">Similar existing{rowPricePhp !== undefined && <> (this row: <strong>{php(rowPricePhp)}</strong>)</>}:</span>
      {items.map(c => {
        const gap = rowPricePhp !== undefined && c.pricePhp > 0 ? ((rowPricePhp - c.pricePhp) / c.pricePhp) * 100 : null
        return (
          <button key={c.id} type="button" className="btn btn-sm dbg-csv-candidate" disabled={disabled} title={`Update "${c.brand} · ${c.model}" with this row instead of adding a new paddle`} onClick={() => onPick(c.id)}>
            <span>{c.model} <span className="muted">{Math.round(c.score * 100)}% match</span></span>
            <span className="small">
              {php(c.pricePhp)} <span className="muted">· {money(c.originalPrice, c.currency)}</span>
              {gap !== null && <span className={Math.abs(gap) < 0.05 ? 'muted' : Math.abs(gap) <= 15 ? 'dbg-delta-down' : 'dbg-delta-up'}> · {Math.abs(gap) < 0.05 ? 'same price' : `row is ${Math.abs(gap).toFixed(0)}% ${gap > 0 ? 'higher' : 'lower'}`}</span>}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** Paste CSV (Brand,Paddle Model,Original Price,Price (PHP),Specifications,Origin URL,Product URL,Image URL): matched rows update
 *  price and specs; unmatched rows become new paddles unless you pick a similar existing paddle. Review, then apply. */
export default function PaddleCsvImport({ locked, onBusy, onApplied }: { locked: boolean; onBusy: (busy: boolean) => void; onApplied: (paddles: Paddle[]) => void }) {
  const [csv, setCsv] = useState('')
  const [report, setReport] = useState<PaddleCsvReport | null>(null)
  const [previewed, setPreviewed] = useState('')
  const [matches, setMatches] = useState<Record<string, string>>({})
  const [excluded, setExcluded] = useState<Set<number>>(new Set())
  const [filter, setFilter] = useState<Filter>('all')
  const [openSpecs, setOpenSpecs] = useState<Set<number>>(new Set())
  const [done, setDone] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [working, setWorking] = useState(false)
  const key = csv
  const fresh = report !== null && previewed === key
  const changes = useMemo(() => report?.changes ?? [], [report])
  const counts = useMemo(() => ({
    all: changes.length,
    update: changes.filter(c => c.kind === 'update').length,
    add: changes.filter(c => c.kind === 'add').length,
    similar: changes.filter(hasSimilar).length,
    up: changes.filter(c => trend(c) === 'up').length,
    down: changes.filter(c => trend(c) === 'down').length,
    same: changes.filter(c => trend(c) === 'same').length,
    skipped: report?.skipped.length ?? 0,
  }), [changes, report])
  const shown = changes.filter(c => filter === 'all' || (filter === 'similar' ? hasSimilar(c) : c.kind === filter || trend(c) === filter))
  const selected = changes.filter(c => !excluded.has(c.line))
  const selectedAdds = selected.filter(c => c.kind === 'add').length
  const disabled = locked || working

  /** Preview with the given picks; a new CSV starts over with no picks. */
  const preview = async (nextMatches: Record<string, string> = fresh ? matches : {}) => {
    if (locked || working || !csv.trim()) return
    setWorking(true); onBusy(true); setError(null); setDone('')
    try {
      const result = await api.importPaddleCsv(csv, { apply: false, matches: nextMatches })
      const restart = !fresh
      setReport(result); setPreviewed(key); setMatches(nextMatches)
      if (restart) { setExcluded(new Set()); setOpenSpecs(new Set()); setFilter('all') }
    } catch (e) { setError((e as Error).message) }
    finally { setWorking(false); onBusy(false) }
  }
  const pickMatch = (line: number, id: string) => void preview({ ...matches, [line]: id })
  const unpick = (line: number) => { const next = { ...matches }; delete next[line]; void preview(next) }
  /** Undo an automatic match: '' tells the server to add the row as a new paddle. */
  const forceNew = (line: number) => void preview({ ...matches, [line]: '' })
  const apply = async () => {
    if (disabled || !fresh || !selected.length) return
    setWorking(true); onBusy(true); setError(null)
    try {
      const result = await api.importPaddleCsv(csv, { apply: true, exclude: [...excluded], matches })
      if (result.paddles) onApplied(result.paddles)
      setDone(`Updated ${selected.length - selectedAdds} and added ${selectedAdds} paddles locally. Upload to R2 to publish.`)
      setReport(null); setPreviewed(''); setMatches({}); setCsv('')
    } catch (e) { setError((e as Error).message) }
    finally { setWorking(false); onBusy(false) }
  }
  const toggle = (set: Set<number>, line: number) => { const next = new Set(set); if (next.has(line)) next.delete(line); else next.add(line); return next }
  const setShown = (include: boolean) => setExcluded(current => {
    const next = new Set(current)
    for (const c of shown) { if (include) next.delete(c.line); else next.add(c.line) }
    return next
  })

  return (
    <details className="dbg-panel dbg-csv" open={!!report || undefined}>
      <summary>Update prices &amp; specs from CSV</summary>
      <p className="muted small">Header: <code>Brand,Paddle Model,Original Price,Price (PHP),Specifications,Origin URL,Product URL,Image URL</code>, plus an optional <code>Original Currency</code> column; only Brand, Paddle Model and a price are required. The currency comes from Original Currency, else from the price (<code>$179</code>, <code>RM 1,220</code>, <code>AUD 309</code>); without one, Price (PHP) is used. Product URL (else Origin URL) becomes the source link; Image URL is not used. Matched rows update price and specs; unmatched rows are matched automatically to an existing paddle scoring over 80% similar, otherwise added as new paddles with similar ones offered so you can update one instead. Updates whose PHP price changes by less than ₱100 are skipped. Prices convert to PHP at today's rate (open.er-api.com); Changes save locally.</p>
      <label>CSV data<textarea rows={8} value={csv} disabled={disabled} spellCheck={false} onChange={(e) => { setCsv(e.target.value); setDone('') }} /></label>
      <div className="dbg-row">
        <button type="button" className="btn" disabled={disabled || !csv.trim()} onClick={() => void preview()}>{working ? 'Loading…' : fresh ? 'Refresh preview' : 'Preview'}</button>
        {report && !fresh && <span className="dbg-badge dbg-badge-warn">CSV changed — preview again</span>}
      </div>
      {error && <p className="dbg-error" role="alert">{error}</p>}
      {done && <p className="dbg-ok" role="status">{done}</p>}
      {report && (
        <div className="dbg-csv-review">
          {Object.keys(report.rates).length > 0 && <p className="muted small">Rates: {Object.entries(report.rates).map(([c, r]) => `1 ${c} = ${php(r)}`).join(' · ')}</p>}
          <div className="dbg-csv-filters" role="group" aria-label="Filter rows">
            {([['all', 'All'], ['update', 'Updates'], ['add', 'New'], ['similar', 'Similar / auto'], ['up', 'Price up'], ['down', 'Price down'], ['same', 'Same price'], ['skipped', 'Skipped']] as [Filter, string][]).map(([f, label]) => (
              <button key={f} type="button" className={`btn btn-sm${filter === f ? ' btn-primary' : ''}`} aria-pressed={filter === f} disabled={!counts[f]} onClick={() => setFilter(f)}>{label} <span className="muted">{counts[f]}</span></button>
            ))}
          </div>
          {filter === 'skipped' ? (
            <ul className="small dbg-csv-skipped">{report.skipped.map(s => (
              <li key={s.line}>Line {s.line}: {s.brand} · {s.model} — {s.reason}
                {s.candidates && s.candidates.length > 0 && <Candidates items={s.candidates} disabled={disabled || !fresh} onPick={(id) => pickMatch(s.line, id)} />}
              </li>
            ))}</ul>
          ) : (
            <>
              <div className="dbg-row small">
                <button type="button" className="dbg-link" disabled={disabled} onClick={() => setShown(true)}>Select shown</button>
                <button type="button" className="dbg-link" disabled={disabled} onClick={() => setShown(false)}>Deselect shown</button>
              </div>
              <div className="dbg-table-wrap"><table className="dbg-table dbg-csv-table">
                <thead><tr><th aria-label="Include" /><th>Paddle</th><th>Old price</th><th>New price</th><th>Change</th><th>Specs</th></tr></thead>
                <tbody>{shown.map(c => {
                  const off = excluded.has(c.line)
                  const specsChanged = !c.before || c.before.specs !== c.after.specs
                  const specsOpen = openSpecs.has(c.line)
                  return (
                    <Fragment key={c.line}>
                      <tr className={off ? 'dbg-csv-off' : undefined}>
                        <td><input type="checkbox" aria-label={`Include line ${c.line}`} checked={!off} disabled={disabled} onChange={() => setExcluded(s => toggle(s, c.line))} /></td>
                        <td>
                          <span className={`dbg-badge ${c.kind === 'add' ? 'dbg-badge-info' : c.picked || c.auto ? 'dbg-badge-warn' : 'dbg-badge-ok'}`}>{c.kind === 'add' ? 'New' : c.picked ? 'Picked' : c.auto ? `Auto ${Math.round(c.auto * 100)}%` : 'Update'}</span>{' '}
                          <strong>{c.brand}</strong> · {c.model}
                          <div className="muted small">Line {c.line}{c.csvModel !== c.model && <> · CSV: {c.csvModel}</>}</div>
                          {c.auto && <button type="button" className="dbg-link small" disabled={disabled || !fresh} onClick={() => forceNew(c.line)}>Not this paddle — add as new</button>}
                          {c.picked && <button type="button" className="dbg-link small" disabled={disabled || !fresh} onClick={() => unpick(c.line)}>Undo — add as new instead</button>}
                          {c.kind === 'add' && c.candidates && <Candidates items={c.candidates} rowPricePhp={c.after.pricePhp} disabled={disabled || !fresh} onPick={(id) => pickMatch(c.line, id)} />}
                        </td>
                        <td>{c.before ? <><div className="dbg-csv-old">{php(c.before.pricePhp)}</div><div className="muted small">{money(c.before.originalPrice, c.before.currency)}</div></> : <span className="muted">—</span>}</td>
                        <td><div><strong>{php(c.after.pricePhp)}</strong></div><div className="muted small">{money(c.after.originalPrice, c.after.currency)} × {c.after.exchangeRateToPhp}</div></td>
                        <td><PriceDelta change={c} /></td>
                        <td>{specsChanged
                          ? <button type="button" className="dbg-link small" aria-expanded={specsOpen} onClick={() => setOpenSpecs(s => toggle(s, c.line))}>{c.before ? 'changed' : 'set'} {specsOpen ? '▴' : '▾'}</button>
                          : <span className="muted small">unchanged</span>}</td>
                      </tr>
                      {specsOpen && (
                        <tr className="dbg-csv-specs"><td /><td colSpan={5}>
                          {c.before && <div className="small"><span className="muted">Old:</span> <span className="dbg-csv-old">{c.before.specs || '—'}</span></div>}
                          <div className="small"><span className="muted">New:</span> {c.after.specs || '—'}</div>
                        </td></tr>
                      )}
                    </Fragment>
                  )
                })}</tbody>
              </table></div>
            </>
          )}
          <div className="dbg-row dbg-csv-apply">
            <button type="button" className="btn btn-primary" disabled={disabled || !fresh || !selected.length} onClick={() => void apply()}>
              Apply {selected.length - selectedAdds} updates + {selectedAdds} new
            </button>
            <span className="muted small">{excluded.size ? `${excluded.size} row(s) excluded · ` : ''}{counts.skipped ? `${counts.skipped} skipped` : ''}</span>
          </div>
        </div>
      )}
    </details>
  )
}
