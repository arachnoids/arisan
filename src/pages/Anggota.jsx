import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { loadGroup, must, rpc, rupiah, supabase, tanggal, useLoad } from '../lib.js'
import { Action, Card, Field, Form, Loading, Page, Row } from '../ui.jsx'

const useGroup = () => {
  const { id } = useParams()
  return { id, ...useLoad(() => loadGroup(id), [id]) }
}

const statusLabel = (s) => (
  s === 'lunas' ? 'Paid' : s === 'menunggu' ? 'Pending' : s === 'ditolak' ? 'Rejected' : 'Unpaid'
)

export function MemberHome({ uid, name }) {
  const nav = useNavigate()
  const { data, error } = useLoad(
    () => must(
      supabase
        .from('members')
        .select('groups(*)')
        .eq('user_id', uid)
        .eq('status', 'aktif')
    ),
    [uid]
  )

  if (!data) return <Loading error={error} />

  return (
    <Page title="Dashboard Anggota" back={false}>
      <h1>Halo, {name}.</h1>
      <h2>Kelompok arisan</h2>

      {data.map(({ groups: g }) => (
        <Link key={g.id} to={`/anggota/${g.id}`} className="card dark">
          <h2>{g.name}</h2>
          <p>Iuran {rupiah(g.amount)} · {g.period}</p>
        </Link>
      ))}

      <Form
        submit="Gunakan kode undangan"
        onSubmit={async ({ code }) =>
          nav(`/join/${code.trim().split('/').pop()}`)
        }
      >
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
    <Page title="Periode Arisan Berjalan" subtitle={`Periode ke-${round.number}`} alertDot={Boolean(autoAlert)}>
      <h1>{group.name}</h1>
      <p className="muted">Periode ke-{round.number}{group.ended && ' · Arisan selesai'}</p>

      {mine?.status === 'ditolak' && (
        <p className="error">
          Bukti pembayaran ditolak{mine.rejection_note ? `: "${mine.rejection_note}"` : '.'} Silakan kirim ulang bukti transfer.
        </p>
      )}

      {autoAlert && (
        <Card>
          <div className="row" style={{ borderBottom: 0, padding: 0 }}>
            <strong>
              {daysLeft < 0
                ? `Terlambat ${Math.abs(daysLeft)} hari`
                : daysLeft === 0
                  ? 'Jatuh tempo hari ini'
                  : daysLeft <= 2
                    ? `Pengingat H-${daysLeft}`
                    : `Iuran Periode ${round.number}`}
            </strong>
            <span className={`badge ${mine?.status || 'menunggu'}`}>{statusLabel(mine?.status)}</span>
          </div>
          <p className="muted">{group.name} · {rupiah(group.amount)} · jatuh tempo {tanggal(round.due_date)}</p>
          <Link className="btn" to={`/anggota/${id}/bayar`}>Lihat detail pembayaran</Link>
        </Card>
      )}

      <Card>
        <Row label="Status iuran" value={<span className={`badge ${mine?.status}`}>{statusLabel(mine?.status)}</span>} />
        <Row label="Pertemuan" value={`${tanggal(round.meeting_date)} ${round.meeting_time.slice(0, 5)}`} />
        <Row label="Lokasi" value={round.location || '-'} />
      </Card>

      <Link className="btn" to={`/anggota/${id}/bayar`}>Detail & pembayaran iuran</Link>
      <Link className="btn outline" to={`/anggota/${id}/pertemuan`}>Konfirmasi kehadiran</Link>
      <Link className="btn outline" to={`/anggota/${id}/hasil`}>Hasil dan status dana</Link>
      <Link className="btn outline" to={`/anggota/${id}/riwayat-bayar`}>Riwayat pembayaran</Link>
      <Link className="btn outline" to={`/riwayat/${id}`}>Riwayat arisan</Link>
    </Page>
  )
}

