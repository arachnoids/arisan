import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { loadGroup, must, rpc, rupiah, supabase, tanggal, useLoad } from '../lib.js'
import { Action, Card, Field, Form, Loading, Page, Row } from '../ui.jsx'

const useGroup = () => {
  const { id } = useParams()
  return { id, ...useLoad(() => loadGroup(id), [id]) }
}

export function Dashboard({ uid, name }) {
  const { data, error } = useLoad(() => must(supabase.from('groups').select('*').eq('owner_id', uid).order('created_at')), [uid])
  if (!data) return <Loading error={error} />
  return (
    <Page title="Dashboard Pengurus">
      <h1>Halo, {name}.</h1>
      {data.length === 0 && <p>Anda belum memiliki kelompok.</p>}
      {data.map((g) => (
        <Link key={g.id} to={`/pengurus/${g.id}`} className="card dark">
          <h2>{g.name}</h2>
          <p>Iuran {rupiah(g.amount)} · {g.period}{g.ended && ' · Selesai'}</p>
        </Link>
      ))}
      <Link className="btn" to="/pengurus/baru">Buat grup arisan</Link>
    </Page>
  )
}

export function GroupForm() {
  const { id } = useParams()
  const nav = useNavigate()
  const { data, error } = useLoad(() => (id ? loadGroup(id) : Promise.resolve({})), [id])
  if (!data) return <Loading error={error} />
  const { group, round } = data
  return (
    <Page title={id ? 'Edit Group Arisan' : 'Create Group Arisan'}>
      <h1>Atur grup arisan</h1>
      <Form submit={id ? 'Simpan perubahan' : 'Buat grup'} onSubmit={async (v) => {
        const args = { p_name: v.name, p_amount: Number(v.amount), p_period: v.period, p_date: v.date }
        if (id) { await rpc('update_group', { p_group: id, ...args }); nav(`/pengurus/${id}`) }
        else nav(`/pengurus/${await rpc('create_group', args)}/undang`, { replace: true })
      }}>
        <Field label="Nama grup" name="name" defaultValue={group?.name} />
        <Field label="Nominal iuran (Rp)" name="amount" type="number" min="1000" defaultValue={group?.amount} />
        <label className="field"><span>Periode</span>
          <select name="period" defaultValue={group?.period || 'Bulanan'}><option>Bulanan</option><option>Mingguan</option></select>
        </label>
        <Field label="Jadwal pertemuan" name="date" type="date" defaultValue={round?.meeting_date} />
      </Form>
    </Page>
  )
}

export function Manage() {
  const { id, data, error } = useGroup()
  if (!data) return <Loading error={error} />
  const { group, round, members } = data
  return (
    <Page title="Management Group Arisan">
      <h1>{group.name}</h1>
      <Card dark>
        <Row label="Periode ke" value={round.number} />
        <Row label="Anggota" value={members.length} />
        <Row label="Pertemuan" value={tanggal(round.meeting_date)} />
      </Card>

      <h2>Pengaturan Grup</h2>
      <Link className="btn outline" to={`/pengurus/${id}/edit`}>Edit grup</Link>
      <Link className="btn outline" to={`/pengurus/${id}/undang`}>Invite anggota</Link>
      <Link className="btn outline" to={`/pengurus/${id}/jadwal`}>Atur jadwal pertemuan</Link>
      <Link className="btn outline" to={`/anggota/${id}/pertemuan`}>Konfirmasi kehadiran</Link>

      <h2>Iuran & Reminder</h2>
      <Link className="btn outline" to={`/pengurus/${id}/reminder`}>Kirim reminder</Link>
      <Link className="btn outline" to={`/anggota/${id}/bayar`}>Lakukan pembayaran</Link>
      <Link className="btn outline" to={`/pengurus/${id}/pembayaran`}>Pantau pembayaran</Link>

      <h2>Undian & Laporan</h2>
      <Link className="btn outline" to={`/pengurus/${id}/undian`}>Undian & penyaluran dana</Link>
      <Link className="btn outline" to={`/pengurus/${id}/laporan`}>Export laporan</Link>
      <Link className="btn outline" to={`/riwayat/${id}`}>Riwayat arisan</Link>
    </Page>
  )
}

export function Invite() {
  const { data, error } = useGroup()
  const [copied, setCopied] = useState(false)
  if (!data) return <Loading error={error} />
  const link = `${location.origin}/join/${data.group.invite_code}`
  return (
    <Page title="Invite Anggota">
      <h1>Undang anggota</h1>
      <Card>
        <p className="link">{link}</p>
        <p>Kode: <b>{data.group.invite_code}</b></p>
      </Card>
      <Action onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true) }}>
        {copied ? 'Link tersalin' : 'Salin link undangan'}
      </Action>
      <a className="btn outline" target="_blank" rel="noreferrer"
        href={`https://wa.me/?text=${encodeURIComponent(`Gabung arisan ${data.group.name}: ${link}`)}`}>Bagikan via WhatsApp</a>
      <h2>Anggota ({data.members.length})</h2>
      {data.members.map((m) => <Card key={m.user_id}>{m.profiles.full_name}</Card>)}
    </Page>
  )
}

