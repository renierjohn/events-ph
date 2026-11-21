import type { Court } from '../../src/types/court.ts'

export function makeCourt(over: Partial<Court> = {}): Court {
  return {
    slug: 'bgc-hub',
    placeId: 'ChIJbgc',
    name: 'BGC Pickleball Hub',
    category: 'Pickleball court',
    rating: 4.6,
    reviews: 128,
    address: '5th Ave, Taguig',
    phone: '0917 000 0000',
    website: 'https://facebook.com/bgchub',
    plusCode: 'G3VQ+58 Taguig',
    hours: { Monday: '6 AM–10 PM' },
    city: 'Taguig',
    province: 'Metro Manila',
    coordinates: { lat: 14.55, lng: 121.05 },
    mapsUrl: 'https://www.google.com/maps/place/?q=place_id:ChIJbgc',
    thumbnail: '/courts/bgc-hub/1.webp',
    images: [{ file: '1.webp', src: '/courts/bgc-hub/1.webp', source: 'https://lh3.googleusercontent.com/p/x' }],
    scrapedAt: '2026-11-21T00:00:00Z',
    r2: { complete: false, files: {} },
    ...over,
  }
}
