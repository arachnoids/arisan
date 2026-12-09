import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { loadGroup, must, rpc, rupiah, supabase, tanggal, useLoad } from '../lib.js'
import { Action, Card, Field, Form, Loading, Modal, Page, Row } from '../ui.jsx'

const useGroup = () => {
  const { id } = useParams()
  return { id, ...useLoad(() => loadGroup(id), [id]) }
}

const statusLabel = (s) => (
  s === 'lunas' ? 'Approved' : s === 'menunggu' ? 'Pending' : s === 'ditolak' ? 'Rejected' : 'Unpaid'
)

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
  const activeMembers = members.filter((member) => member.status === 'aktif')
  return (
    <Page title="Management Group Arisan">
      <h1>{group.name}</h1>
      <Card dark>
        <Row label="Periode ke" value={round.number} />
        <Row label="Anggota" value={activeMembers.length} />
        <Row label="Pertemuan" value={tanggal(round.meeting_date)} />
      </Card>

      <h2>Pengaturan Grup</h2>
      <Link className="btn outline" to={`/pengurus/${id}/edit`}>Edit grup</Link>
      <Link className="btn outline" to={`/pengurus/${id}/undang`}>Invite anggota</Link>
      <Link className="btn outline" to={`/pengurus/${id}/jadwal`}>Atur jadwal pertemuan</Link>
      <Link className="btn outline" to={`/pengurus/${id}/kehadiran`}>Konfirmasi kehadiran</Link>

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

export function AttendanceList() {
  const { data, error } = useGroup()
  if (!data) return <Loading error={error} />

  const activeMembers = data.members.filter((member) => member.status === 'aktif')
  const attendingIds = new Set(data.attendance.map((entry) => entry.user_id))
  const attending = activeMembers.filter((member) => attendingIds.has(member.user_id))
  const notConfirmed = activeMembers.filter((member) => !attendingIds.has(member.user_id))

  return (
    <Page title="Konfirmasi Kehadiran" subtitle={data.group.name}>
      <h1>Anggota yang dapat hadir</h1>
      <p className="muted">
        Pertemuan {tanggal(data.round.meeting_date)} · {data.round.meeting_time.slice(0, 5)}
      </p>

      <section className="card attendance-list">
        <div className="member-list-heading">
          <h2>Dapat hadir</h2>
          <span>{attending.length} anggota</span>
        </div>
        {attending.map((member) => (
          <div className="attendance-row" key={member.user_id}>
            <strong>{member.profiles.full_name}</strong>
            <span className="badge lunas">Dapat hadir</span>
          </div>
        ))}
        {attending.length === 0 && (
          <p className="muted member-empty">Belum ada anggota yang mengonfirmasi kehadiran.</p>
        )}
      </section>

      <section className="card attendance-list">
        <div className="member-list-heading">
          <h2>Belum konfirmasi</h2>
          <span>{notConfirmed.length} anggota</span>
        </div>
        {notConfirmed.map((member) => (
          <div className="attendance-row" key={member.user_id}>
            <strong>{member.profiles.full_name}</strong>
            <span className="badge menunggu">Menunggu</span>
          </div>
        ))}
        {notConfirmed.length === 0 && (
          <p className="muted member-empty">Semua anggota sudah mengonfirmasi.</p>
        )}
      </section>
    </Page>
  )
}


export function Invite({ uid }) {
  const { data, error, reload } = useGroup()
  const [copied, setCopied] = useState(false)
  const [removing, setRemoving] = useState(null)
  const [notice, setNotice] = useState('')

  if (!data) return <Loading error={error} />

  const link = `${location.origin}/join/${data.group.invite_code}`

  async function removeMember(member) {
    const confirmed = window.confirm(
      `Yakin ingin mengeluarkan ${member.profiles.full_name} dari kelompok ini?`
    )

    if (!confirmed) return

    try {
      setRemoving(member.user_id)

      await rpc('remove_member', {
        p_group: data.group.id,
        p_user: member.user_id,
      })

      setNotice(`${member.profiles.full_name} berhasil dikeluarkan.`)
      await reload()
    } finally {
      setRemoving(null)
    }
  }

  const activeMembers = data.members.filter((m) => m.status === 'aktif')

  return (
    <Page title="Invite Anggota">
      <h1>Undang anggota</h1>

      <Card>
        <p className="link">{link}</p>
        <p>Kode: <b>{data.group.invite_code}</b></p>
      </Card>

      <Action onClick={async () => {
        await navigator.clipboard.writeText(link)
        setCopied(true)
      }}>
        {copied ? 'Link tersalin' : 'Salin link undangan'}
      </Action>

      <a
        className="btn outline"
        target="_blank"
        rel="noreferrer"
        href={`https://wa.me/?text=${encodeURIComponent(`Gabung arisan ${data.group.name}: ${link}`)}`}
      >
        Bagikan via WhatsApp
      </a>

      {notice && <p className="ok">{notice}</p>}
      <section className="card member-list">
        <div className="member-list-heading">
          <h2>Daftar anggota</h2>
          <span>{activeMembers.length} anggota</span>
        </div>
        {activeMembers.map((m) => {
          const isOwner = m.user_id === data.group.owner_id
          return (
            <div className="member-row" key={m.user_id}>
              <strong>{m.profiles.full_name}</strong>
              <span className={`badge member-role${isOwner ? ' organizer' : ''}`}>
                {isOwner ? 'Pengurus' : 'Anggota'}
              </span>
              {!isOwner && uid === data.group.owner_id && (
                <Action
                  dangerOutline
                  disabled={removing === m.user_id}
                  onClick={() => removeMember(m)}
                >
                  {removing === m.user_id ? 'Mengeluarkan...' : 'Keluarkan'}
                </Action>
              )}
            </div>
          )
        })}
        {activeMembers.length === 0 && (
          <p className="muted member-empty">Belum ada anggota di kelompok ini.</p>
        )}
      </section>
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
    <Page title="Pengingat Iuran" subtitle={`${group.name} · Periode ${round.number}`}>
      <h1>Kirim reminder</h1>
      <Card soft>
        <span className="eyebrow">Pesan Pengingat</span>
        <p>{text}</p>
      </Card>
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
            <div className="row" style={{ borderBottom: 0, padding: 0 }}>
              <div>
                <strong>{u.full_name}</strong>
                <div className="muted">{u.payment_status === 'belum_bayar' ? 'Belum bayar' : statusLabel(u.payment_status)}</div>
              </div>
              <span className="badge ditolak">{dueLabel}</span>
            </div>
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
  const { id, data, error, reload } = useGroup()
  const [proof, setProof] = useState({})
  const [tab, setTab] = useState('all')
  const [inspect, setInspect] = useState(null)
  const [rejectTarget, setRejectTarget] = useState(null)
  const [rejectReason, setRejectReason] = useState('')
  const [outcome, setOutcome] = useState(null)

  if (!data) return <Loading error={error} />
  const { group, round, payments, attendance } = data
  const members = data.members.filter((member) => member.status === 'aktif')

  const pendingCount = payments.filter((p) => p.status === 'menunggu').length
  const approvedCount = payments.filter((p) => p.status === 'lunas').length
  const rejectedCount = payments.filter((p) => p.status === 'ditolak').length

  const ensureProof = async (p) => {
    if (proof[p.id]) return proof[p.id]
    const file = await must(supabase.storage.from('bukti').createSignedUrl(p.proof_path, 300))
    setProof((prev) => ({ ...prev, [p.id]: file.signedUrl }))
    return file.signedUrl
  }

  const openInspect = async (m, p) => {
    const url = await ensureProof(p)
    setInspect({ member: m, payment: p, url })
  }

  const review = async (member, p, ok, note = '') => {
    await rpc('review_payment', { p_payment: p.id, p_approve: ok, p_note: ok ? null : note })
    await reload()
    setInspect(null)
    setRejectTarget(null)
    setRejectReason('')
    setOutcome({ ok, name: member.profiles.full_name, note })
  }

  if (outcome) {
    return (
      <Page title={outcome.ok ? 'Pembayaran Disetujui' : 'Pembayaran Ditolak'} subtitle={`${group.name} · Periode ${round.number}`}>
        <Card>
          <span className={`badge ${outcome.ok ? 'lunas' : 'ditolak'}`}>
            {outcome.ok ? 'Approved' : 'Rejected'}
          </span>
          <h1>{outcome.ok ? 'Pembayaran disetujui' : 'Pembayaran ditolak'}</h1>
          <p className="muted">
            {outcome.ok
              ? `Iuran ${outcome.name} sebesar ${rupiah(group.amount)} telah terverifikasi.`
              : `Bukti transfer ${outcome.name} perlu dikirim ulang.`}
          </p>
        </Card>
        {!outcome.ok && outcome.note && (
          <p className="muted">Alasan: {outcome.note}. Anggota telah diberitahu.</p>
        )}
        <button type="button" className="btn" onClick={() => setOutcome(null)}>
          Kembali ke verifikasi
        </button>
        <Link className="btn outline" to={`/pengurus/${id}`}>Kembali ke grup</Link>
      </Page>
    )
  }

  if (inspect) {
    const { member, payment, url } = inspect
    return (
      <Page title="Tinjau Bukti Transfer" subtitle={`${member.profiles.full_name} · Periode ${round.number}`}>
        <h1>Tinjau bukti transfer</h1>
        <Card>
          <span className="eyebrow">Bukti Transfer</span>
          <strong style={{ fontSize: 18 }}>{rupiah(group.amount)}</strong>
          <Row label="Pengirim" value={member.profiles.full_name} />
          <Row label="Dikirim" value={tanggal(payment.created_at)} />
          <Row label="Status" value={<span className={`badge ${payment.status}`}>{statusLabel(payment.status)}</span>} />
          {url && <img className="proof" src={url} alt="Bukti transfer" />}
        </Card>
        <p className="muted">Pastikan nominal, rekening tujuan, dan tanggal transfer sesuai mutasi sebelum menyetujui.</p>
        {payment.status === 'menunggu' && (
          <>
            <Action onClick={() => review(member, payment, true)}>Setujui pembayaran</Action>
            <button
              type="button"
              className="btn danger-outline"
              onClick={() => { setRejectTarget({ member, payment }); setRejectReason(payment.rejection_note || '') }}
            >
              Tolak pembayaran
            </button>
          </>
        )}
        <button type="button" className="btn outline" onClick={() => setInspect(null)}>Kembali ke daftar</button>

        <Modal open={Boolean(rejectTarget)} onClose={() => setRejectTarget(null)}>
          <h2>Tolak pembayaran ini?</h2>
          <p className="muted">{rejectTarget?.member.profiles.full_name} akan diberitahu dan diminta mengunggah ulang bukti yang lebih jelas.</p>
          <Field
            label="Alasan penolakan"
            placeholder="Contoh: Detail transfer tidak terbaca / nominal kurang"
            required={false}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
          />
          <Action danger onClick={() => review(rejectTarget.member, rejectTarget.payment, false, rejectReason)}>
            Tolak pembayaran
          </Action>
          <button type="button" className="btn outline" onClick={() => setRejectTarget(null)}>Batal</button>
        </Modal>
      </Page>
    )
  }

  const filtered = members.filter((m) => {
    const p = payments.find((x) => x.user_id === m.user_id)
    if (tab === 'menunggu') return p?.status === 'menunggu'
    if (tab === 'lunas') return p?.status === 'lunas'
    if (tab === 'ditolak') return p?.status === 'ditolak'
    return true
  })

  return (
    <Page title="Verifikasi Pembayaran" subtitle={`${group.name} · Periode ${round.number}`}>
      <h1>Verifikasi pembayaran</h1>
      <p className="muted">{group.name} · Terverifikasi {approvedCount} dari {members.length} anggota</p>

      <div className="pill-row">
        <button type="button" className={`pill-tab${tab === 'all' ? ' active lunas' : ''}`} onClick={() => setTab('all')}>
          Semua {members.length}
        </button>
        <button type="button" className={`pill-tab menunggu${tab === 'menunggu' ? ' active' : ''}`} onClick={() => setTab('menunggu')}>
          Pending {pendingCount}
        </button>
        <button type="button" className={`pill-tab lunas${tab === 'lunas' ? ' active' : ''}`} onClick={() => setTab('lunas')}>
          Approved {approvedCount}
        </button>
        <button type="button" className={`pill-tab ditolak${tab === 'ditolak' ? ' active' : ''}`} onClick={() => setTab('ditolak')}>
          Rejected {rejectedCount}
        </button>
      </div>

      {filtered.map((m) => {
        const p = payments.find((x) => x.user_id === m.user_id)
        const hadir = attendance.some((a) => a.user_id === m.user_id)
        return (
          <Card key={m.user_id}>
            <div className="row" style={{ borderBottom: 0, padding: 0 }}>
              <div>
                <strong>{m.profiles.full_name}</strong>
                <div className="muted">{hadir ? 'Hadir terkonfirmasi' : 'Belum konfirmasi hadir'}</div>
              </div>
              <span className={`badge ${p?.status}`}>{statusLabel(p?.status)}</span>
            </div>

            <Row label="Nominal" value={rupiah(group.amount)} />
            {p && <Row label="Dikirim" value={tanggal(p.created_at)} />}
            {p?.rejection_note && <p className="error">Catatan: {p.rejection_note}</p>}

            {p && (
              <Action outline onClick={() => openInspect(m, p)}>
                Lihat bukti transfer
              </Action>
            )}
            {p?.status === 'menunggu' && (
              <>
                <Action onClick={() => review(m, p, true)}>Setujui pembayaran</Action>
                <button
                  type="button"
                  className="btn danger-outline"
                  onClick={() => { setRejectTarget({ member: m, payment: p }); setRejectReason('') }}
                >
                  Tolak pembayaran
                </button>
              </>
            )}
          </Card>
        )
      })}

      <Modal open={Boolean(rejectTarget)} onClose={() => setRejectTarget(null)}>
        <h2>Tolak pembayaran ini?</h2>
        <p className="muted">{rejectTarget?.member.profiles.full_name} akan diberitahu dan diminta mengunggah ulang bukti yang lebih jelas.</p>
        <Field
          label="Alasan penolakan"
          placeholder="Contoh: Detail transfer tidak terbaca / nominal kurang"
          required={false}
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
        />
        <Action danger onClick={() => review(rejectTarget.member, rejectTarget.payment, false, rejectReason)}>
          Tolak pembayaran
        </Action>
        <button type="button" className="btn outline" onClick={() => setRejectTarget(null)}>Batal</button>
      </Modal>
    </Page>
  )
}

export function Draw() {
  const { id, data, error, reload } = useGroup()
  const [spinning, setSpinning] = useState(false)
  const [rotation, setRotation] = useState(0)
  const [spinList, setSpinList] = useState(null)
  if (!data) return <Loading error={error} />
  const { group, round, rounds, payments, nama } = data
  const members = data.members.filter((member) => member.status === 'aktif')
  const allMembers = data.members
  const winners = rounds.map((r) => r.winner_id)
  const liveCandidates = members.filter((m) => !winners.includes(m.user_id))
  const candidates = spinList || liveCandidates
  const memberIds = new Set(members.map((member) => member.user_id))
  const lunas = payments.filter((p) => memberIds.has(p.user_id) && p.status === 'lunas').length
  const winner = allMembers.find((m) => m.user_id === round.winner_id)?.profiles
  const wheelColors = ['#285744', '#739276', '#dce8d7', '#abc3a5', '#edf2e8', '#91aa8d']
  const segmentSize = candidates.length ? 360 / candidates.length : 360
  const wheelStops = candidates.map((_, index) => {
    const start = index * segmentSize
    const end = (index + 1) * segmentSize
    return `${wheelColors[index % wheelColors.length]} ${start}deg ${end}deg`
  }).join(', ')
  const meetingMonth = new Date(`${round.meeting_date}T00:00:00`).toLocaleDateString(
    'id-ID',
    { month: 'long', year: 'numeric' },
  )

    async function draw() {
    setSpinList(candidates)
    setSpinning(true)
    try {
      await rpc('draw_winner', { p_round: round.id })
      const fresh = await loadGroup(id)
      const found = candidates.findIndex((m) => m.user_id === fresh.round.winner_id)
      const index = found < 0 ? 0 : found
      const size = 360 / candidates.length
      const center = index * size + size / 2
      setRotation(Math.ceil(rotation / 360) * 360 + 360 * 5 + (360 - center))
      await new Promise((done) => setTimeout(done, 4200))
      await reload()
    } finally {
      setSpinning(false)
      setSpinList(null)
    }
  }

  if (spinning || round.status === 'berjalan') {
    return (
      <Page title="Random Generator" subtitle={meetingMonth}>
        <h1>{spinning ? 'Pengundian berlangsung' : 'Random Generator'}</h1>
        <p className="muted">{group.name}</p>
                <div
          className="wheel"
          aria-label={`Peserta undian: ${candidates.map((member) => member.profiles.full_name).join(', ')}`}
          role="img"
        >
          <div
            className="wheel-disc"
            style={{
              background: wheelStops ? `conic-gradient(${wheelStops})` : undefined,
              transform: `rotate(${rotation}deg)`,
              transition: spinning ? 'transform 4s cubic-bezier(0.17, 0.67, 0.12, 1)' : 'none',
            }}
          >
            {candidates.map((member, index) => {
              const angle = (2 * Math.PI * index) / candidates.length - Math.PI / 2 + Math.PI / candidates.length
              const x = 50 + Math.cos(angle) * 32
              const y = 50 + Math.sin(angle) * 32
              const firstName = member.profiles.full_name.trim().split(/\s+/)[0]
              return (
                <span
                  className="wheel-label"
                  key={member.user_id}
                  style={{ left: `${x}%`, top: `${y}%` }}
                >
                  {firstName}
                </span>
              )
            })}
          </div>
          <span className="wheel-pointer" />
          <span className="wheel-center">ARISAN</span>
        </div>
        <Card>
          <strong>{candidates.length} anggota yang ikut undian</strong>
          <p className="draw-candidate-summary">
            {candidates.length
              ? candidates.map((member) => member.profiles.full_name).join(' · ')
              : 'Tidak ada anggota yang tersisa untuk diundi.'}
          </p>
          <p>Lunas: {lunas} dari {members.length}</p>
        </Card>
        {!spinning && (
          <Action
            onClick={draw}
            disabled={lunas < members.length || members.length < 2 || candidates.length === 0}
          >
            Mulai pengundian
          </Action>
        )}
      </Page>
    )
  }

  return (
        <Page title="Hasil Pemenang" subtitle={meetingMonth}>
      <h1>{round.paid_out_at ? 'Dana sudah disalurkan' : 'Pemenang arisan'}</h1>
      <Card dark>
        <span className="eyebrow">Pemenang periode ke-{round.number}</span>
        <h1>{nama(round.winner_id)}</h1>
        <div className="hero-amount">{rupiah(round.pot)}</div>
        <span className="muted">{lunas} anggota × {rupiah(group.amount)}</span>
      </Card>
      <Card>
        <h2>Hasil pengundian</h2>
        <Row label="Kelompok" value={group.name} />
        <Row label="Periode" value={meetingMonth} />
        <Row label="Tanggal undian" value={tanggal(round.meeting_date)} />
      </Card>
      <Card>
        <span className="badge lunas">Tersimpan</span>
        <h2>Rekening pemenang</h2>
        <Row label="Bank" value={winner?.bank_name || '-'} />
        <Row label="Rekening" value={winner?.bank_account || '-'} />
        <Row label="Status" value={round.paid_out_at ? 'Dana berhasil disalurkan' : 'Belum disalurkan'} />
        <p className="muted">Tercatat dalam history pemenang dan transaksi.</p>
      </Card>
            {!round.paid_out_at ? (
        <Action onClick={async () => { await rpc('mark_paid_out', { p_round: round.id }); await reload() }}>
          Sudah ditransfer, perbarui status
        </Action>
      ) : (
        <Link className="btn" to={`/pengurus/${id}/laporan`}>Export laporan</Link>
      )}
      {group.ended && <p className="ok">Arisan sudah selesai.</p>}
    </Page>
  )
}

export function Report() {
  const { id, data, error, reload } = useGroup()
  const nav = useNavigate()
  if (!data) return <Loading error={error} />
  const { group, round, rounds, members, payments, nama } = data
  const activeCount = members.filter((member) => member.status === 'aktif').length
  return (
    <Page title="Export Laporan">
      <h1>Laporan {group.name}</h1>
      <Card>
        <Row label="Iuran" value={rupiah(group.amount)} />
        <Row label="Anggota aktif" value={activeCount} />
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
        <thead><tr><th>Anggota</th><th>Keanggotaan</th><th>Status iuran</th></tr></thead>
        <tbody>
          {members.map((m) => (
            <tr key={m.user_id}>
              <td>{m.profiles.full_name}</td>
              <td>{m.status === 'aktif' ? 'Aktif' : 'Dikeluarkan'}</td>
              <td>{payments.find((p) => p.user_id === m.user_id)?.status || 'belum bayar'}</td>
            </tr>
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