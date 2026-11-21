import { useState } from 'react'
import { shareLinks } from '../data/share.ts'
import { Icon, type IconName } from './Icon.tsx'

export function ShareBar({ url, title }: { url: string; title: string }) {
  const [copied, setCopied] = useState(false)
  const l = shareLinks(url, title)
  const items: Array<[IconName, string, string]> = [
    ['facebook', 'Facebook', l.facebook],
    ['messenger', 'Messenger', l.messenger],
    ['x', 'X', l.x],
    ['whatsapp', 'WhatsApp', l.whatsapp],
  ]
  return (
    <div className="share">
      <span className="share-label">Share:</span>
      {items.map(([icon, label, href]) => (
        <a key={label} className="share-btn" href={href} target="_blank" rel="noopener">
          <Icon name={icon} />
          <span>{label}</span>
        </a>
      ))}
      <button
        type="button"
        className="share-btn"
        onClick={() => {
          void navigator.clipboard?.writeText(url).then(() => {
            setCopied(true)
            setTimeout(() => setCopied(false), 1800)
          })
        }}
      >
        <Icon name="link" />
        <span>{copied ? 'Copied!' : 'Copy link'}</span>
      </button>
    </div>
  )
}
