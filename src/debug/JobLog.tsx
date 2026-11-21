import { useEffect, useRef } from 'react'

export function JobLog({ lines, status }: { lines: string[]; status: string | null }) {
  const ref = useRef<HTMLPreElement>(null)
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight })
  }, [lines])
  if (!status) return null
  return (
    <div className="dbg-log">
      <div className="dbg-log-head">
        <span>Log</span>
        <span className={`dbg-status dbg-status-${status}`}>{status}</span>
      </div>
      <pre ref={ref}>{lines.join('\n') || '…'}</pre>
    </div>
  )
}
