import { useParams } from 'react-router-dom'
import { loadGroup, rupiah, tanggal, useLoad } from '../lib.js'
import { Card, Loading, Page, Row } from '../ui.jsx'

export default function History() {
  const { id } = useParams()
  const { data, error } = useLoad(() => loadGroup(id), [id])
  if (!data) return <Loading error={error} />
  return (
    <Page title="Riwayat Arisan">
      <h1>{data.group.name}</h1>
      {data.rounds.map((r) => (
        <Card key={r.id}>
          <h2>Periode {r.number} · {tanggal(r.meeting_date)}</h2>
          <Row label="Pemenang" value={r.winner_id ? data.nama(r.winner_id) : 'Belum diundi'} />
          <Row label="Dana" value={r.pot ? rupiah(r.pot) : '-'} />
          <Row label="Penyaluran" value={r.paid_out_at ? tanggal(r.paid_out_at) : 'Belum'} />
        </Card>
      ))}
    </Page>
  )
}
