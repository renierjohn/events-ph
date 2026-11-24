import { useState } from 'react'
import { paddleBrandImageDir, type Paddle } from '../types/paddle.ts'
import { paddleSourceUrl } from '../data/paddles.ts'
import { api } from './api.ts'

type Props = { paddles: Paddle[]; disabled: boolean; onBusyChange: (busy: boolean) => void; onSaved: (paddles: Paddle[], message: string) => void; onError: (message: string) => void }
type Brand = { name: string; total: number; usingBrand: number; custom: number; image: Paddle['image'] }

const usesBrandImage = (paddle: Paddle) => !!paddle.image?.src.startsWith(`/paddles/${paddleBrandImageDir(paddle.brand)}/`)

function summarizeBrands(paddles: Paddle[]): Brand[] {
  const brands = new Map<string, Brand>()
  for (const paddle of paddles) {
    const key = paddle.brand.trim().toLowerCase()
    const brand = brands.get(key) ?? { name: paddle.brand, total: 0, usingBrand: 0, custom: 0, image: undefined }
    brand.total++
    if (usesBrandImage(paddle)) { brand.usingBrand++; brand.image ??= paddle.image }
    else if (paddle.image) brand.custom++
    brands.set(key, brand)
  }
  return [...brands.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export default function PaddleBrandImages({ paddles, disabled, onBusyChange, onSaved, onError }: Props) {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [replaceCustom, setReplaceCustom] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const locked = disabled || busy !== null
  const run = async (brand: string, action: () => Promise<Paddle[]>, message: string) => {
    if (locked) return
    setBusy(brand)
    onBusyChange(true)
    try { onSaved(await action(), message); setUrls(current => ({ ...current, [brand]: '' })) }
    catch (e) { onError((e as Error).message) }
    finally { setBusy(null); onBusyChange(false) }
  }
  const brands = summarizeBrands(paddles)
  return (
    <details className="dbg-panel dbg-paddle-brands">
      <summary><h2>Brand images</h2> <span className="muted small">{brands.filter(b => b.image).length}/{brands.length} brands have an image</span></summary>
      <p className="muted small">Each brand shares one image (from <code>brand_images</code>) across its paddles. Paddles with their own image keep it unless you replace them.</p>
      <label className="dbg-paddle-replace"><input type="checkbox" checked={replaceCustom} disabled={locked} onChange={(e) => setReplaceCustom(e.target.checked)} /> Also replace paddles that have their own image</label>
      <div className="dbg-table-wrap">
        <table className="dbg-table">
          <thead><tr><th>Brand</th><th>Image</th><th>Paddles</th><th>Set brand image</th></tr></thead>
          <tbody>{brands.map(brand => {
            const source = brand.image && paddleSourceUrl(brand.image.pageUrl || brand.image.sourceUrl)
            const url = urls[brand.name] ?? ''
            return <tr key={brand.name}>
              <td>{brand.name}</td>
              <td>{brand.image ? <><img className="dbg-paddle-thumb" src={brand.image.src} alt={`${brand.name} brand image`} />{source && <a className="small" href={source} target="_blank" rel="noopener noreferrer">Source ↗</a>}</> : <span className="muted">No brand image</span>}</td>
              <td>{brand.total}<div className="muted small">{brand.usingBrand} brand · {brand.custom} own · {brand.total - brand.usingBrand - brand.custom} none</div></td>
              <td>
                <form className="dbg-row" onSubmit={(e) => { e.preventDefault(); if (!paddleSourceUrl(url.trim())) { onError('Enter a direct HTTP or HTTPS image URL.'); return } void run(brand.name, () => api.importBrandImage(brand.name, url.trim(), undefined, replaceCustom), `${brand.name} brand image saved locally. Upload to R2 to publish.`) }}>
                  <input type="url" aria-label={`Image URL for ${brand.name}`} placeholder="https://…/paddle.png" disabled={locked} value={url} onChange={(e) => setUrls(current => ({ ...current, [brand.name]: e.target.value }))} />
                  <button className="btn" disabled={locked || !url.trim()}>{busy === brand.name ? 'Saving…' : 'Import URL'}</button>
                </form>
                <div className="dbg-row">
                  <label className="dbg-link">Upload file<input hidden type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={locked} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void run(brand.name, () => api.uploadBrandImage(brand.name, file, replaceCustom), `${brand.name} brand image saved locally. Upload to R2 to publish.`) }} /></label>
                  {brand.image && brand.usingBrand < brand.total - (replaceCustom ? 0 : brand.custom) && <button className="dbg-link" disabled={locked} onClick={() => void run(brand.name, () => api.applyBrandImage(brand.name, replaceCustom), `${brand.name} brand image applied. Upload to R2 to publish.`)}>Apply to all</button>}
                  {brand.image && <button className="dbg-link dbg-danger" disabled={locked} onClick={() => void run(brand.name, () => api.removeBrandImage(brand.name), `${brand.name} brand image removed locally. Upload to R2 to publish.`)}>Remove</button>}
                </div>
              </td>
            </tr>
          })}</tbody>
        </table>
      </div>
    </details>
  )
}
