import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { loadGroup, must, rpc, rupiah, supabase, tanggal, useLoad } from '../lib.js'
import { Action, Card, Field, Form, Loading, Page, Row } from '../ui.jsx'

const useGroup = () => {
  const { id } = useParams()
  return { id, ...useLoad(() => loadGroup(id), [id]) }
}

export function MemberHome({ uid, name }) {
  const nav = useNavigate()
  const { data, error } = useLoad(() => must(supabase.from('members').select('groups(*)').eq('user_id', uid)), [uid])
  if (!data) return <Loading error={error} />
  return (
    <Page title="Dashboard Anggota">
      <h1>Halo, {name}.</h1>
      <h2>Kelompok arisan</h2>
      {data.map(({ groups: g }) => (
        <Link key={g.id} to={`/anggota/${g.id}`} className="card dark">
          <h2>{g.name}</h2><p>Iuran {rupiah(g.amount)} · {g.period}</p>
        </Link>
      ))}
      <Form submit="Gunakan kode undangan" onSubmit={async ({ code }) => nav(`/join/${code.trim().split('/').pop()}`)}>
        <Field label="Kode atau link undangan" name="code" />
      </Form>
    </Page>
  )
}

export function Join() {
  const { code } = useParams()
  const nav = useNavigate()
  const { data, error } = useLoad(() => rpc('group_preview', { p_code: code }), [code])
  if (!data) return <Loading error={error} />
  const g = data[0]
  const done = (to) => { sessionStorage.removeItem('invite'); nav(to, { replace: true }) }
  return (
    <Page title="Undangan Kelompok" back={false}>
      <h1>{g ? 'Anda diundang.' : 'Undangan tidak valid.'}</h1>
      {g && (
        <>
          <Card>
            <h2>{g.name}</h2>
            <p>Undangan dari {g.owner_name}</p>
            <p>{rupiah(g.amount)} · {g.period}</p>
          </Card>
          <Action onClick={async () => done(`/anggota/${await rpc('join_group', { p_code: code })}`)}>Bergabung ke kelompok</Action>
        </>
      )}
      <button className="btn outline" onClick={() => done('/anggota')}>Kembali ke dashboard</button>
    </Page>
  )
}

export function MemberGroup({ uid }) {
  const { id, data, error } = useGroup()
  if (!data) return <Loading error={error} />
  const { group, round, payments } = data
  const mine = payments.find((p) => p.user_id === uid)
  const daysLeft = Math.ceil((new Date(round.due_date + 'T23:59:59') - new Date()) / 86400000)
  const autoAlert = mine?.status !== 'lunas' && (round.reminder_sent_at || daysLeft <= 2)

  return (
    <Page title="Periode Arisan Berjalan">
      <h1>{group.name}</h1>
      <p>Periode ke-{round.number}{group.ended && ' · Arisan selesai'}</p>
      {mine?.status === 'ditolak' && (
        <p className="error">
          Bukti pembayaran ditolak{mine.rejection_note ? `: "${mine.rejection_note}"` : '.'} Silakan bayar ulang.
        </p>
      )}
      {autoAlert && (
        <Card dark>
          <h2>
            {daysLeft < 0
              ? `Tagihan terlambat ${Math.abs(daysLeft)} hari`
              : daysLeft === 0
                ? 'Pengingat: jatuh tempo hari ini'
                : daysLeft <= 2
                  ? `Pengingat otomatis (H-${daysLeft})`
                  : 'Pengingat tagihan'}
          </h2>
          <p>{rupiah(group.amount)} · jatuh tempo {tanggal(round.due_date)}</p>
        </Card>
      )}
      <Card>
        <Row label="Status iuran" value={<span className={`badge ${mine?.status}`}>{mine?.status || 'belum bayar'}</span>} />
        <Row label="Pertemuan" value={`${tanggal(round.meeting_date)} ${round.meeting_time.slice(0, 5)}`} />
        <Row label="Lokasi" value={round.location || '-'} />
      </Card>
      <Link className="btn" to={`/anggota/${id}/bayar`}>Lakukan pembayaran</Link>
      <Link className="btn outline" to={`/anggota/${id}/pertemuan`}>Konfirmasi kehadiran</Link>
      <Link className="btn outline" to={`/anggota/${id}/hasil`}>Hasil dan status dana</Link>
      <Link className="btn outline" to={`/anggota/${id}/riwayat-bayar`}>Riwayat pembayaran</Link>
      <Link className="btn outline" to={`/riwayat/${id}`}>Riwayat arisan</Link>
    </Page>
  )
}

