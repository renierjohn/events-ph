import { createElement, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import FireLabAnimation from '../components/FireLabAnimation.tsx'
import { FreeComments } from '../components/FreeComments.tsx'
import { fireLabTitle, useFireLab, type FireLabArticle, type FireLabNode } from '../data/firelab.ts'
import { usePageMeta } from '../data/pageMeta.ts'
import { SITE_URL } from '../data/seo.ts'
import NotFound from './NotFound.tsx'

function renderNode(node: FireLabNode, index: number): React.ReactNode {
  return typeof node === 'string' ? node : createElement(node.tag, { key: index }, node.children.map(renderNode))
}

export default function FireLabDetail() {
  const slug = useParams().slug ?? ''
  const { articles, error } = useFireLab()
  if (error) return <main className="wrap center muted"><p role="alert">This guide couldn’t load. Refresh to try again.</p></main>
  if (!articles) return <main className="wrap center muted"><p role="status">Loading…</p></main>
  const article = articles.find(a => a.slug === slug)
  return article ? <Article key={article.slug} article={article} all={articles} /> : <NotFound />
}

function Article({ article, all }: { article: FireLabArticle; all: FireLabArticle[] }) {
  usePageMeta(fireLabTitle(article), article.description, `${SITE_URL}/firelab/${article.slug}`)
  const more = all.filter(a => a.slug !== article.slug)
  return (
    <main className="wrap legal-page firelab-page">
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><span aria-hidden="true">/</span><Link to="/firelab">FireLab</Link><span aria-hidden="true">/</span><span aria-current="page">{article.title}</span></nav>
      <header className={`legal-header${article.animation ? ' firelab-hero' : ''}`}>
        <div><p className="eyebrow">FIRELAB · {article.category.toUpperCase()}</p><h1>{article.title}</h1><p className="lead">{article.description}</p><p className="legal-updated small">{article.readMinutes} min read · Updated <time dateTime={article.updatedDate}>{article.updated}</time></p></div>
        {article.animation && <FireLabAnimation kind={article.animation} />}
      </header>
      <div className="legal-layout">
        <Toc sections={article.sections} />
        <article className="legal-body" aria-label={article.title}>{article.sections.map((section, index) => <section id={section.id} key={section.id} tabIndex={-1}><h2><span className="legal-section-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>{section.title}</h2>{section.content.map(renderNode)}</section>)}</article>
      </div>
      <FreeComments />
      {more.length > 0 && (
        <nav className="legal-related firelab-more" aria-label="More FireLab guides">
          <p>More from FireLab</p>
          {more.map(a => <Link key={a.slug} className="btn btn-outline" to={`/firelab/${a.slug}`}>{a.title} <span aria-hidden="true">→</span></Link>)}
          <Link className="text-link" to="/firelab">All guides</Link>
        </nav>
      )}
    </main>
  )
}

/** Sidebar on desktop; on mobile a collapsed bar stuck to the bottom of the screen that opens upward. */
function Toc({ sections }: { sections: FireLabArticle['sections'] }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])
  return (
    <aside className="legal-sidebar firelab-toc" data-open={open || undefined}>
      <nav aria-label="On this page">
        <h2>On this page</h2>
        <button type="button" className="firelab-toc-toggle" aria-expanded={open} aria-controls="firelab-toc-list" onClick={() => setOpen(o => !o)}>
          <span>On this page <span className="muted">· {sections.length} sections</span></span><span className="firelab-toc-chevron" aria-hidden="true">▴</span>
        </button>
        <ol id="firelab-toc-list">{sections.map(section => <li key={section.id}><a href={`#${section.id}`} onClick={() => setOpen(false)}>{section.title}</a></li>)}</ol>
      </nav>
    </aside>
  )
}
