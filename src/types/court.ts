export type CourtImage = { file: string; src: string; source: string }

export type R2State = {
  complete: boolean
  uploadedAt?: string
  files: Record<string, { key: string; bytes: number }>
  removed?: string[]
}

export type Coordinates = { lat: number; lng: number }

export type Court = {
  slug: string
  placeId: string
  name: string
  category: string | null
  rating: number | null
  reviews: number | null
  address: string | null
  phone: string | null
  website: string | null
  plusCode: string | null
  hours: Record<string, string> | null
  city: string
  province: string
  coordinates: Coordinates
  mapsUrl: string
  thumbnail: string | null
  images: CourtImage[]
  scrapedAt: string
  r2: R2State
}

export type CourtIndexItem = Pick<
  Court,
  'slug' | 'name' | 'rating' | 'reviews' | 'city' | 'province' | 'coordinates' | 'thumbnail' | 'address'
> & {
  /** Opening hours for "open now" / "open late" search. Optional: indexes published before it was added lack it. */
  hours?: Court['hours']
}