export function Meeting() {
  const { id, data, error } = useGroup()
  const nav = useNavigate()
  if (!data) return <Loading error={error} />
  const r = data.round
  return (
    <Page title="Atur Jadwal Pertemuan">
      <h1>Atur lokasi dan jam</h1>
      <Form submit="Simpan jadwal" onSubmit={async (v) => {
        await rpc('set_meeting', { p_round: r.id, p_due: v.due, p_date: v.date, p_time: v.time, p_location: v.location })
        nav(`/pengurus/${id}`)
      }}>
        <Field label="Jatuh tempo iuran" name="due" type="date" defaultValue={r.due_date} />
        <Field label="Tanggal pertemuan" name="date" type="date" defaultValue={r.meeting_date} />
        <Field label="Jam" name="time" type="time" defaultValue={r.meeting_time.slice(0, 5)} />
        <Field label="Lokasi" name="location" defaultValue={r.location} />
      </Form>
    </Page>
  )
}

export function Reminder() {
  const { data, error, reload } = useGroup()
  const [unpaid, setUnpaid] = useState([])
  if (!data) return <Loading error={error} />
  const { group, round } = data

  const loadUnpaid = async () => {
    const list = await rpc('get_unpaid_members', { p_round: round.id })
    setUnpaid(list || [])
  }

  const text = `Pengingat ${group.name}: iuran ${rupiah(group.amount)} jatuh tempo ${tanggal(round.due_date)}. ` +
    `Pertemuan ${tanggal(round.meeting_date)} ${round.meeting_time.slice(0, 5)} di ${round.location || '-'}.`

  const waUrl = (phone, msg) => {
    const clean = (phone || '').replace(/\D/g, '').replace(/^0/, '62')
    return `https://wa.me/${clean}?text=${encodeURIComponent(msg)}`
  }

  return (
    <Page title="Kirim Reminder">
      <h1>Kirim reminder</h1>
      <Card><p>{text}</p></Card>
      <Action onClick={async () => { await rpc('send_reminder', { p_round: round.id }); await reload(); await loadUnpaid() }}>
        Kirim reminder di aplikasi
      </Action>
      {round.reminder_sent_at && <p className="ok">Reminder terkirim ke dashboard anggota.</p>}
      <a className="btn outline" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(text)}`}>Kirim ke grup via WhatsApp</a>

      <Action outline onClick={loadUnpaid}>Cek anggota yang belum lunas</Action>
      {unpaid.map((u) => {
        const dueLabel = u.days_until_due < 0
          ? `Terlambat ${Math.abs(u.days_until_due)} hari`
          : u.days_until_due === 0
            ? 'Jatuh tempo hari ini'
            : `H-${u.days_until_due}`
        const personalMsg = `Halo ${u.full_name}, ${text} (${dueLabel})`
        return (
          <Card key={u.user_id}>
            <Row label={u.full_name} value={<span className="badge ditolak">{dueLabel}</span>} />
            <p>Status: {u.payment_status === 'belum_bayar' ? 'Belum bayar' : u.payment_status}</p>
            {u.phone && (
              <a className="btn outline" target="_blank" rel="noreferrer" href={waUrl(u.phone, personalMsg)}>
                Ingatkan {u.full_name} via WhatsApp
              </a>
            )}
          </Card>
        )
      })}
    </Page>
  )
}

export function Payments() {
  const { data, error, reload } = useGroup()
  const [proof, setProof] = useState({})
  const [notes, setNotes] = useState({})
  if (!data) return <Loading error={error} />
  const { members, payments, attendance } = data
  const lunas = payments.filter((p) => p.status === 'lunas').length
  const show = async (p) => {
    const file = await must(supabase.storage.from('bukti').createSignedUrl(p.proof_path, 300))
    setProof({ ...proof, [p.id]: file.signedUrl })
  }
  const review = async (p, ok) => {
    await rpc('review_payment', { p_payment: p.id, p_approve: ok, p_note: ok ? null : (notes[p.id] || '') })
    await reload()
  }
  return (
    <Page title="Status Pembayaran">
      <h1>Rekap pembayaran</h1>
      <Card dark><Row label="Lunas" value={`${lunas} dari ${members.length}`} /></Card>
      {members.map((m) => {
        const p = payments.find((x) => x.user_id === m.user_id)
        const hadir = attendance.some((a) => a.user_id === m.user_id)
        return (
          <Card key={m.user_id}>
            <Row label={m.profiles.full_name} value={<span className={`badge ${p?.status}`}>{p?.status || 'belum bayar'}</span>} />
            <p>{hadir ? 'Hadir (terkonfirmasi)' : 'Belum konfirmasi hadir'}</p>
            {p?.rejection_note && <p className="error">Catatan penolakan: {p.rejection_note}</p>}
            {p && <Action outline onClick={() => show(p)}>Lihat bukti transfer</Action>}
            {p && proof[p.id] && <img className="proof" src={proof[p.id]} alt="Bukti transfer" />}
            {p?.status === 'menunggu' && (
              <>
                <label className="field">
                  <span>Catatan penolakan (opsional jika ditolak)</span>
                  <input
                    placeholder="Contoh: Nominal transfer kurang / bukti buram"
                    value={notes[p.id] || ''}
                    onChange={(e) => setNotes({ ...notes, [p.id]: e.target.value })}
                  />
                </label>
                <Action onClick={() => review(p, true)}>Ya, setujui pembayaran</Action>
                <Action outline onClick={() => review(p, false)}>Tidak, tolak pembayaran</Action>
              </>
            )}
          </Card>
        )
      })}
    </Page>
  )
}

export function Draw() {
  const { id, data, error, reload } = useGroup()
  const [spinning, setSpinning] = useState(false)
  if (!data) return <Loading error={error} />
  const { group, round, rounds, members, payments, nama } = data
  const winners = rounds.map((r) => r.winner_id)
  const candidates = members.filter((m) => !winners.includes(m.user_id))
  const lunas = payments.filter((p) => p.status === 'lunas').length
  const winner = members.find((m) => m.user_id === round.winner_id)?.profiles

  async function draw() {
    setSpinning(true)
    try {
      await rpc('draw_winner', { p_round: round.id })
      await new Promise((done) => setTimeout(done, 3000)) // waktu animasi
      await reload()
    } finally { setSpinning(false) }
  }

  if (spinning || round.status === 'berjalan') {
    return (
      <Page title="Random Generator">
        <h1>{spinning ? 'Pengundian berlangsung' : 'Pengundian'}</h1>
        <div className={spinning ? 'wheel spin' : 'wheel'} />
        <Card>
          <b>{candidates.length} anggota ikut undian</b>
          <p>{candidates.map((m) => m.profiles.full_name).join(' · ')}</p>
          <p>Lunas: {lunas} dari {members.length}</p>
        </Card>
        {!spinning && <Action onClick={draw} disabled={lunas < members.length || members.length < 2}>Mulai pengundian</Action>}
      </Page>
    )
  }

  return (
    <Page title="Hasil & Penyaluran Dana">
      <h1>Pemenang arisan</h1>
      <Card dark><h2>{nama(round.winner_id)}</h2><h2>{rupiah(round.pot)}</h2></Card>
      <Card>
        <Row label="Bank" value={winner?.bank_name} />
        <Row label="Rekening" value={winner?.bank_account} />
        <Row label="Status" value={round.paid_out_at ? 'Dana berhasil disalurkan' : 'Belum disalurkan'} />
      </Card>
      {!round.paid_out_at && (
        <Action onClick={async () => { await rpc('mark_paid_out', { p_round: round.id }); await reload() }}>
          Sudah ditransfer, perbarui status
        </Action>
      )}
      {round.paid_out_at && <Link className="btn" to={`/pengurus/${id}/laporan`}>Export laporan</Link>}
      {group.ended && <p className="ok">Arisan sudah selesai.</p>}
    </Page>
  )
}

export function Report() {
  const { id, data, error, reload } = useGroup()
  const nav = useNavigate()
  if (!data) return <Loading error={error} />
  const { group, round, rounds, members, payments, nama } = data
  return (
    <Page title="Export Laporan">
      <h1>Laporan {group.name}</h1>
      <Card>
        <Row label="Iuran" value={rupiah(group.amount)} />
        <Row label="Anggota" value={members.length} />
      </Card>
      <table>
        <thead><tr><th>Periode</th><th>Pemenang</th><th>Dana</th><th>Disalurkan</th></tr></thead>
        <tbody>
          {rounds.map((r) => (
            <tr key={r.id}><td>{r.number}</td><td>{nama(r.winner_id)}</td><td>{rupiah(r.pot)}</td><td>{tanggal(r.paid_out_at)}</td></tr>
          ))}
        </tbody>
      </table>
      <h2>Pembayaran periode {round.number}</h2>
      <table>
        <thead><tr><th>Anggota</th><th>Status</th></tr></thead>
        <tbody>
          {members.map((m) => (
            <tr key={m.user_id}><td>{m.profiles.full_name}</td><td>{payments.find((p) => p.user_id === m.user_id)?.status || 'belum bayar'}</td></tr>
          ))}
        </tbody>
      </table>
      <div className="noprint">
        <button className="btn" onClick={() => window.print()}>Export PDF (Cetak / Simpan)</button>
        {!group.ended && round.paid_out_at && (
          <>
            <p><b>Masuk periode berikutnya?</b></p>
            <Action onClick={async () => { await rpc('next_period', { p_group: id }); nav(`/pengurus/${id}`) }}>Ya, masuk periode berikutnya</Action>
            <Action outline onClick={async () => { await rpc('end_arisan', { p_group: id }); await reload() }}>Tidak, akhiri arisan</Action>
          </>
        )}
        {group.ended && <p className="ok">Arisan sudah selesai.</p>}
      </div>
    </Page>
  )
}
