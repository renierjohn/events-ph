import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'

const SITE_KEY = '7b82c894cb7643b48ff8c708f0e80987'

/** freecomments.io embed. JSX <script> tags never execute, so the embed script is injected on mount and re-run per page. */
function FreeCommentsEmbed({ id, src, data }: { id: string; src: string; data?: Record<string, string> }) {
  const host = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()
  useEffect(() => {
    const el = host.current
    if (!el) return
    const script = document.createElement('script')
    script.src = src
    script.async = true
    script.dataset.siteKey = SITE_KEY
    Object.assign(script.dataset, data)
    el.after(script)
    return () => { script.remove(); el.replaceChildren() }
  }, [pathname, src, data])
  return <div id={id} ref={host} />
}

export function FreeComments() {
  return <FreeCommentsEmbed id="free-comments" src="https://freecomments.io/embed.js" />
}

const REVIEWS_DATA = { layout: 'carousel' }

export function FreeReviews() {
  return <FreeCommentsEmbed id="free-reviews" src="https://freecomments.io/embed-reviews.js" data={REVIEWS_DATA} />
}