export function Pay({ uid }) {
  const { id, data, error, reload } = useGroup()
  const [step, setStep] = useState('detail')
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [showPreview, setShowPreview] = useState(false)
  const [fileErr, setFileErr] = useState('')
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [txTime, setTxTime] = useState(() => new Date().toTimeString().slice(0, 5))
  const [sender, setSender] = useState('')

  if (!data) return <Loading error={error} />
  const { group, round, payments, members } = data
  const mine = payments.find((p) => p.user_id === uid)
  const owner = members.find((m) => m.user_id === group.owner_id)?.profiles
  const locked = round.status !== 'berjalan' || mine?.status === 'lunas' || mine?.status === 'menunggu'

  function pickFile(f) {
    if (!f) return
    if (!['image/jpeg', 'image/png'].includes(f.type)) {
      setFileErr('Format harus JPG atau PNG (maks. 5 MB).')
      return
    }
    if (f.size > 5 * 1024 * 1024) {
      setFileErr('Ukuran file melebihi 5 MB.')
      return
    }
    setFileErr('')
    setFile(f)
    setPreview(URL.createObjectURL(f))
  }

  async function send() {
    if (!file) {
      setFileErr('Bukti transfer wajib dipilih sebelum mengirim.')
      throw new Error('Pilih gambar bukti transfer terlebih dahulu.')
    }
    const path = `${round.id}/${uid}/${Date.now()}.${file.type === 'image/png' ? 'png' : 'jpg'}`
    await must(supabase.storage.from('bukti').upload(path, file))
    await rpc('submit_payment', { p_round: round.id, p_path: path })
    await reload()
    setStep('submitted')
  }

  if (step === 'submitted') {
    return (
      <Page title="Bukti Terkirim" subtitle={`Periode ${round.number}`}>
        <Card>
          <span className="badge menunggu">Pending</span>
          <h1>Bukti pembayaran terkirim</h1>
          <p className="muted">Iuran periode ke-{round.number} sedang menunggu verifikasi pengurus.</p>
        </Card>
        <p className="muted">
          {rupiah(group.amount)} · {group.name}<br />
          Dikirim {tanggal(new Date())} {txTime} WIB{sender ? ` · a.n. ${sender}` : ''}
        </p>
        <Link className="btn" to={`/anggota/${id}/riwayat-bayar`}>Lihat riwayat pembayaran</Link>
        <Link className="btn outline" to={`/anggota/${id}`}>Kembali ke kelompok</Link>
      </Page>
    )
  }

  if (step === 'upload' && !locked) {
    return (
      <Page title="Upload Bukti" subtitle="Kirim bukti transfer Anda">
        <Card>
          <div className="row" style={{ borderBottom: 0, padding: 0 }}>
            <div>
              <span className="eyebrow">Nominal Iuran</span>
              <div className="hero-amount" style={{ fontSize: 22 }}>{rupiah(group.amount)}</div>
            </div>
            <span className={`badge ${mine?.status || 'ditolak'}`}>{statusLabel(mine?.status)}</span>
          </div>
        </Card>

        <h2>Detail transfer</h2>
        <Field label="Tanggal transfer" type="date" value={txDate} onChange={(e) => setTxDate(e.target.value)} />
        <Field label="Waktu transfer" type="time" value={txTime} onChange={(e) => setTxTime(e.target.value)} />
        <Field label="Nama pengirim (rekening asal)" placeholder="Nama pemilik rekening" required={false} value={sender} onChange={(e) => setSender(e.target.value)} />

        <span className="eyebrow">Bukti Pembayaran</span>
        {fileErr && (
          <Card>
            <span className="badge ditolak">Bukti wajib diisi</span>
            <strong>Tambahkan foto bukti transfer</strong>
            <p className="muted">{fileErr}</p>
          </Card>
        )}

        {!file ? (
          <label className="dropzone">
            <span className="dropzone-icon">↑</span>
            <strong>Pilih gambar bukti transfer</strong>
            <span className="muted">JPG atau PNG · Maks. 5 MB</span>
            <input type="file" accept="image/jpeg,image/png" hidden onChange={(e) => pickFile(e.target.files[0])} />
          </label>
        ) : (
          <Card>
            <span className="badge lunas">Bukti terlampir</span>
            <strong>{file.name}</strong>
            <span className="muted">{Math.round(file.size / 1024)} KB · Siap dikirim</span>
            {showPreview && preview && <img className="proof" src={preview} alt="Pratinjau bukti" />}
            <button type="button" className="btn outline" onClick={() => setShowPreview((v) => !v)}>
              {showPreview ? 'Sembunyikan pratinjau' : 'Lihat bukti terpilih'}
            </button>
          </Card>
        )}

        <Action onClick={send}>Kirim bukti pembayaran</Action>
        {file && (
          <label className="btn outline" style={{ cursor: 'pointer' }}>
            Ganti bukti transfer
            <input type="file" accept="image/jpeg,image/png" hidden onChange={(e) => pickFile(e.target.files[0])} />
          </label>
        )}
        <button type="button" className="btn outline" onClick={() => setStep('detail')}>Kembali ke detail</button>
      </Page>
    )
  }

  return (
    <Page title="Detail Pembayaran" subtitle={`Periode ${round.number}`}>
      <Card>
        <span className="eyebrow">Total Iuran</span>
        <div className="hero-amount">{rupiah(group.amount)}</div>
        <span className={`badge ${mine?.status}`}>{statusLabel(mine?.status)}</span>
      </Card>

      {mine?.status === 'ditolak' && mine.rejection_note && (
        <p className="error">Alasan penolakan: {mine.rejection_note}</p>
      )}

      <h2>Informasi pembayaran</h2>
      <Card>
        <Row label="Kelompok" value={group.name} />
        <Row label="Periode" value={`Periode ke-${round.number}`} />
        <Row label="Jatuh tempo" value={tanggal(round.due_date)} />
        <Row label="Metode" value="Transfer bank" />
      </Card>

      <Card soft>
        <span className="eyebrow">Transfer Ke</span>
        <strong>{owner?.bank_name || '-'} · {owner?.bank_account || '-'}</strong>
        <span className="muted">a.n. {owner?.full_name || '-'}</span>
      </Card>

      {!locked ? (
        <button type="button" className="btn" onClick={() => setStep('upload')}>
          Upload bukti pembayaran
        </button>
      ) : (
        <p className="muted" style={{ textAlign: 'center' }}>
          {mine?.status === 'lunas'
            ? 'Iuran periode ini sudah terverifikasi lunas.'
            : mine?.status === 'menunggu'
              ? 'Bukti sudah dikirim dan sedang ditinjau pengurus.'
              : 'Periode ini sudah ditutup.'}
        </p>
      )}
    </Page>
  )
}

