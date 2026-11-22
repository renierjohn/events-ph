import { describe, expect, it } from 'vitest'
import { pointInGeometry } from '../src/debug/geo.ts'

const square = (x0: number, y0: number, x1: number, y1: number) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]

describe('pointInGeometry', () => {
  it('handles polygons with holes', () => {
    const g = { type: 'Polygon', coordinates: [square(0, 0, 10, 10), square(4, 4, 6, 6)] }
    expect(pointInGeometry(2, 2, g)).toBe(true)
    expect(pointInGeometry(5, 5, g)).toBe(false)
    expect(pointInGeometry(11, 5, g)).toBe(false)
  })
  it('handles multipolygons and takes lat before lng', () => {
    const g = { type: 'MultiPolygon', coordinates: [[square(0, 0, 1, 1)], [square(120, 10, 121, 11)]] }
    expect(pointInGeometry(10.5, 120.5, g)).toBe(true)
    expect(pointInGeometry(120.5, 10.5, g)).toBe(false)
  })
  it('treats points as having no area', () => {
    expect(pointInGeometry(1, 1, { type: 'Point', coordinates: [1, 1] })).toBe(false)
  })
})
