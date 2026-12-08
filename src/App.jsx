import { useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { supabase } from './lib.js'
import { Loading } from './ui.jsx'
import { Welcome, Login, Register, Profile, Role } from './pages/Auth.jsx'
import { Dashboard, GroupForm, Manage, Invite, Meeting, AttendanceList, Reminder, Payments, Draw, Report } from './pages/Pengurus.jsx'
import { MemberHome, Join, MemberGroup, Pay, MyPayments, Attend, Result } from './pages/Anggota.jsx'
import History from './pages/History.jsx'

export default function App() {
  const [session, setSession] = useState(undefined)
  const [profile, setProfile] = useState(undefined)
  const { pathname } = useLocation()
  const uid = session?.user.id

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  async function loadProfile() {
    const { data } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle()
    setProfile(data)
  }
  useEffect(() => { setProfile(undefined); if (uid) loadProfile() }, [uid])

  // simpan link undangan supaya tetap dibuka setelah login/registrasi
  if (pathname.startsWith('/join/')) sessionStorage.setItem('invite', pathname)

  if (session === undefined) return <Loading />
  if (!session) {
    return (
      <Routes>
        <Route path="/" element={<Welcome />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    )
  }
  if (profile === undefined) return <Loading />
  if (!profile) return <Profile user={session.user} onSaved={loadProfile} />

  const invite = sessionStorage.getItem('invite')
  const home = invite || '/role'

  return (
    <Routes>
      <Route path="/role" element={<Role name={profile.full_name} />} />
      <Route path="/profil" element={<Profile user={session.user} profile={profile} onSaved={loadProfile} />} />
      <Route path="/pengurus" element={<Dashboard uid={uid} name={profile.full_name} />} />
      <Route path="/pengurus/baru" element={<GroupForm />} />
      <Route path="/pengurus/:id" element={<Manage />} />
      <Route path="/pengurus/:id/edit" element={<GroupForm />} />
      <Route path="/pengurus/:id/undang" element={<Invite uid={uid} />} />
      <Route path="/pengurus/:id/jadwal" element={<Meeting />} />
      <Route path="/pengurus/:id/kehadiran" element={<AttendanceList />} />
      <Route path="/pengurus/:id/reminder" element={<Reminder />} />
      <Route path="/pengurus/:id/pembayaran" element={<Payments />} />
      <Route path="/pengurus/:id/undian" element={<Draw />} />
      <Route path="/pengurus/:id/laporan" element={<Report />} />
      <Route path="/anggota" element={<MemberHome uid={uid} name={profile.full_name} />} />
      <Route path="/join/:code" element={<Join />} />
      <Route path="/anggota/:id" element={<MemberGroup uid={uid} />} />
      <Route path="/anggota/:id/bayar" element={<Pay uid={uid} />} />
      <Route path="/anggota/:id/riwayat-bayar" element={<MyPayments uid={uid} />} />
      <Route path="/anggota/:id/pertemuan" element={<Attend uid={uid} />} />
      <Route path="/anggota/:id/hasil" element={<Result />} />
      <Route path="/riwayat/:id" element={<History />} />
      <Route path="*" element={<Navigate to={home} replace />} />
    </Routes>
  )
}
