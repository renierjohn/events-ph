import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import {
  addPlayers, currentRound, encodeSession, generateRound, matchCount, MAX_COURTS, nameOf, newSession, parseNames, removePlayer,
  modeOf, roundComplete, setCourts, setScore, setWinner, standings, teamSize, togglePlayer, undoRound,
  type Format, type Match, type MatchCourt, type Mode, type Session,
} from '../data/opMatch.ts'
import { SITE_URL } from '../data/seo.ts'
import { Icon } from './Icon.tsx'
import { ShareBar } from './ShareBar.tsx'
import { CourtPicker } from './CourtPicker.tsx'
import { downloadMatchPdf } from '../data/matchPdf.ts'
import type { SyncStatus } from '../data/matchCloud.ts'
import type { CourtIndexItem } from '../types/court.ts'

const KIND_LABEL: Record<Match['kind'], string> = { random: 'Random draw', winners: 'Winners vs Winners', losers: 'Losers vs Losers', mixed: 'Mixed', king: 'Winners stay', queue: 'Next in line' }
const MODE_COPY: Record<Mode, { name: string; title: string; about: string; next: string; waiting: string }> = {
  op: {
    name: 'Open Play', title: 'Open Play generator', next: 'Next round · W vs W / L vs L', waiting: 'Resting',
    about: 'Round 1 is a random draw. After that, winners play winners and losers play losers, with partners reshuffled and sit-outs rotated fairly. Everything saves on this device.',
  },
  king: {
    name: 'King of the Court', title: 'King of the Court generator', next: 'Next round · Winners stay', waiting: 'Up next',
    about: 'Round 1 is a random draw. After that, the winners stay on their court and the next players in line challenge them; losers go to the back of the line. Everything saves on this device.',
  },
}

const SYNC_LABEL: Record<Exclude<SyncStatus, 'off'>, string> = { saving: 'Publishing…', saved: 'Live in Recent Matches', error: 'Not published · saved on this device' }

/** "Create Match" button that opens a choice of Open Play or King of the Court. */
/** Red dot on a button's top-left corner for new matches or activity. */
export const NewDot = () => <><span className="op-dot" aria-hidden="true" /><span className="sr-only"> (new activity)</span></>

export function CreateMatchButton({ onPick, onRecent, recentUnseen = false, buttonRef, className = '' }: {
  onPick: (mode: Mode) => void; onRecent?: () => void; recentUnseen?: boolean; buttonRef?: React.Ref<HTMLButtonElement>; className?: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="op-pick">
      <button ref={buttonRef} type="button" className={`btn btn-outline op-cta ${className}`} aria-expanded={open} onClick={() => setOpen(o => !o)}><Icon name="play" />Create Match{recentUnseen && !open && <NewDot />}</button>
      {open && <div className="op-pick-menu" role="group" aria-label="Choose match type">
        {(['op', 'king'] as const).map(mode => <button key={mode} type="button" className="btn btn-outline" onClick={() => { setOpen(false); onPick(mode) }}>{MODE_COPY[mode].name}</button>)}
        {onRecent && <button type="button" className="btn btn-outline" onClick={() => { setOpen(false); onRecent() }}>Recent Matches{recentUnseen && <NewDot />}</button>}
      </div>}
    </div>
  )
}
const time = (at: number) => new Date(at).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })

type Props = {
  session: Session | null
  onChange: (session: Session | null) => void
  onClose: () => void
  shared?: { session: Session; onAccept: () => void; onDecline: () => void } | null
  /** Inside another page (court detail): no outer .wrap, h2 heading, custom close label. */
  embedded?: boolean
  closeLabel?: string
  defaultTitle?: string
  /** Page the share link opens; ?op=… is appended. */
  shareUrl?: string
  /** Match type picked from "Create Match"; a saved session of the other type is kept until a new one is created. */
  mode?: Mode
  /** Court list for the "Court name" field (homepage). Omit to hide the field; `court` then fixes the venue. */
  courtOptions?: CourtIndexItem[] | null
  court?: MatchCourt
  /** Court page: whether this match is published to the court's Recent matches. */
  syncStatus?: SyncStatus
}

