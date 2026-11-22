import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { decodeSession, encodeSession, loadStored, saveStored, type Session, type Stored } from './opMatch.ts'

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
    openMatch: () => set({ ...state.op, open: true }),
    change: (session: Session | null) => set({ session, open: true }),
    close: () => set({ ...state.op, open: false }, null),
    acceptShared: () => state.shared && set({ session: state.shared, open: true }, null),
    declineShared: () => set(state.op, null),
  }
}

function init(key: string, code: string | null) {
  const stored = loadStored(key)
  const incoming = code ? decodeSession(code) : null
  if (!incoming) return { key, op: stored, shared: null as Session | null }
  if (stored.session && encodeSession(stored.session) !== code) return { key, op: { ...stored, open: true }, shared: incoming as Session | null }
  return { key, op: { session: stored.session ?? incoming, open: true }, shared: null as Session | null }
}
