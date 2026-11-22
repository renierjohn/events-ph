import { NavLink, Navigate, Route, Routes } from 'react-router'
import CourtsPage from './CourtsPage.tsx'
import GmapPage from './GmapPage.tsx'
import ImagesPage from './ImagesPage.tsx'
import SeoPage from './SeoPage.tsx'
import PaddlePage from './PaddlePage.tsx'
import MisspellPage from './MisspellPage.tsx'
import './debug.css'

export default function DebugApp() {
  return (
    <main className="wrap dbg">
      <div className="dbg-banner">Dev only. Changes write to public/courts, public/paddle.json or public/misspell.json. Upload to R2 to publish.</div>
      <nav className="dbg-tabs">
        <NavLink to="/debug/gmap">Scrape</NavLink>
        <NavLink to="/debug/images">Images</NavLink>
        <NavLink to="/debug/courts">Courts</NavLink>
        <NavLink to="/debug/seo">SEO</NavLink>
        <NavLink to="/debug/paddle">Paddles</NavLink>
        <NavLink to="/debug/misspell">Misspellings</NavLink>
      </nav>
      <Routes>
        <Route index element={<Navigate to="/debug/gmap" replace />} />
        <Route path="gmap" element={<GmapPage />} />
        <Route path="images" element={<ImagesPage />} />
        <Route path="courts" element={<CourtsPage />} />
        <Route path="seo" element={<SeoPage />} />
        <Route path="paddle" element={<PaddlePage />} />
        <Route path="misspell" element={<MisspellPage />} />
      </Routes>
    </main>
  )
}
