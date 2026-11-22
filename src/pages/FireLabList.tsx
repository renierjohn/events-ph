import { useState } from 'react'
import { Link } from 'react-router'
import FireLabAnimation from '../components/FireLabAnimation.tsx'
import { FIRELAB_DESCRIPTION, FIRELAB_TITLE, useFireLab } from '../data/firelab.ts'
import { usePageMeta } from '../data/pageMeta.ts'
import { SITE_NAME, SITE_URL } from '../data/seo.ts'

export default function FireLabList() {
  usePageMeta(`${FIRELAB_TITLE} | ${SITE_NAME}`, FIRELAB_DESCRIPTION, `${SITE_URL}/firelab`)
  const { articles, error } = useFireLab()
  const [active, setActive] = useState<string | null>(null)
  return (
    <main className="wrap legal-page firelab-page">
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><span aria-hidden="true">/</span><span aria-current="page">FireLab</span></nav>
      <header className="legal-header"><p className="eyebrow">FIRELAB · GUIDES</p><h1>FireLab</h1><p className="lead">{FIRELAB_DESCRIPTION}</p></header>
      {error ? <p className="muted" role="alert">FireLab guides couldn’t load. Refresh to try again.</p>
        : !articles ? <p className="muted" role="status">Loading guides…</p>
        : (
          <ul className="grid firelab-grid" aria-label="FireLab guides">
            {articles.map(article => (
              <li key={article.slug} className="card firelab-card" onMouseEnter={() => setActive(article.slug)} onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(article.slug)} onBlur={() => setActive(null)}>
                {article.animation && <FireLabAnimation kind={article.animation} compact playing={active === article.slug} />}
                <div className="card-body">
                  <p className="firelab-card-top"><span className="chip">{article.category}</span><span className="small muted">{article.readMinutes} min read</span></p>
                  <h2 className="card-title"><Link to={`/firelab/${article.slug}`}>{article.title}</Link></h2>
                  <p className="muted">{article.description}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
    </main>
  )
}