export function MyPayments({ uid }) {
  const { id } = useParams()
  const { data, error } = useLoad(() => must(
    supabase.from('payments').select('*, rounds!inner(number, group_id, groups(name, amount))').eq('user_id', uid).eq('rounds.group_id', id).order('created_at', { ascending: false }),
  ), [id, uid])
  if (!data) return <Loading error={error} />

  const paidRows = data.filter((p) => p.status === 'lunas')
  const totalPaid = paidRows.reduce((sum, p) => sum + Number(p.rounds?.groups?.amount || 0), 0)

  return (
    <Page title="Riwayat Pembayaran" subtitle="Pantau iuran Anda">
      <Card dark>
        <span className="eyebrow">Total Terbayar</span>
        <div className="row" style={{ borderBottom: 0, padding: 0 }}>
          <div className="hero-amount" style={{ margin: 0 }}>{rupiah(totalPaid)}</div>
          <span className="muted">{paidRows.length} periode</span>
        </div>
      </Card>

      <span className="eyebrow">Riwayat Transaksi</span>
      {data.length === 0 && <Card><p className="muted">Belum ada riwayat pembayaran.</p></Card>}
      {data.map((p) => (
        <Card key={p.id}>
          <div className="row" style={{ borderBottom: 0, padding: 0 }}>
            <div>
              <strong>Periode ke-{p.rounds.number}</strong>
              <div className="muted">{p.rounds?.groups?.name || 'Kelompok Arisan'} · {tanggal(p.created_at)}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <strong>{rupiah(p.rounds?.groups?.amount || 0)}</strong>
              <div><span className={`badge ${p.status}`}>{statusLabel(p.status)}</span></div>
            </div>
          </div>
          {p.reviewed_at && <span className="muted">Diverifikasi {tanggal(p.reviewed_at)}</span>}
          {p.status === 'ditolak' && p.rejection_note && (
            <p className="error">Alasan: {p.rejection_note}</p>
          )}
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