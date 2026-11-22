import { useCallback, useEffect, useState } from 'react'
import { api, type PageAudit, type Preview } from './api.ts'

const SCOPES = ['all', 'home', 'list', 'paddles', 'legal', 'firelab', 'court'] as const

export default function SeoPage() {
  const [data, setData] = useState<PageAudit[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [scope, setScope] = useState<(typeof SCOPES)[number]>('all')
  const load = useCallback(() => {
    api
      .seo()
      .then((r) => {
        setError('error' in r ? r.error : null)
        if (!('error' in r)) setData(r)
      })
      .catch((e: Error) => setError(e.message))
  }, [])
  useEffect(load, [load])

  const pages = (data ?? []).filter((p) => scope === 'all' || p.scope === scope)
  const count = (level: string) => pages.reduce((n, p) => n + p.issues.filter((i) => i.level === level).length, 0)

  return (
    <section>
      <div className="dbg-head">
        <h1>SEO audit</h1>
        <button className="btn" onClick={load}>
          Re-run
        </button>
      </div>
      <p className="muted small">Audits the built HTML in dist/. Run `bun run build` after changing pages or publishing courts.</p>
      {error && <p className="dbg-error">{error}</p>}
      <div className="filters">
        <select aria-label="Scope" value={scope} onChange={(e) => setScope(e.target.value as (typeof SCOPES)[number])}>
          {SCOPES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <span className="dbg-badge dbg-badge-error">{count('error')} error</span>
        <span className="dbg-badge dbg-badge-warn">{count('warn')} warn</span>
        <span className="dbg-badge dbg-badge-info">{count('info')} info</span>
        <span className="muted small">{pages.length} pages</span>
      </div>
      <div className="dbg-seo">
        {pages.map((p) => {
          const worst = p.issues.some((i) => i.level === 'error') ? 'error' : p.issues.some((i) => i.level === 'warn') ? 'warn' : 'ok'
          return (
            <details key={p.path} open={worst === 'error' || p.scope !== 'court'}>
              <summary>
                <span className={`dbg-dot dbg-dot-${worst}`} />
                {p.url.replace(/^https?:\/\/[^/]+/, '') || '/'}
                <span className="muted small">{p.issues.length} issue(s)</span>
                {p.preview.image && <img className="dbg-seo-thumb" src={localSrc(p.preview.image)} alt="" width={48} height={25} loading="lazy" />}
              </summary>
              <SharePreview url={p.url} preview={p.preview} />
              {p.issues.length === 0 ? (
                <p className="muted small">No issues.</p>
              ) : (
                <ul>
                  {p.issues.map((i, n) => (
                    <li key={n}>
                      <span className={`dbg-badge dbg-badge-${i.level}`}>{i.code}</span> {i.msg}
                    </li>
                  ))}
                </ul>
              )}
            </details>
          )
        })}
      </div>
    </section>
  )
}

/** Production image URLs point at events-ph.com; load them from the dev server so new images show before deploy. */
const localSrc = (url: string) => url.replace(/^https?:\/\/(?:www\.)?events-ph\.com/, '')

/** How the page looks when shared (Facebook / Messenger / X large card) and in Google results. */
function SharePreview({ url, preview }: { url: string; preview: Preview }) {
  const host = new URL(url).host
  return (
    <div className="dbg-preview">
      <figure className="dbg-share-card">
        {preview.image ? (
          <img src={localSrc(preview.image)} alt={preview.imageAlt ?? ''} loading="lazy" />
        ) : (
          <div className="dbg-share-noimage">No og:image</div>
        )}
        <figcaption>
          <span className="dbg-share-host">{host.toUpperCase()}</span>
          <strong>{preview.title}</strong>
          <span>{preview.description}</span>
        </figcaption>
      </figure>
      <div className="dbg-google">
        <span className="dbg-google-url">{host} › {new URL(url).pathname.replace(/^\//, '').replace(/\//g, ' › ') || ''}</span>
        <span className="dbg-google-title">{preview.title}</span>
        <span className="dbg-google-desc">{preview.description}</span>
        <dl className="small muted">
          <dt>og:image</dt>
          <dd>{preview.image ? <a href={localSrc(preview.image)} target="_blank" rel="noreferrer">{preview.image}</a> : '—'}</dd>
          <dt>Size</dt>
          <dd>{preview.imageSize ?? 'not declared'}</dd>
          <dt>Alt</dt>
          <dd>{preview.imageAlt ?? '—'}</dd>
          <dt>Twitter card</dt>
          <dd>{preview.card ?? '—'}</dd>
        </dl>
      </div>
    </div>
  )
}
