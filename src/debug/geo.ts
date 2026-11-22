/** GeoJSON geometry as returned by Nominatim's polygon_geojson. Points/lines have no area, so nothing is inside them. */
export type Geometry =
  | { type: 'Polygon'; coordinates: number[][][] }
  | { type: 'MultiPolygon'; coordinates: number[][][][] }
  | { type: string; coordinates: unknown }

export type Boundary = { name: string; geojson: Geometry }

/** Ray casting on one ring of [lng, lat] pairs. */
function inRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** First ring is the outline, the rest are holes. */
const inPolygon = (lng: number, lat: number, rings: number[][][]) =>
  rings.length > 0 && inRing(lng, lat, rings[0]) && !rings.slice(1).some((h) => inRing(lng, lat, h))

export function pointInGeometry(lat: number, lng: number, g: Geometry): boolean {
  if (g.type === 'Polygon') return inPolygon(lng, lat, g.coordinates as number[][][])
  if (g.type === 'MultiPolygon') return (g.coordinates as number[][][][]).some((p) => inPolygon(lng, lat, p))
  return false
}

export const hasArea = (g: Geometry) => g.type === 'Polygon' || g.type === 'MultiPolygon'
