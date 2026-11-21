import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { Court } from '../types/court.ts'
import { api, useCourtList, useJobLog, type CourtSummary } from './api.ts'
import { JobLog } from './JobLog.tsx'

type Tree = Map<string, Map<string, CourtSummary[]>>

function buildTree(courts: CourtSummary[], q: string): Tree {
  const needle = q.trim().toLowerCase()
  const tree: Tree = new Map()
  for (const c of courts) {
    if (needle && !`${c.name} ${c.city} ${c.province} ${c.slug}`.toLowerCase().includes(needle)) continue
    const prov = c.province || 'Other'
    if (!tree.has(prov)) tree.set(prov, new Map())
    const cities = tree.get(prov)!
    if (!cities.has(c.city)) cities.set(c.city, [])
    cities.get(c.city)!.push(c)
  }
  return tree
}

export default function ImagesPage() {
  const { courts, error: listError, reload } = useCourtList()
  const [params, setParams] = useSearchParams()
  const slug = params.get('slug')
  const [q, setQ] = useState('')
  const [jobId, setJobId] = useState<string | null>(null)
  const [jobError, setJobError] = useState<string | null>(null)
  const { lines, status } = useJobLog(jobId, () => reload())
  const tree = useMemo(() => buildTree(courts ?? [], q), [courts, q])
  const pending = (courts ?? []).filter((c) => !c.complete)

  const upload = async (slugs: string[]) => {
    setJobError(null)
    try {
      setJobId((await api.startJob({ kind: 'upload', slugs })).id)
    } catch (e) {
      setJobError((e as Error).message)
    }
  }

  return (
    <section>
      <div className="dbg-head">
        <h1>Photos</h1>
        <button className="btn" disabled={!pending.length || status === 'running'} onClick={() => void upload([])}>
          Batch upload to R2 ({pending.length})
        </button>
      </div>
      {listError && <p className="dbg-error">{listError}</p>}
      {jobError && <p className="dbg-error">{jobError}</p>}
      <JobLog lines={lines} status={status} />
      <div className="dbg-split">
        <aside className="dbg-tree">
          <input type="search" placeholder="Search courts" value={q} onChange={(e) => setQ(e.target.value)} />
          {[...tree].map(([prov, cities]) => (
            <details key={prov} open>
              <summary>{prov}</summary>
              {[...cities].map(([city, list]) => (
                <details key={city} open>
                  <summary>
                    {city} <span className="muted small">({list.length})</span>
                  </summary>
                  <ul>
                    {list.map((c) => (
                      <li key={c.slug}>
                        <button
                          className={`dbg-tree-item${c.slug === slug ? ' active' : ''}`}
                          onClick={() => setParams({ slug: c.slug })}
                        >
                          <span title={c.complete ? 'Published' : 'Pending upload'}>{c.complete ? '✓' : '✗'}</span>
                          {c.name}
                          <span className="muted small">{c.images}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </details>
          ))}
          {courts && !courts.length && <p className="muted small">No courts yet. Scrape some first.</p>}
        </aside>
        <div>
          {slug ? (
            <Editor
              key={slug}
              slug={slug}
              onChanged={reload}
              onUpload={() => void upload([slug])}
              uploading={status === 'running'}
            />
          ) : (
            <p className="muted">Pick a court on the left.</p>
          )}
        </div>
      </div>
    </section>
  )
}

function Editor({
  slug,
  onChanged,
  onUpload,
  uploading,
}: {
  slug: string
  onChanged: () => void
  onUpload: () => void
  uploading: boolean
}) {
  const [court, setCourt] = useState<Court | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const addInput = useRef<HTMLInputElement>(null)
  const replaceInput = useRef<HTMLInputElement>(null)
  const replacing = useRef<string | null>(null)

  useEffect(() => {
    api
      .court(slug)
      .then(setCourt)
      .catch((e: Error) => setError(e.message))
  }, [slug])

  const run = async (fn: () => Promise<Court>) => {
    setBusy(true)
    setError(null)
    try {
      setCourt(await fn())
      onChanged()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const addFiles = async (files: FileList | File[]) => {
    for (const f of Array.from(files).filter((f) => f.type.startsWith('image/'))) {
      await run(() => api.addPhoto(slug, f))
    }
  }

  const move = (i: number, to: number) => {
    if (!court || to < 0 || to >= court.images.length) return
    const files = court.images.map((x) => x.file)
    const [f] = files.splice(i, 1)
    files.splice(to, 0, f)
    void run(() => api.order(slug, files))
  }

  if (error && !court) return <p className="dbg-error">{error}</p>
  if (!court) return <p className="muted">Loading…</p>

  return (
    <div
      className={`dbg-editor${drag ? ' dbg-drop' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        void addFiles(e.dataTransfer.files)
      }}
    >
      <div className="dbg-head">
        <div>
          <h2>{court.name}</h2>
          <p className="muted small">
            {court.city} · {court.images.length} photo{court.images.length === 1 ? '' : 's'} ·{' '}
            <span className={court.r2.complete ? 'dbg-ok' : 'dbg-warn'}>
              {court.r2.complete ? 'Published' : 'Pending upload'}
            </span>{' '}
            · <Link to={`/courts/${slug}`}>Open page</Link>
          </p>
        </div>
        <div className="dbg-row">
          <button className="btn" disabled={busy} onClick={() => addInput.current?.click()}>
            Add photos
          </button>
          <button className="btn btn-primary" disabled={busy || uploading || court.r2.complete} onClick={onUpload}>
            Upload to R2
          </button>
        </div>
      </div>
      {error && <p className="dbg-error">{error}</p>}
      <input
        ref={addInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) void addFiles(e.target.files)
          e.target.value = ''
        }}
      />
      <input
        ref={replaceInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          const name = replacing.current
          if (f && name) void run(() => api.replacePhoto(slug, name, f))
          e.target.value = ''
        }}
      />
      {court.images.length === 0 && <p className="dbg-empty">No photos. Drop images here or click "Add photos".</p>}
      <div className="dbg-photos">
        {court.images.map((img, i) => (
          <figure key={img.file} className="dbg-photo">
            <img src={img.src} alt={`${court.name} photo ${i + 1}`} loading="lazy" />
            {i === 0 && <span className="dbg-cover">Cover</span>}
            <figcaption>
              <button className="dbg-link" disabled={busy || i === 0} onClick={() => move(i, i - 1)} aria-label="Move left">
                ←
              </button>
              <button
                className="dbg-link"
                disabled={busy || i === court.images.length - 1}
                onClick={() => move(i, i + 1)}
                aria-label="Move right"
              >
                →
              </button>
              <button className="dbg-link" disabled={busy || i === 0} onClick={() => move(i, 0)}>
                Cover
              </button>
              <button
                className="dbg-link"
                disabled={busy}
                onClick={() => {
                  replacing.current = img.file
                  replaceInput.current?.click()
                }}
              >
                Replace
              </button>
              <button
                className="dbg-link dbg-danger"
                disabled={busy}
                onClick={() => void run(() => api.deletePhoto(slug, img.file))}
              >
                Delete
              </button>
            </figcaption>
          </figure>
        ))}
      </div>
      {court.r2.removed?.length ? (
        <p className="muted small">{court.r2.removed.length} photo(s) will be deleted from R2 on the next upload.</p>
      ) : null}
    </div>
  )
}
