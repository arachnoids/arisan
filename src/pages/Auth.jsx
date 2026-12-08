import { Link, useNavigate } from 'react-router-dom'
import { must, supabase } from '../lib.js'
import { Action, Card, Field, Form, Page } from '../ui.jsx'

export function Welcome() {
  return (
    <Page back={false}>
      <Card>
        <h1>Mobile Web Arisan</h1>
        <p>Platform digital untuk mengelola kelompok arisan, mengatur pembayaran, memantau jadwal pertemuan, dan melihat hasil arisan dengan lebih mudah.</p>
        <p>Sudah memiliki akun?</p>
        <Link className="btn" to="/login">Ya, masuk</Link>
        <Link className="btn outline" to="/register">Tidak, registrasi akun</Link>
      </Card>
    </Page>
  )
}

export function Login() {
  return (
    <Page title="Masuk ke ARISAN.">
      <h1>Selamat datang kembali</h1>
      <Card soft>
        <h2>Arisan jadi lebih mudah dikelola.</h2>
        <p>Platform digital untuk mengelola kelompok arisan, mengatur pembayaran, memantau jadwal pertemuan, dan melihat hasil arisan dengan lebih mudah.</p>
      </Card>
      <Form submit="Masuk" onSubmit={async ({ email, password }) => {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw new Error('Email atau kata sandi salah. Coba masuk kembali.')
      }}>
        <Field label="Alamat email" name="email" type="email" />
        <Field label="Kata sandi" name="password" type="password" />
      </Form>
    </Page>
  )
}

export function Register() {
  return (
    <Page title="Registrasi Akun">
      <h1>Buat akun</h1>
      <Form submit="Daftar" onSubmit={async ({ email, password, confirm, full_name }) => {
        if (password !== confirm) throw new Error('Konfirmasi kata sandi tidak sama')
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name } } })
        if (error) throw new Error(error.message)
        if (!data.session) throw new Error('Cek email Anda untuk konfirmasi, lalu login.')
      }}>
        <Field label="Nama lengkap" name="full_name" />
        <Field label="Alamat email" name="email" type="email" />
        <Field label="Kata sandi (min. 6 karakter)" name="password" type="password" minLength={6} />
        <Field label="Ulangi kata sandi" name="confirm" type="password" />
      </Form>
      <p>Sudah punya akun? <Link to="/login">Login</Link></p>
    </Page>
  )
}

export function Profile({ user, profile, onSaved }) {
  const nav = useNavigate()
  const p = profile || { full_name: user.user_metadata.full_name }
  return (
    <Page title="Data Diri" back={!!profile}>
      <h1>Lengkapi data diri</h1>
      <Form submit="Simpan data diri" onSubmit={async (v) => {
        await must(supabase.from('profiles').upsert({ id: user.id, ...v }))
        await onSaved()
        if (profile) nav('/role')
      }}>
        <Field label="Nama lengkap" name="full_name" defaultValue={p.full_name} />
        <Field label="Nomor telepon" name="phone" type="tel" defaultValue={p.phone} />
        <Field label="Alamat rumah" name="address" defaultValue={p.address} />
        <Field label="Nama bank" name="bank_name" defaultValue={p.bank_name} />
        <Field label="Nomor rekening" name="bank_account" inputMode="numeric" defaultValue={p.bank_account} />
      </Form>
      {profile && (
        <Action outline onClick={async () => {
          sessionStorage.clear()
          const { error } = await supabase.auth.signOut()
          if (error) throw new Error(error.message)
          nav('/login', { replace: true })
        }}>
          Keluar dari akun
        </Action>
      )}
    </Page>
  )
}

export function Role({ name }) {
  return (
    <Page title="Pilih Role" back={false}>
      <h1>Halo, {name}.</h1>
      <Card>
        <h2>Pengurus</h2>
        <p>Kelola kelompok, periksa pembayaran, dan jalankan pengundian.</p>
        <Link className="btn" to="/pengurus" onClick={() => sessionStorage.setItem('arisan-role', 'pengurus')}>Pengurus</Link>
      </Card>
      <Card>
        <h2>Anggota</h2>
        <p>Bergabung ke kelompok, bayar iuran, dan lihat hasil arisan.</p>
        <Link className="btn outline" to="/anggota" onClick={() => sessionStorage.setItem('arisan-role', 'anggota')}>Anggota</Link>
      </Card>
      <Link to="/profil">Ubah data diri</Link>
    </Page>
  )
}