export function Pay({ uid }) {
  const { data, error, reload } = useGroup()
  const [file, setFile] = useState(null)
  if (!data) return <Loading error={error} />
  const { group, round, payments, members } = data
  const mine = payments.find((p) => p.user_id === uid)
  const owner = members.find((m) => m.user_id === group.owner_id)?.profiles
  const locked = round.status !== 'berjalan' || mine?.status === 'lunas' || mine?.status === 'menunggu'

  async function send() {
    if (!['image/jpeg', 'image/png'].includes(file.type)) throw new Error('File harus JPG atau PNG')
    if (file.size > 5 * 1024 * 1024) throw new Error('Ukuran maksimal 5 MB')
    const path = `${round.id}/${uid}/${Date.now()}.${file.type === 'image/png' ? 'png' : 'jpg'}`
    await must(supabase.storage.from('bukti').upload(path, file))
    await rpc('submit_payment', { p_round: round.id, p_path: path })
    await reload()
  }

  return (
    <Page title="Pembayaran Iuran">
      <h1>Upload bukti transfer</h1>
      <Card dark><h2>{rupiah(group.amount)}</h2><p>{group.name}</p></Card>
      <Card>
        <Row label="Bank" value={owner?.bank_name} />
        <Row label="Rekening" value={owner?.bank_account} />
        <Row label="a.n." value={owner?.full_name} />
        <Row label="Jatuh tempo" value={tanggal(round.due_date)} />
      </Card>
      {mine && <p>Status: <span className={`badge ${mine.status}`}>{mine.status}</span></p>}
      {mine?.status === 'ditolak' && mine.rejection_note && (
        <p className="error">Alasan penolakan: {mine.rejection_note}</p>
      )}
      {!locked && (
        <>
          <input type="file" accept="image/jpeg,image/png" onChange={(e) => setFile(e.target.files[0])} />
          <Action onClick={send} disabled={!file}>Kirim bukti pembayaran</Action>
        </>
      )}
    </Page>
  )
}

export function MyPayments({ uid }) {
  const { id } = useParams()
  const { data, error } = useLoad(() => must(
    supabase.from('payments').select('*, rounds!inner(number, group_id)').eq('user_id', uid).eq('rounds.group_id', id).order('created_at', { ascending: false }),
  ), [id, uid])
  if (!data) return <Loading error={error} />
  return (
    <Page title="Riwayat Pembayaran">
      <h1>Pembayaran saya</h1>
      {data.length === 0 && <p>Belum ada pembayaran.</p>}
      {data.map((p) => (
        <Card key={p.id}>
          <Row label={`Periode ${p.rounds.number}`} value={<span className={`badge ${p.status}`}>{p.status}</span>} />
          <p>Dikirim {tanggal(p.created_at)}</p>
          {p.reviewed_at && <p>Diverifikasi {tanggal(p.reviewed_at)}</p>}
          {p.status === 'ditolak' && p.rejection_note && <p className="error">Catatan: {p.rejection_note}</p>}
        </Card>
      ))}
    </Page>
  )
}

export function Attend({ uid }) {
  const { data, error, reload } = useGroup()
  if (!data) return <Loading error={error} />
  const { round, attendance } = data
  const hadir = attendance.some((a) => a.user_id === uid)
  return (
    <Page title="Pertemuan Arisan">
      <h1>Hari pertemuan arisan</h1>
      <Card dark>
        <h2>{tanggal(round.meeting_date)}</h2>
        <p>{round.meeting_time.slice(0, 5)} · {round.location || '-'}</p>
      </Card>
      {hadir
        ? <p className="ok">Kehadiran terkonfirmasi.</p>
        : <Action onClick={async () => { await rpc('confirm_attendance', { p_round: round.id }); await reload() }}>Konfirmasi kehadiran</Action>}
    </Page>
  )
}

export function Result() {
  const { data, error } = useGroup()
  if (!data) return <Loading error={error} />
  const { round, nama } = data
  return (
    <Page title="Hasil dan Status Dana">
      <h1>Periode ke-{round.number}</h1>
      {!round.winner_id ? <p>Belum diundi.</p> : (
        <>
          <Card dark><p>Pemenang</p><h2>{nama(round.winner_id)}</h2><h2>{rupiah(round.pot)}</h2></Card>
          <Card><Row label="Status dana" value={round.paid_out_at ? `Disalurkan ${tanggal(round.paid_out_at)}` : 'Belum disalurkan'} /></Card>
        </>
      )}
    </Page>
  )
}
