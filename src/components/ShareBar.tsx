import { useState } from 'react'
import { shareLinks } from '../data/share.ts'
import { Icon, type IconName } from './Icon.tsx'

export function ShareBar({ url, title, label = 'Share this court', className = '' }: { url: string; title: string; label?: string; className?: string }) {
  const [message, setMessage] = useState('')
  const l = shareLinks(url, title)
  const items: Array<[IconName, string, string]> = [
    ['facebook', 'Facebook', l.facebook],
    ['messenger', 'Messenger', l.messenger],
    ['x', 'X', l.x],
    ['whatsapp', 'WhatsApp', l.whatsapp],
  ]
  const copy = async () => {
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(url)
      setMessage('Link copied!')
    } catch {
      setMessage('Could not copy. Copy the page address from your browser.')
    }
  }
  return (
    <div className={`share ${className}`.trim()} role="group" aria-label={label}>
      <span className="share-label">{label}</span>
      {items.map(([icon, label, href]) => <a key={label} className="share-btn" href={href} target="_blank" rel="noopener" aria-label={`Share on ${label} (opens another app or tab)`}><Icon name={icon} /><span>{label}</span></a>)}
      <button type="button" className="share-btn" onClick={() => void copy()}><Icon name="link" /><span>{message === 'Link copied!' ? 'Copied!' : 'Copy link'}</span></button>
      <span className="share-status small" role="status" aria-live="polite">{message}</span>
    </div>
  )
}
