import { jsPDF } from 'jspdf'
import { expect, test } from 'vitest'
import { buildMatchPdf } from '../src/data/matchPdf.ts'
import { addPlayers, generateRound, newSession, setWinner, togglePlayer } from '../src/data/opMatch.ts'

const text = (doc: jsPDF) => doc.output()

test('PDF lists court, standings and every activity entry with the site footer', () => {
  let s = generateRound(newSession('Saturday “KOTC”', 'singles', 1, ['Ana', 'Ñino'], 0, 'king', { name: 'Smash Club', slug: 'smash-club' }), () => .1)
  s = setWinner(s, 0, 0, 1)
  s = togglePlayer(addPlayers(s, ['Cy'], 2), 2, 3)
  const out = text(buildMatchPdf(jsPDF, s, { name: 'Smash Club', detail: 'Taguig, Metro Manila', url: 'https://events-ph.com/courts/smash-club', image: null }, null, 0))
  for (const t of ['MATCH  ·  KING OF THE COURT', 'Saturday "KOTC"', 'Smash Club', 'Taguig, Metro Manila', 'Players & standings', 'WIN %', 'ON BREAK', 'Activity', 'Session created with 2 players', 'Cy is taking a break', 'Page 1 of 1'])
    expect(out).toContain(t)
  expect(out).toContain('100%')
})

test('long activity logs flow onto more pages; no court card without a court', () => {
  let s = newSession('Club night', 'doubles', 2, Array.from({ length: 40 }, (_, i) => `Player ${i + 1}`), 0)
  for (let i = 0; i < 60; i++) s = togglePlayer(s, i % 40, i)
  const doc = buildMatchPdf(jsPDF, s, null, null, 0)
  expect(doc.getNumberOfPages()).toBeGreaterThan(1)
  expect(text(doc)).not.toContain('COURT\n')
  expect(text(doc)).toContain('MATCH  ·  OPEN PLAY')
})
