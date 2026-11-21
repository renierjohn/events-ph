import { Suspense, lazy } from 'react'
import { Link, NavLink, Route, Routes } from 'react-router'
import CourtDetail from './pages/CourtDetail.tsx'
import CourtList from './pages/CourtList.tsx'
import Home from './pages/Home.tsx'
import NotFound from './pages/NotFound.tsx'

// Dev-only debug pages: `import.meta.env.DEV` is false in production builds, so this import is dropped.
const DebugApp = import.meta.env.DEV ? lazy(() => import('./debug/DebugApp.tsx')) : null

export default function App() {
  return (
    <>
      <header className="topbar">
        <div className="wrap topbar-inner">
          <Link to="/" className="brand">
            <img src="/logo.png" alt="" width={32} height={32} className="brand-logo" />
            Events PH
          </Link>
          <nav className="nav">
            <NavLink to="/" end>
              Home
            </NavLink>
            <NavLink to="/courts">Courts</NavLink>
          </nav>
        </div>
      </header>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/courts" element={<CourtList />} />
        <Route path="/courts/:slug" element={<CourtDetail />} />
        {DebugApp && (
          <Route
            path="/debug/*"
            element={
              <Suspense fallback={<main className="wrap muted">Loading…</main>}>
                <DebugApp />
              </Suspense>
            }
          />
        )}
        <Route path="*" element={<NotFound />} />
      </Routes>
      <footer className="footer">
        <div className="wrap small">© Events PH · Court data from Google Maps</div>
      </footer>
    </>
  )
}
