import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

export function Page({ title, subtitle, back = true, alertDot = false, children }) {
  const nav = useNavigate()
  const { pathname } = useLocation()
  const publicPage = pathname === '/' || pathname === '/login' || pathname === '/register'
  const role = pathname.startsWith('/pengurus')
    ? 'pengurus'
    : pathname.startsWith('/anggota')
      ? 'anggota'
      : sessionStorage.getItem('arisan-role') || 'anggota'
  const groupPath = role === 'pengurus' ? '/pengurus' : '/anggota'
  const groupActive = pathname.startsWith('/pengurus')
    || pathname.startsWith('/anggota')
    || pathname.startsWith('/riwayat')

  return (
    <main className={`screen${publicPage ? ' public' : ''}`}>
      <header>
        <div className="header-left">
          {back && <button className="back" type="button" onClick={() => nav(-1)} aria-label="Kembali">‹</button>}
          <div className="header-titles">
            <strong>{title || 'ARISAN.'}</strong>
            {subtitle && <span className="header-sub">{subtitle}</span>}
          </div>
        </div>
        {!publicPage && (
          <div className="header-actions">
            <span className="bell-btn" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              {alertDot && <span className="bell-dot" />}
            </span>
            <Link className="profile-link" to="/profil">Profil</Link>
          </div>
        )}
      </header>
      {children}
      {!publicPage && (
        <nav className="bottom-nav" aria-label="Navigasi utama">
          <Link className={`bottom-nav-link${pathname === '/role' ? ' active' : ''}`} to="/role">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" />
            </svg>
            Beranda
          </Link>
          <Link className={`bottom-nav-link${groupActive ? ' active' : ''}`} to={groupPath}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M3 9h18M8 4v5m8-5v5" />
            </svg>
            Kelompok
          </Link>
        </nav>
      )}
    </main>
  )
}

export const Card = ({ dark, soft, children }) => (
  <section className={`card${dark ? ' dark' : ''}${soft ? ' soft' : ''}`}>{children}</section>
)

export const Row = ({ label, value }) => (
  <p className="row"><span>{label}</span><b>{value}</b></p>
)

export function Field({ label, required = true, ...props }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input required={required} {...props} />
    </label>
  )
}

export function Action({ onClick, children, outline, danger, dangerOutline, disabled }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run() {
    setBusy(true); setError('')
    try { await onClick() } catch (e) { setError(e.message) }
    setBusy(false)
  }
  const variant = danger ? ' danger' : dangerOutline ? ' danger-outline' : outline ? ' outline' : ''
  return (
    <>
      <button type="button" className={`btn${variant}`} onClick={run} disabled={busy || disabled}>
        {busy ? 'Memproses…' : children}
      </button>
      {error && <p className="error">{error}</p>}
    </>
  )
}

export function Form({ onSubmit, submit, children }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try { await onSubmit(Object.fromEntries(new FormData(e.target))) } catch (err) { setError(err.message) }
    setBusy(false)
  }
  return (
    <form onSubmit={run}>
      {children}
      {error && <p className="error">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? 'Memproses…' : submit}</button>
    </form>
  )
}

export function Modal({ open, onClose, children }) {
  if (!open) return null
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  )
}

export const Loading = ({ error }) => <Page>{error ? <p className="error">{error}</p> : <p>Memuat…</p>}</Page>