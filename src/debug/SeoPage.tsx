import { useCallback, useEffect, useState } from 'react'
import { api, type PageAudit } from './api.ts'

const SCOPES = ['all', 'home', 'list', 'court'] as const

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
            <details key={p.path} open={worst === 'error'}>
              <summary>
                <span className={`dbg-dot dbg-dot-${worst}`} />
                {p.url.replace(/^https?:\/\/[^/]+/, '') || '/'}
                <span className="muted small">{p.issues.length} issue(s)</span>
              </summary>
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
