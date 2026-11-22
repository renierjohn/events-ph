import { useEffect } from 'react'

/** Sets the document title, meta description and canonical URL; restores the previous description/canonical on unmount. */
export function usePageMeta(title: string, description: string, canonical: string) {
  useEffect(() => {
    document.title = title
    const meta = document.querySelector('meta[name="description"]')
    const link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    const previousDescription = meta?.getAttribute('content') ?? ''
    const previousCanonical = link?.getAttribute('href') ?? ''
    meta?.setAttribute('content', description)
    link?.setAttribute('href', canonical)
    return () => {
      meta?.setAttribute('content', previousDescription)
      link?.setAttribute('href', previousCanonical)
    }
  }, [title, description, canonical])
}