function Setup({ onCreate, defaultTitle = '', mode, replacing, courtOptions, court: fixedCourt }: {
  onCreate: (session: Session) => void; defaultTitle?: string; mode: Mode; replacing: Session | null; courtOptions?: CourtIndexItem[] | null; court?: MatchCourt
}) {
  const [court, setCourt] = useState<MatchCourt | null>(fixedCourt ?? null)
  const [title, setTitle] = useState(defaultTitle)
  const [format, setFormat] = useState<Format>('doubles')
  const [courts, setCourtsValue] = useState('2')
  const [names, setNames] = useState('')
  const [error, setError] = useState<string | null>(null)
  const count = new Set(parseNames(names).map(n => n.trim().toLowerCase()).filter(Boolean)).size
  const need = teamSize(format) * 2
  const submit = () => {
    const session = newSession(title, format, Number(courts), parseNames(names), Date.now(), mode, court)
    if (session.players.length < need) { setError(`Add at least ${need} players for ${format}.`); return }
    try { onCreate(generateRound(session)) } catch (e) { setError((e as Error).message) }
  }
  return (
    <form className="op-card op-setup" onSubmit={e => { e.preventDefault(); submit() }}>
      <h2>Set up your {mode === 'king' ? 'King of the Court' : 'open play'}</h2>
      {replacing && <p className="op-hint">Creating this replaces your saved {MODE_COPY[modeOf(replacing)].name} “{replacing.title}”.</p>}
      <div className="op-setup-grid">
        <label className="op-field">Session name<input value={title} maxLength={60} placeholder="Saturday open play" onChange={e => setTitle(e.target.value)} /></label>
        <fieldset className="op-field op-segment"><legend>Format</legend>
          {(['doubles', 'singles'] as const).map(f => <label key={f} className={format === f ? 'on' : ''}><input type="radio" name="op-format" value={f} checked={format === f} onChange={() => setFormat(f)} />{f === 'doubles' ? 'Doubles' : 'Singles'}</label>)}
        </fieldset>
        <label className="op-field">Courts<input type="number" min={1} max={MAX_COURTS} value={courts} onChange={e => setCourtsValue(e.target.value)} /></label>
      </div>
      {courtOptions !== undefined && <CourtPicker courts={courtOptions} value={court} onChange={setCourt} />}
      <label className="op-field">Players <span className="op-hint">one per line, or separated by commas · {count} added</span>
        <textarea rows={6} value={names} placeholder={'Ana\nBen\nCarla\nDan…'} onChange={e => { setNames(e.target.value); setError(null) }} />
      </label>
      {error && <p className="op-error" role="alert">{error}</p>}
      <button className="btn btn-primary btn-lg op-generate"><Icon name="play" />Generate first round</button>
    </form>
  )
}

export function MatchCard({ session, match, index, editable, onWinner, onScore }: {
  session: Session; match: Match; index: number; editable: boolean
  onWinner: (index: number, side: 0 | 1) => void; onScore: (index: number, side: 0 | 1, value: number | null) => void
}) {
  return (
    <article className={`op-match op-${match.kind}`} aria-label={`Court ${match.court}`}>
      <header><strong>Court {match.court}</strong><span className="op-kind">{KIND_LABEL[match.kind]}</span></header>
      {match.teams.map((team, side) => {
        const won = match.winner === side, lost = match.winner !== null && !won
        return (
          <div key={side} className={`op-team${won ? ' won' : ''}${lost ? ' lost' : ''}`}>
            <button type="button" className="op-team-btn" disabled={!editable} aria-pressed={won}
              aria-label={`${team.map(id => nameOf(session, id)).join(' and ')}${won ? ', winner' : ''}. ${editable ? 'Mark as winner' : ''}`}
              onClick={() => onWinner(index, side as 0 | 1)}>
              <span className="op-team-names">{team.map(id => <span key={id}>{nameOf(session, id)}</span>)}</span>
              <span className="op-team-badge">{won ? '🏆 Won' : editable ? 'Tap if won' : lost ? 'Lost' : ''}</span>
            </button>
            <input className="op-score" type="number" inputMode="numeric" min={0} max={99} disabled={!editable} aria-label={`Score for ${team.map(id => nameOf(session, id)).join(' and ')}`}
              value={match.score[side] ?? ''} onChange={e => onScore(index, side as 0 | 1, e.target.value === '' ? null : Number(e.target.value))} />
          </div>
        )
      }).reduce<React.ReactNode[]>((acc, el, i) => (i ? [...acc, <span key="vs" className="op-vs" aria-hidden="true">vs</span>, el] : [el]), [])}
    </article>
  )
}

