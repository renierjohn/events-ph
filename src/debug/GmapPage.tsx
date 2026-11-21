import { useState } from 'react'
import { Link } from 'react-router'
import { api, useJobLog } from './api.ts'
import { JobLog } from './JobLog.tsx'

export default function GmapPage() {
  const [place, setPlace] = useState('')
  const [searchIn, setSearchIn] = useState('')
  const [max, setMax] = useState(20)
  const [images, setImages] = useState(6)
  const [keepAll, setKeepAll] = useState(false)
  const [jobId, setJobId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [deleted, setDeleted] = useState<string[]>([])
  const { lines, status } = useJobLog(jobId)
  const running = status === 'running'
  const added = lines.map((l) => l.match(/^\+ ([a-z0-9-]+) /)?.[1]).filter((s): s is string => !!s)

  const scrape = async () => {
    setError(null)
    setDeleted([])
    try {
      const job = await api.startJob({ kind: 'scrape', place, in: searchIn || undefined, max, images, keepAll })
      setJobId(job.id)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const remove = async (slug: string) => {
    try {
      await api.startJob({ kind: 'delete', slug, localOnly: true })
      setDeleted((d) => [...d, slug])
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <section>
      <h1>Scrape courts from Google Maps</h1>
      <form
        className="dbg-form"
        onSubmit={(e) => {
          e.preventDefault()
          void scrape()
        }}
      >
        <label>
          <span>
            Place <span className="muted small">(City, Province)</span>
          </span>
          <input required value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Taguig, Metro Manila" />
        </label>
        <label>
          <span>
            Search in <span className="muted small">(optional nearby town)</span>
          </span>
          <input value={searchIn} onChange={(e) => setSearchIn(e.target.value)} placeholder="Mandaue, Cebu" />
        </label>
        <div className="dbg-row">
          <label>
            Max courts
            <input type="number" min={1} max={200} value={max} onChange={(e) => setMax(Number(e.target.value))} />
          </label>
          <label>
            Max images each
            <input type="number" min={0} max={20} value={images} onChange={(e) => setImages(Number(e.target.value))} />
          </label>
        </div>
        <label className="dbg-check">
          <input type="checkbox" checked={keepAll} onChange={(e) => setKeepAll(e.target.checked)} />
          Keep places that don't mention pickleball
        </label>
        <div className="dbg-row">
          <button className="btn btn-primary" type="submit" disabled={running}>
            Scrape
          </button>
          <button className="btn" type="button" disabled={!running} onClick={() => jobId && void api.stopJob(jobId)}>
            Stop
          </button>
        </div>
      </form>
      {error && <p className="dbg-error">{error}</p>}
      <JobLog lines={lines} status={status} />
      {added.length > 0 && (
        <div className="dbg-panel">
          <h2>New courts</h2>
          <ul className="dbg-list">
            {added.map((slug) => (
              <li key={slug}>
                <span className={deleted.includes(slug) ? 'dbg-strike' : ''}>{slug}</span>
                <span className="dbg-actions">
                  <Link to={`/courts/${slug}`} target="_blank">
                    Open
                  </Link>
                  <Link to={`/debug/images?slug=${slug}`}>Photos</Link>
                  <button className="dbg-link dbg-danger" disabled={deleted.includes(slug)} onClick={() => void remove(slug)}>
                    Delete
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <p className="dbg-note">Upload photos to R2 before deploying (Images → "Batch upload to R2").</p>
        </div>
      )}
    </section>
  )
}
