import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { decodeSession, encodeSession, loadStored, modeOf, saveStored, type Mode, type Session, type Stored } from './opMatch.ts'

/**
 * OP Match state for one page, saved under `storageKey`.
 * A ?op=… share link opens its match here, asking first if a different match is already saved for this page.
 */
export function useOpMatch(storageKey: string) {
  const [params, setParams] = useSearchParams()
  const [state, setState] = useState(() => init(storageKey, params.get('op')))
  // Another court page reuses this component instance: reload that page's own match.
  if (state.key !== storageKey) setState(init(storageKey, params.get('op')))
  useEffect(() => { saveStored(state.op, state.key) }, [state.op, state.key])
  // Drop ?op=… from the address once read, so reloads use the saved copy.
  useEffect(() => {
    if (!params.has('op')) return
    const next = new URLSearchParams(params); next.delete('op')
    setParams(next, { replace: true })
  }, [params, setParams])

  const set = (op: Stored, shared: Session | null = state.shared) => setState(s => ({ ...s, op, shared }))
  return {
    session: state.op.session,
    open: state.op.open,
    shared: state.shared,
    /** Match type picked from "Create Match" (or the saved session's). */
    mode: (state.op.mode ?? (state.op.session ? modeOf(state.op.session) : 'op')) as Mode,
    openMatch: (mode: Mode) => set({ ...state.op, open: true, mode }),
    change: (session: Session | null) => set({ session, open: true, mode: session ? modeOf(session) : state.op.mode }),
    close: () => set({ ...state.op, open: false }, null),
    acceptShared: () => state.shared && set({ session: state.shared, open: true, mode: modeOf(state.shared) }, null),
    declineShared: () => set(state.op, null),
  }
}

function init(key: string, code: string | null) {
  const stored = loadStored(key)
  const incoming = code ? decodeSession(code) : null
  if (!incoming) return { key, op: stored, shared: null as Session | null }
  if (stored.session && encodeSession(stored.session) !== code) return { key, op: { ...stored, open: true, mode: modeOf(stored.session) }, shared: incoming as Session | null }
  const session = stored.session ?? incoming
  return { key, op: { session, open: true, mode: modeOf(session) }, shared: null as Session | null }
}
