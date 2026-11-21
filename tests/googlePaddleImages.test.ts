import { expect, test } from 'vitest'
import { defaultPaddleImageQuery, parseGoogleImageResults } from '../scripts/lib/googlePaddleImages.ts'

test('extracts full image and source page from Google image-result links', () => {
  const html = '<a href="/imgres?imgurl=https%3A%2F%2Fcdn.example.com%2Fpaddle.jpg&amp;imgrefurl=https%3A%2F%2Fexample.com%2Fproduct"><img src="https://encrypted-tbn0.gstatic.com/thumbnail" alt="Carbon paddle"></a>'
  expect(parseGoogleImageResults(html, 'query')).toEqual([{ imageUrl: 'https://cdn.example.com/paddle.jpg', thumbnailUrl: 'https://encrypted-tbn0.gstatic.com/thumbnail', pageUrl: 'https://example.com/product', title: 'Carbon paddle' }])
})

test('extracts structured original images, skips Google thumbnails, deduplicates and limits', () => {
  const html = 'script(["https://encrypted-tbn0.gstatic.com/thumb",200,150],["https://cdn.example.com/a.jpg?w\\u003d1200",1200,800],["https://cdn.example.com/a.jpg?w\\u003d1200",1200,800],["https://cdn.example.com/b.webp",1000,900]);'
  const results = parseGoogleImageResults(html, 'Brand paddle', 1)
  expect(results).toHaveLength(1)
  expect(results[0]).toMatchObject({ imageUrl: 'https://cdn.example.com/a.jpg?w=1200', title: 'Brand paddle', width: 800, height: 1200 })
})

test('unsafe URLs and tiny icons are not import candidates', () => {
  const html = '<a href="/imgres?imgurl=javascript%3Aalert(1)"><img src="data:bad"></a>["https://example.com/icon.png",16,16]'
  expect(parseGoogleImageResults(html, 'paddle')).toEqual([])
})

test('default query removes variant lists and avoids repeating the brand', () => {
  expect(defaultPaddleImageQuery({ brand: 'Sypik', model: 'Sypik Triton 5 Pro Ultimate (Gold / Mint)' })).toBe('Sypik Triton 5 Pro Ultimate pickleball paddle')
  expect(defaultPaddleImageQuery({ brand: 'Selkirk', model: 'LABS Project 008' })).toBe('Selkirk LABS Project 008 pickleball paddle')
  expect(defaultPaddleImageQuery({ brand: 'Selkirk', model: 'Selkirk OMNI Pickleball Paddle' })).toBe('Selkirk OMNI Pickleball Paddle')
})
