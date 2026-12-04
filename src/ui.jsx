import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

export function Page({ title, back = true, children }) {
  const nav = useNavigate()
  return (
    <main className="screen">
      <header>
        {back && <button className="back" onClick={() => nav(-1)} aria-label="Kembali">‹</button>}
        <strong>{title || 'ARISAN.'}</strong>
      </header>
      {children}
    </main>
  )
}

export const Card = ({ dark, children }) => <section className={dark ? 'card dark' : 'card'}>{children}</section>

export const Row = ({ label, value }) => <p className="row"><span>{label}</span><b>{value}</b></p>

export function Field({ label, ...props }) {
  return <label className="field"><span>{label}</span><input required {...props} /></label>
}

// tombol yang menampilkan error dan mencegah klik ganda
export function Action({ onClick, children, outline, disabled }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run() {
    setBusy(true); setError('')
    try { await onClick() } catch (e) { setError(e.message) }
    setBusy(false)
  }
  return (
    <>
      <button className={outline ? 'btn outline' : 'btn'} onClick={run} disabled={busy || disabled}>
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

export const Loading = ({ error }) => <Page>{error ? <p className="error">{error}</p> : <p>Memuat…</p>}</Page>
