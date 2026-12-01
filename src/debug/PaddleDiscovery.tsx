import { useCallback, useMemo, useState } from 'react'
import type { CandidateStatus, PaddleCandidate } from '../data/paddleDiscovery.ts'
import type { Paddle } from '../types/paddle.ts'
import { api } from './api.ts'

const STATUS: Record<CandidateStatus, string> = { new: 'To review', added: 'Added', rejected: 'Rejected' }
const money = (amount: number, currency: string) => `${currency} ${amount.toLocaleString('en-PH', { maximumFractionDigits: 2 })}`

/** Paddles the hourly cron found on brand stores (Shopify / WooCommerce) that are not in the catalog yet.
 *  Add creates the paddle locally (upload to R2 to publish); Reject hides it from later runs. */
export default function PaddleDiscovery({ locked, onBusy, onAdded }: { locked: boolean; onBusy: (busy: boolean) => void; onAdded: (paddles: Paddle[], message: string) => void }) {
  const [candidates, setCandidates] = useState<PaddleCandidate[] | null>(null)
  const [filter, setFilter] = useState<CandidateStatus>('new')
  const [working, setWorking] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState('')

  const load = useCallback(async () => {
    setError(null)
    try { setCandidates(await api.paddleCandidates()) }
    catch (e) { setError((e as Error).message) }
  }, [])

  const review = async (c: PaddleCandidate, action: 'add' | 'reject' | 'restore') => {
    setWorking(c.url); setError(null); setNote(''); onBusy(true)
    try {
      const result = await api.reviewPaddleCandidate(c.url, action)
      setCandidates(result.candidates)
      const text = action === 'add' ? `Added “${c.title}” locally. Upload to R2 to publish.${result.warning ? ` ${result.warning}` : ''}` : action === 'reject' ? `Rejected “${c.title}”.` : `Moved “${c.title}” back to review.`
      if (result.paddles) onAdded(result.paddles, text)
      setNote(text)
    } catch (e) { setError((e as Error).message) }
    finally { setWorking(null); onBusy(false) }
  }

  const counts = useMemo(() => ({ new: 0, added: 0, rejected: 0, ...Object.fromEntries((['new', 'added', 'rejected'] as const).map(s => [s, (candidates ?? []).filter(c => c.status === s).length])) }), [candidates])
  const shown = (candidates ?? []).filter(c => c.status === filter)
  const disabled = locked || working !== null

  return (
    <details className="dbg-panel dbg-csv" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && candidates === null) void load() }}>
      <summary>New paddles from stores{candidates ? ` (${counts.new} to review)` : ''}</summary>
      <p className="muted small">The hourly worker cron reads each brand’s store feed (Shopify <code>/products.json</code> or WooCommerce Store API) for the store domains already used in Source URL, and lists paddle products not in the catalog (grips, bags and balls are left out). Add creates the paddle locally with the store price converted to PHP and the store image; specs fill in on the brand’s next cron run. Upload to R2 to publish.</p>
      <div className="dbg-row">
        <button type="button" className="btn" disabled={disabled} onClick={() => void load()}>{candidates ? 'Reload' : 'Load'}</button>
        <div className="dbg-csv-filters" role="group" aria-label="Filter candidates">
          {(['new', 'added', 'rejected'] as const).map(s => (
            <button key={s} type="button" className={`btn btn-sm${filter === s ? ' btn-primary' : ''}`} aria-pressed={filter === s} onClick={() => setFilter(s)}>{STATUS[s]} <span className="muted">{counts[s]}</span></button>
          ))}
        </div>
      </div>
      {error && <p className="dbg-error" role="alert">{error}</p>}
      {note && <p className="dbg-ok" role="status">{note}</p>}
      {candidates && !shown.length && <p className="muted small">Nothing here. {filter === 'new' ? 'Candidates appear after a brand’s cron run finds a store feed.' : ''}</p>}
      {shown.length > 0 && (
        <div className="dbg-table-wrap"><table className="dbg-table dbg-csv-table">
          <thead><tr><th>Image</th><th>Brand</th><th>Store product</th><th>Price</th><th>Similar in catalog</th><th>Actions</th></tr></thead>
          <tbody>{shown.map(c => (
            <tr key={c.url}>
              <td>{c.image ? <img src={c.image} alt="" width={56} height={56} loading="lazy" style={{ objectFit: 'contain' }} /> : <span className="muted">—</span>}</td>
              <td>{c.brand}</td>
              <td><a href={c.url} target="_blank" rel="noreferrer">{c.title}</a><div className="muted small">First seen {c.firstSeen.slice(0, 10)} · last {c.lastSeen.slice(0, 10)}</div></td>
              <td>{money(c.price, c.currency)}</td>
              <td className="small">{c.similar?.length ? c.similar.map(s => <div key={s.id}>{s.model} <span className="muted">{Math.round(s.score * 100)}%</span></div>) : <span className="muted">none</span>}</td>
              <td><div className="dbg-row">
                {c.status === 'new' && <>
                  <button type="button" className="btn btn-sm btn-primary" disabled={disabled} onClick={() => void review(c, 'add')}>{working === c.url ? 'Adding…' : 'Add'}</button>
                  <button type="button" className="btn btn-sm" disabled={disabled} onClick={() => void review(c, 'reject')}>Reject</button>
                </>}
                {c.status === 'rejected' && <button type="button" className="btn btn-sm" disabled={disabled} onClick={() => void review(c, 'restore')}>Restore</button>}
                {c.status === 'added' && <span className="muted small">{c.paddleId}</span>}
              </div></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </details>
  )
}