export function OpMatchBanner({ session: saved, onChange, onClose, shared, embedded = false, closeLabel = 'Back to search', defaultTitle, shareUrl: shareBase = `${SITE_URL}/`, mode: picked, courtOptions, court, syncStatus = 'off' }: Props) {
  const mode = picked ?? (saved ? modeOf(saved) : 'op')
  // A saved match of the other type shows the setup until the new one is created.
  const session = saved && modeOf(saved) === mode ? saved : null
  const copy = MODE_COPY[mode]
  const heading = useRef<HTMLHeadingElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [newNames, setNewNames] = useState('')
  const [confirmReset, setConfirmReset] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [pdf, setPdf] = useState<'idle' | 'busy' | 'error'>('idle')
  const savePdf = async () => {
    if (!session || pdf === 'busy') return
    setPdf('busy')
    try { await downloadMatchPdf(session); setPdf('idle') } catch { setPdf('error') }
  }
  useEffect(() => { heading.current?.focus() }, [])
  const round = session ? currentRound(session) : undefined
  const table = useMemo(() => (session ? standings(session) : []), [session])
  const shareUrl = session ? `${shareBase}?op=${encodeSession(session)}` : ''
  const resting = new Set(round?.resting ?? [])
  const apply = (fn: (s: Session) => Session) => {
    if (!session) return
    setError(null)
    try { onChange(fn(session)) } catch (e) { setError((e as Error).message) }
  }
  const fits = session ? matchCount(session) : 0

  return (
    <div className={`op-banner${embedded ? ' op-embedded' : ' wrap'}`}>
      <div className="op-heading">
        <div>
          <p className="eyebrow"><Icon name="play" /> OPEN PLAY</p>
          {embedded
            ? <h2 className="op-title" ref={heading} tabIndex={-1}>{session ? session.title : copy.title}</h2>
            : <h1 ref={heading} tabIndex={-1}>{session ? session.title : copy.title}</h1>}
          {session?.court && <p className="op-venue"><Icon name="pin" />{session.court.slug ? <Link to={`/courts/${session.court.slug}`}>{session.court.name}</Link> : session.court.name}</p>}
          <p className="muted">{copy.about}</p>
        </div>
        <div className="op-heading-actions"><button type="button" className="btn btn-outline" onClick={onClose}>{closeLabel}</button></div>
      </div>

      {shared && <div className="op-card op-shared" role="alert">
        <p><strong>Open the shared match “{shared.session.title}”?</strong> It will replace the match saved on this device.</p>
        <div className="op-row"><button type="button" className="btn btn-primary" onClick={shared.onAccept}>Open shared match</button><button type="button" className="btn btn-outline" onClick={shared.onDecline}>Keep my match</button></div>
      </div>}

      {!session ? <Setup key={mode} onCreate={s => onChange(s)} defaultTitle={defaultTitle} mode={mode} replacing={saved} courtOptions={courtOptions} court={court} /> : <>
        {error && <p className="op-error" role="alert">{error}</p>}
        <div className="op-layout">
          <section className="op-card op-round" aria-labelledby="op-round-heading">
            <div className="op-round-head">
              <h2 id="op-round-heading">{round ? `Round ${session.rounds.length}` : 'No rounds yet'}</h2>
              {syncStatus !== 'off' && <span className={`op-sync op-sync-${syncStatus}`} role="status">{SYNC_LABEL[syncStatus]}</span>}
              <span className="op-progress" role="status">{round ? `${round.matches.filter(m => m.winner !== null).length} of ${round.matches.length} results in` : ''}</span>
            </div>
            {round && <div className="op-matches">{round.matches.map((m, i) =>
              <MatchCard key={i} session={session} match={m} index={i} editable onWinner={(idx, side) => apply(s => setWinner(s, idx, side))} onScore={(idx, side, v) => apply(s => setScore(s, idx, side, v))} />)}</div>}
            {round && round.resting.length > 0 && <p className="op-resting"><strong>{copy.waiting}:</strong> {round.resting.map(id => nameOf(session, id)).join(', ')}</p>}
            <div className="op-row op-round-actions">
              <button type="button" className="btn btn-primary" disabled={!!round && !roundComplete(round)} onClick={() => apply(s => generateRound(s))}>
                <Icon name="play" />{round ? copy.next : 'Generate round'}
              </button>
              {round && <button type="button" className="btn btn-outline" onClick={() => apply(undoRound)}>Undo round</button>}
            </div>
            {round && !roundComplete(round) && <p className="op-hint">Tap the winning team (or enter scores) on every court to unlock the next round.</p>}
            {fits < 1 && <p className="op-error">Not enough active players for a {session.format} match.</p>}
          </section>

          <aside className="op-side">
            <section className="op-card" aria-labelledby="op-standings-heading">
              <h2 id="op-standings-heading">Players & standings</h2>
              <table className="op-table">
                <thead><tr><th scope="col">Player</th><th scope="col">W</th><th scope="col">L</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>{table.map(({ player, wins, losses }, i) => (
                  <tr key={player.id} className={player.active ? '' : 'paused'}>
                    <td><span className="op-rank">{i + 1}</span>{player.name}{!player.active && <span className="op-tag">break</span>}{player.active && resting.has(player.id) && <span className="op-tag">{mode === 'king' ? 'waiting' : 'resting'}</span>}</td>
                    <td>{wins}</td><td>{losses}</td>
                    <td className="op-player-actions">
                      <button type="button" className="op-link" onClick={() => apply(s => togglePlayer(s, player.id))} aria-label={`${player.active ? 'Pause' : 'Resume'} ${player.name}`}>{player.active ? 'Pause' : 'Resume'}</button>
                      <button type="button" className="op-link op-danger" onClick={() => apply(s => removePlayer(s, player.id))} aria-label={`Remove ${player.name}`}>✕</button>
                    </td>
                  </tr>
                ))}</tbody>
              </table>
              <form className="op-row op-add" onSubmit={e => { e.preventDefault(); apply(s => addPlayers(s, parseNames(newNames))); setNewNames('') }}>
                <input aria-label="Add players" placeholder="Add players (comma separated)" value={newNames} onChange={e => setNewNames(e.target.value)} />
                <button className="btn" disabled={!newNames.trim()}>Add</button>
              </form>
              <label className="op-field op-courts">Courts<input type="number" min={1} max={MAX_COURTS} value={session.courts} onChange={e => apply(s => setCourts(s, Number(e.target.value)))} /></label>
              <p className="op-hint">Changes apply from the next round. Players who already played are paused instead of removed.</p>
            </section>

            <section className="op-card op-share">
              <ShareBar url={shareUrl} title={`${session.title}: open play matches`} label="Share this match" />
              <p className="op-hint">The link carries players, rounds and results. Anyone opening it gets their own copy.</p>
              <button type="button" className="btn btn-outline op-pdf" disabled={pdf === 'busy'} onClick={() => void savePdf()}>
                <Icon name="download" />{pdf === 'busy' ? 'Preparing PDF…' : 'Download match (PDF)'}
              </button>
              <p className="op-hint" role="status">{pdf === 'error' ? 'Could not create the PDF. Please try again.' : 'Court, standings and activity in one printable page.'}</p>
            </section>
          </aside>
        </div>

        <div className="op-lower">
          {session.rounds.length > 1 && <section className="op-card">
            <button type="button" className="op-collapse" aria-expanded={historyOpen} onClick={() => setHistoryOpen(o => !o)}>Previous rounds ({session.rounds.length - 1})</button>
            {historyOpen && <ol className="op-history" reversed>{session.rounds.slice(0, -1).map((r, ri) => <li key={ri}><h3>Round {ri + 1}</h3>
              <div className="op-matches">{r.matches.map((m, i) => <MatchCard key={i} session={session} match={m} index={i} editable={false} onWinner={() => {}} onScore={() => {}} />)}</div></li>).reverse()}</ol>}
          </section>}
          <section className="op-card" aria-labelledby="op-log-heading">
            <h2 id="op-log-heading">Activity</h2>
            <ol className="op-log">{session.log.slice(0, 30).map((entry, i) => <li key={i}><time dateTime={new Date(entry.at).toISOString()}>{time(entry.at)}</time>{entry.text}</li>)}</ol>
            <div className="op-row">
              {confirmReset
                ? <><span>Delete this match and start over?</span><button type="button" className="btn op-danger-btn" onClick={() => { onChange(null); setConfirmReset(false) }}>Delete match</button><button type="button" className="btn btn-outline" onClick={() => setConfirmReset(false)}>Cancel</button></>
                : <button type="button" className="btn btn-outline" onClick={() => setConfirmReset(true)}>New session</button>}
            </div>
          </section>
        </div>
      </>}
    </div>
  )
}

