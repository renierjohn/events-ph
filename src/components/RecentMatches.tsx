import { useEffect, useRef } from 'react'
import { currentRound, nameOf, standings, type Session } from '../data/opMatch.ts'
import { groupByDate, type RecentMatch } from '../data/matchCloud.ts'
import { Link } from 'react-router'
import { Icon } from './Icon.tsx'
import { MatchCard } from './OpMatchBanner.tsx'

const MODE_NAME = { op: 'Open Play', king: 'King of the Court' } as const
const time = (at: number) => new Date(at).toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' })

function Standings({ session, id }: { session: Session; id: string }) {
  const table = standings(session)
  return (
    <section className="op-recent-panel" aria-labelledby={`${id}-standings`}>
      <h5 id={`${id}-standings`}>Players & standings</h5>
      <table className="op-table">
        <thead><tr><th scope="col">Player</th><th scope="col">W</th><th scope="col">L</th></tr></thead>
        <tbody>{table.map(({ player, wins, losses }, i) => (
          <tr key={player.id} className={player.active ? '' : 'paused'}>
            <td><span className="op-rank">{i + 1}</span>{player.name}{!player.active && <span className="op-tag">break</span>}</td>
            <td>{wins}</td><td>{losses}</td>
          </tr>
        ))}</tbody>
      </table>
    </section>
  )
}

function Activity({ session, id }: { session: Session; id: string }) {
  return (
    <section className="op-recent-panel" aria-labelledby={`${id}-activity`}>
      <h5 id={`${id}-activity`}>Activity</h5>
      <ol className="op-log">{session.log.map((entry, i) => <li key={i}><time dateTime={new Date(entry.at).toISOString()}>{time(entry.at)}</time>{entry.text}</li>)}</ol>
    </section>
  )
}

/** Read-only list of a court's recent matches, grouped by day; any visitor can open a copy. */
export function RecentMatches({ matches, courtName, onClose, embedded = true, closeLabel = 'Back to court' }: {
  /** `null` while loading. */
  matches: RecentMatch[] | null
  /** Court page: the court's name. Omit for the all-courts list (homepage), which shows each match's court. */
  courtName?: string
  onClose: () => void
  embedded?: boolean
  closeLabel?: string
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  return (
    <div className={`op-banner${embedded ? ' op-embedded' : ' wrap'}`}>
      <div className="op-heading">
        <div>
          <p className="eyebrow">OPEN PLAY</p>
          {embedded
            ? <h2 className="op-title" ref={heading} tabIndex={-1}>Recent matches</h2>
            : <h1 ref={heading} tabIndex={-1}>Recent matches</h1>}
          <p className="muted">{courtName ? `Matches organised at ${courtName}.` : 'Matches organised across the Philippines.'} Only each match’s organiser can update it; results update live.</p>
        </div>
        <div className="op-heading-actions"><button type="button" className="btn btn-outline" onClick={onClose}>{closeLabel}</button></div>
      </div>
      <section className="op-card op-round" aria-labelledby="op-recent-heading">
        <h2 id="op-recent-heading" className="sr-only">Recent matches by date</h2>
        {matches === null && <p className="muted" role="status">Loading matches…</p>}
        {matches?.length === 0 && <p className="muted">No matches yet. Create one and it will show up here.</p>}
        {groupByDate(matches ?? []).map(group => (
          <section key={group.label} className="op-recent-day" aria-label={group.label}>
            <h3 className="op-recent-date">{group.label}</h3>
            {group.matches.map(m => {
              const round = currentRound(m.session)
              return (
                <article key={m.id} className="op-recent" aria-label={m.title}>
                  <header className="op-round-head">
                    <div>
                      <h4>{m.title}</h4>
                      {!courtName && m.court && <p className="op-venue op-recent-court"><Icon name="pin" />{m.slug ? <Link to={`/courts/${m.slug}`}>{m.court}</Link> : m.court}</p>}
                      <p className="op-hint">{time(m.createdAt)} · {MODE_NAME[m.mode]} · {m.format === 'doubles' ? 'Doubles' : 'Singles'} · {m.players} players · {m.rounds} round{m.rounds === 1 ? '' : 's'}</p>
                    </div>
                  </header>
                  {round && <>
                    <p className="op-progress">Round {m.session.rounds.length} · {round.matches.filter(x => x.winner !== null).length} of {round.matches.length} results in</p>
                    <div className="op-matches">{round.matches.map((x, i) => <MatchCard key={i} session={m.session} match={x} index={i} editable={false} onWinner={() => {}} onScore={() => {}} />)}</div>
                    {round.resting.length > 0 && <p className="op-resting"><strong>{m.mode === 'king' ? 'Up next' : 'Resting'}:</strong> {round.resting.map(id => nameOf(m.session, id)).join(', ')}</p>}
                  </>}
                  <div className="op-recent-details">
                    <Standings session={m.session} id={`recent-${m.id}`} />
                    <Activity session={m.session} id={`recent-${m.id}`} />
                  </div>
                </article>
              )
            })}
          </section>
        ))}
      </section>
    </div>
  )
}
