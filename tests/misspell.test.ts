import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { readMisspellings, removeMisspelling, saveMisspelling } from '../scripts/lib/misspell.ts'
import { filterCourts } from '../src/data/courts.ts'
import { editDistance, suggestCorrection, suggestFrom } from '../src/data/misspell.ts'
import type { CourtIndexItem } from '../src/types/court.ts'

const court = (slug: string, name: string, city: string, province: string): CourtIndexItem => ({ slug, name, city, province, rating: 4, reviews: 1, coordinates: { lat: 0, lng: 0 }, thumbnail: null, address: null })
const courts = [court('a', 'Smash Pickleball Club', 'Dumaguete', 'Negros Oriental'), court('b', 'Sibulan Courts', 'Sibulan', 'Negros Oriental'), court('c', 'BGC Hub', 'Taguig', 'Metro Manila')]
const dictionary = [{ misspelling: 'pikleball', correction: 'pickleball' }, { misspelling: 'fort bonifacio', correction: 'Taguig' }]

const dirs: string[] = []
const file = () => { const dir = mkdtempSync(join(tmpdir(), 'misspell-')); dirs.push(dir); return join(dir, 'misspell.json') }
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

test('edit distance counts substitutions, insertions and transpositions', () => {
  expect(editDistance('dumagete', 'dumaguete')).toBe(1)
  expect(editDistance('tagiug', 'taguig')).toBe(1)
  expect(editDistance('abc', 'abcdefgh', 2)).toBe(3)
})

test('dictionary entries win, including phrases, and keep other words', () => {
  expect(suggestCorrection('pikleball', courts, dictionary)).toBe('pickleball')
  expect(suggestCorrection('Fort Bonifacio courts', courts, dictionary)).toBe('Taguig courts')
  expect(suggestCorrection('PIKLEBALL dumaguete', courts, dictionary)).toBe('pickleball dumaguete')
})

test('unknown words are fuzzy-matched to court vocabulary with its casing', () => {
  expect(suggestCorrection('dumagete', courts, [])).toBe('Dumaguete')
  expect(suggestCorrection('Sibulam', courts, [])).toBe('Sibulan')
  expect(suggestCorrection('smash dumagete', courts, [])).toBe('smash Dumaguete')
})

test('no suggestion for correct, short or hopeless queries', () => {
  expect(suggestCorrection('Dumaguete', courts, dictionary)).toBeNull()
  expect(suggestCorrection('zq', courts, dictionary)).toBeNull()
  expect(suggestCorrection('xylophone', courts, dictionary)).toBeNull()
  expect(suggestCorrection('   ', courts, dictionary)).toBeNull()
})

test('court filter matches every word in any order', () => {
  expect(filterCourts(courts, 'dumaguete pickleball', '').map(c => c.slug)).toEqual(['a'])
  expect(filterCourts(courts, 'negros', '').map(c => c.slug).sort()).toEqual(['a', 'b'])
})

test('misspell.json storage validates, rejects duplicates, edits and deletes', () => {
  const path = file()
  expect(readMisspellings(path)).toEqual([])
  saveMisspelling(path, { misspelling: ' Dumagete ', correction: 'Dumaguete' })
  saveMisspelling(path, { misspelling: 'bgc', correction: 'Taguig' })
  expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual([{ misspelling: 'bgc', correction: 'Taguig' }, { misspelling: 'Dumagete', correction: 'Dumaguete' }])
  expect(() => saveMisspelling(path, { misspelling: 'dumagete', correction: 'X' })).toThrow('already exists')
  expect(() => saveMisspelling(path, { misspelling: 'Dumaguete', correction: 'dumaguete' })).toThrow('must differ')
  expect(() => saveMisspelling(path, { misspelling: 'x', correction: 'y', extra: 1 })).toThrow('Unknown field')
  expect(saveMisspelling(path, { misspelling: 'dumagette', correction: 'Dumaguete' }, 'Dumagete').misspelling).toBe('dumagette')
  expect(readMisspellings(path).map(e => e.misspelling)).toEqual(['bgc', 'dumagette'])
  expect(removeMisspelling(path, 'BGC')).toBe('BGC')
  expect(() => removeMisspelling(path, 'bgc')).toThrow('not found')
})

test('the published dictionary is valid', () => {
  expect(readMisspellings('public/misspell.json').length).toBeGreaterThan(10)
})

test('paddle search uses the dictionary, then fuzzy matches brand and model words with their casing', () => {
  const texts = ['JOOLA Perseus 16mm elongated carbon', 'Selkirk Vanguard Power Air hybrid']
  const paddleDictionary = [{ misspelling: 'jola', correction: 'JOOLA' }]
  expect(suggestFrom('jola perseus', texts, paddleDictionary)).toBe('JOOLA perseus')
  expect(suggestFrom('selkrik vanguard', texts, [])).toBe('Selkirk vanguard')
  expect(suggestFrom('joola', texts, paddleDictionary)).toBeNull()
})

test('public misspell.json has no correction that maps back onto another misspelling', () => {
  const entries = readMisspellings('public/misspell.json')
  const typos = new Set(entries.map(e => e.misspelling.toLowerCase()))
  expect(entries.filter(e => typos.has(e.correction.toLowerCase()))).toEqual([])
})
