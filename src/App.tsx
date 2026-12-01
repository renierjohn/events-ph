import { Suspense, lazy, useEffect, useRef } from 'react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router'
import Home from './pages/Home.tsx'
import NotFound from './pages/NotFound.tsx'

// Route-level code splitting: the landing page ships alone; other pages load on navigation.
const CourtDetail = lazy(() => import('./pages/CourtDetail.tsx'))
const CourtList = lazy(() => import('./pages/CourtList.tsx'))
const CityCourts = lazy(() => import('./pages/CityCourts.tsx'))
const FireLabDetail = lazy(() => import('./pages/FireLabDetail.tsx'))
const FireLabList = lazy(() => import('./pages/FireLabList.tsx'))
const LegalPage = lazy(() => import('./pages/LegalPage.tsx'))
const PaddleList = lazy(() => import('./pages/PaddleList.tsx'))
const SearchResults = lazy(() => import('./pages/SearchResults.tsx'))
import { HeaderSearch } from './components/HeaderSearch.tsx'

// Dev-only debug pages: `import.meta.env.DEV` is false in production builds, so this import is dropped.
const DebugApp = import.meta.env.DEV ? lazy(() => import('./debug/DebugApp.tsx')) : null
const copyrightYear = new Date().getFullYear()

export default function App() {
  const { pathname } = useLocation()
  const previousPath = useRef(pathname)
  const content = useRef<HTMLDivElement>(null)
  const topbar = useRef<HTMLElement>(null)
  // Expose the header height so sticky panels (paddle filters) sit right below it, whatever it wraps to.
  useEffect(() => {
    const el = topbar.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => document.documentElement.style.setProperty('--topbar-h', `${el.offsetHeight}px`))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const headerSearch = /^\/(courts|paddles|search)(\/|$)/.test(pathname)
  useEffect(() => {
    if (previousPath.current === pathname) return
    previousPath.current = pathname
    content.current?.focus()
    document.documentElement.scrollTop = 0
    document.body.scrollTop = 0
  }, [pathname])
  return (
    <>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="topbar" ref={topbar}>
        <div className={`wrap topbar-inner${headerSearch ? ' with-search' : ''}`}>
          <Link to="/" className="brand">
            <img src="/logo.png" alt="" width={32} height={32} className="brand-logo" />
            <span>Events PH<span className="brand-caption">FIND YOUR NEXT GAME</span></span>
          </Link>
          {headerSearch && <HeaderSearch key={pathname.startsWith('/paddles') ? 'paddles' : pathname.startsWith('/search') ? 'search' : 'courts'} />}
          <nav className="nav" aria-label="Main navigation">
            <NavLink to="/" end className={({ isActive }) => `nav-home${isActive ? ' active' : ''}`}>
              Home
            </NavLink>
            <NavLink to="/firelab">FireLab</NavLink>
            <NavLink to="/courts">Courts</NavLink>
            <NavLink to="/paddles">Paddles</NavLink>
          </nav>
        </div>
      </header>
      <div id="main-content" tabIndex={-1} ref={content}>
      <Suspense fallback={<main className="wrap center muted"><p role="status">Loading…</p></main>}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/firelab" element={<FireLabList />} />
        <Route path="/firelab/:slug" element={<FireLabDetail />} />
        <Route path="/courts" element={<CourtList />} />
        <Route path="/courts/:slug" element={<CourtDetail />} />
        <Route path="/courts/city/:slug" element={<CityCourts />} />
        <Route path="/paddles" element={<PaddleList />} />
        <Route path="/search" element={<SearchResults />} />
        <Route path="/privacy" element={<LegalPage page="privacy" />} />
        <Route path="/terms" element={<LegalPage page="terms" />} />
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
      </Suspense>
      </div>
      <footer className="footer">
        <div className="wrap footer-inner">
          <div><Link className="footer-brand" to="/">Events PH</Link><p>Less searching. More playing.</p><span className="small">Court data from Google Maps. Confirm hours with the venue.</span></div>
          <nav aria-label="Footer navigation"><Link to="/">Home</Link><Link to="/firelab">FireLab guides</Link><Link to="/courts">Explore courts</Link><Link to="/paddles">Compare paddles</Link><Link to="/privacy">Privacy Policy</Link><Link to="/terms">Terms and Conditions</Link><a href="#main-content">Back to top ↑</a></nav>
        </div>
        <div className="wrap footer-bottom small">© {copyrightYear} Events PH · Made for the Philippine pickleball community</div>
      </footer>
    </>
  )
}
