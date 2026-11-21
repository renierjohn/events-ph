import { createElement, useEffect } from 'react'
import { Link } from 'react-router'
import { LEGAL_PAGES, type LegalNode, type LegalPageId } from '../data/legal.ts'
import { SITE_NAME, SITE_URL } from '../data/seo.ts'

function renderNode(node: LegalNode, index: number): React.ReactNode {
  return typeof node === 'string' ? node : createElement(node.tag, { key: index }, node.children.map(renderNode))
}

export default function LegalPage({ page }: { page: LegalPageId }) {
  const policy = LEGAL_PAGES[page]
  useEffect(() => {
    document.title = `${policy.title} | ${SITE_NAME}`
    const description = document.querySelector('meta[name="description"]')
    const previousDescription = description?.getAttribute('content') ?? ''
    description?.setAttribute('content', policy.description)
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    const previousCanonical = canonical?.getAttribute('href') ?? ''
    canonical?.setAttribute('href', `${SITE_URL}/${page}`)
    return () => {
      description?.setAttribute('content', previousDescription)
      canonical?.setAttribute('href', previousCanonical)
    }
  }, [page, policy])
  return (
    <main className="wrap legal-page">
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><span aria-hidden="true">/</span><span aria-current="page">{policy.title}</span></nav>
      <header className="legal-header"><p className="eyebrow">EVENTS PH · POLICIES</p><h1>{policy.title}</h1><p className="lead">{policy.description}</p><p className="legal-updated small">Last updated: <time dateTime={policy.updatedDate}>{policy.updated}</time></p></header>
      <div className="legal-layout">
        <aside className="legal-sidebar"><nav aria-label="On this page"><h2>On this page</h2><ol>{policy.sections.map(section => <li key={section.id}><a href={`#${section.id}`}>{section.title}</a></li>)}</ol></nav></aside>
        <article className="legal-body" aria-label={policy.title}>{policy.sections.map((section, index) => <section id={section.id} key={section.id} tabIndex={-1}><h2><span className="legal-section-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>{section.title}</h2>{section.content.map(renderNode)}</section>)}</article>
      </div>
      <div className="legal-related"><p>{page === 'privacy' ? 'Read the terms for using Events PH.' : 'Learn how information is handled on Events PH.'}</p><Link className="btn btn-outline" to={page === 'privacy' ? '/terms' : '/privacy'}>{LEGAL_PAGES[page === 'privacy' ? 'terms' : 'privacy'].title} <span aria-hidden="true">→</span></Link><a className="text-link" href="#main-content">Back to top ↑</a></div>
    </main>
  )
}
