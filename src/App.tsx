import { Link, Route, Routes } from 'react-router'
import CourtDetail from './pages/CourtDetail.tsx'
import CourtList from './pages/CourtList.tsx'
import Home from './pages/Home.tsx'
import NotFound from './pages/NotFound.tsx'

export default function App() {
  return (
    <>
      <header className="topbar">
        <div className="wrap topbar-inner">
          <Link to="/" className="brand">
            <img src="/logo.png" alt="" width={32} height={32} className="brand-logo" />
            events-ph
          </Link>
          <nav>
            <Link to="/courts">Courts</Link>
          </nav>
        </div>
      </header>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/courts" element={<CourtList />} />
        <Route path="/courts/:slug" element={<CourtDetail />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      <footer className="footer wrap muted small">© events-ph · Court data from Google Maps</footer>
    </>
  )
}
