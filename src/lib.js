import { createClient } from '@supabase/supabase-js'
import { useCallback, useEffect, useState } from 'react'

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
)

export const rupiah = (n) => 'Rp' + Number(n || 0).toLocaleString('id-ID')
export const tanggal = (d) =>
  d ? new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-'

// lempar error Supabase supaya bisa ditampilkan
export async function must(query) {
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return data
}
export const rpc = (name, args) => must(supabase.rpc(name, args))

// ambil data, lalu segarkan tiap 5 detik agar perubahan antar-HP terlihat saat demo
export function useLoad(fn, deps) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const reload = useCallback(async () => {
    try { setData(await fn()); setError('') } catch (e) { setError(e.message) }
  }, deps)
  useEffect(() => {
    setData(null)
    reload()
    const t = setInterval(reload, 5000)
    return () => clearInterval(t)
  }, [reload])
  return { data, error, reload }
}

export async function loadGroup(id) {
  const group = await must(supabase.from('groups').select('*').eq('id', id).single())
  const members = await must(
  supabase.from('members')
    .select('user_id, status, joined_at, profiles(*)')
    .eq('group_id', id)
    .order('joined_at')
  )
  const rounds = await must(supabase.from('rounds').select('*').eq('group_id', id).order('number', { ascending: false }))
  const round = rounds[0]
  const payments = await must(supabase.from('payments').select('*').eq('round_id', round.id))
  const attendance = await must(supabase.from('attendance').select('user_id').eq('round_id', round.id))
  const nama = (uid) => members.find((m) => m.user_id === uid)?.profiles.full_name ?? '-'
  return { group, members, rounds, round, payments, attendance, nama }
}
