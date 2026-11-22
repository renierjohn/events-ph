// FireLab: pickleball tutorials and guides. Content lives in public/firelab.json; the SPA fetches it and the
// build (vite-plugin-generate-court-pages.ts) reads it to prebuild /firelab pages.
import { useEffect, useState } from 'react'
import type { LegalNode } from './legal.ts'

export type FireLabNode = LegalNode
export const FIRELAB_ANIMATIONS = ['rally', 'scoring', 'shoes', 'strategy', 'dupr', 'paddle', 'erne', 'starter', 'safety'] as const
export type FireLabAnimationKind = typeof FIRELAB_ANIMATIONS[number]
export type FireLabArticle = {
  slug: string
  title: string
  description: string
  category: string
  readMinutes: number
  /** Display text, e.g. "November 2026". */
  updated: string
  /** ISO dates (YYYY-MM-DD) for search engines. */
  publishedDate: string
  updatedDate: string
  animation?: FireLabAnimationKind
  sections: { id: string; title: string; content: FireLabNode[] }[]
}

export const FIRELAB_TITLE = 'FireLab: Pickleball Guides and Tutorials'
export const FIRELAB_DESCRIPTION = 'Learn how to play pickleball, keep score, choose shoes and use basic strategy. Simple guides for new and improving players in the Philippines.'

const TAGS = new Set(['div', 'p', 'h3', 'ul', 'li', 'strong'])
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const isSlug = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(v)

function isNode(v: unknown): v is FireLabNode {
  if (typeof v === 'string') return true
  if (!v || typeof v !== 'object') return false
  const n = v as { tag?: unknown; children?: unknown }
  return typeof n.tag === 'string' && TAGS.has(n.tag) && Array.isArray(n.children) && n.children.every(isNode)
}

export function isFireLabArticle(v: unknown): v is FireLabArticle {
  if (!v || typeof v !== 'object') return false
  const a = v as Record<string, unknown>
  return isSlug(a.slug) && isText(a.title) && isText(a.description) && isText(a.category) && isText(a.updated) && isDate(a.publishedDate) && isDate(a.updatedDate) &&
    typeof a.readMinutes === 'number' && a.readMinutes > 0 &&
    (a.animation === undefined || FIRELAB_ANIMATIONS.includes(a.animation as FireLabAnimationKind)) &&
    Array.isArray(a.sections) && a.sections.length > 0 &&
    a.sections.every(s => !!s && typeof s === 'object' && isSlug((s as Record<string, unknown>).id) && isText((s as Record<string, unknown>).title) &&
      Array.isArray((s as Record<string, unknown>).content) && ((s as Record<string, unknown>).content as unknown[]).every(isNode))
}

/** Validates a parsed firelab.json; throws on bad shape or duplicate slugs/section ids. */
export function parseFireLab(data: unknown): FireLabArticle[] {
  if (!Array.isArray(data)) throw new Error('firelab.json must be an array of articles')
  data.forEach((a, i) => { if (!isFireLabArticle(a)) throw new Error(`Invalid FireLab article at index ${i}`) })
  const articles = data as FireLabArticle[]
  if (new Set(articles.map(a => a.slug)).size !== articles.length) throw new Error('Duplicate FireLab slug')
  for (const a of articles) if (new Set(a.sections.map(s => s.id)).size !== a.sections.length) throw new Error(`Duplicate section id in ${a.slug}`)
  return articles
}

export function useFireLab() {
  const [state, setState] = useState<{ articles: FireLabArticle[] | null; error: boolean }>({ articles: null, error: false })
  useEffect(() => {
    let active = true
    const controller = new AbortController()
    fetch('/firelab.json', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('FireLab unavailable')
        const articles = parseFireLab(await response.json())
        if (active) setState({ articles, error: false })
      })
      .catch(() => { if (active) setState({ articles: null, error: true }) })
    return () => { active = false; controller.abort() }
  }, [])
  return state
}

export const fireLabTitle = (article: FireLabArticle) => `${article.title} | FireLab`
