import { describe, expect, test } from 'vitest'
import { pinPopupHtml } from '../src/data/popup.ts'

describe('pinPopupHtml', () => {
  test('photo, name, rating, distance and link', () => {
    const html = pinPopupHtml({ slug: 'bgc-hub', name: 'BGC <Hub>', thumbnail: '/courts/bgc-hub/a.webp', rating: 4.6, reviews: 12, city: 'Taguig' }, 0.775)
    expect(html).toContain('<img class="pop-img" src="/courts/bgc-hub/a.webp" alt="BGC &lt;Hub&gt;"')
    expect(html).toContain('BGC &lt;Hub&gt;')
    expect(html).toContain('★ 4.6')
    expect(html).toContain('(12)')
    expect(html).toContain('775 m away')
    expect(html).toContain('href="/courts/bgc-hub"')
  })
  test('placeholder without photo; "You are here" without distance or link', () => {
    const html = pinPopupHtml({ slug: 'x', name: 'X', thumbnail: null, rating: null, reviews: null, city: 'Taguig' })
    expect(html).toContain('pop-img-empty')
    expect(html).not.toContain('<img class="pop-img"')
    expect(html).toContain('src="/logo.png"')
    expect(html).not.toContain('★')
    expect(html).toContain('You are here')
    expect(html).not.toContain('href=')
  })
})
