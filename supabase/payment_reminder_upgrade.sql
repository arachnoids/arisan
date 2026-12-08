alter table public.payments
  add column if not exists rejection_note text,
  add column if not exists reviewed_at timestamptz;

drop function if exists public.review_payment(uuid, boolean);
create or replace function public.review_payment(
  p_payment uuid,
  p_approve boolean,
  p_note text default null
)
returns void language plpgsql security definer set search_path = public as $$
declare r uuid;
begin
  select round_id into r from payments where id = p_payment;
  if not coalesce(is_owner(round_group(r)), false) then
    raise exception 'Hanya pengurus';
  end if;

  update payments
  set
    status = case when p_approve then 'lunas' else 'ditolak' end,
    rejection_note = case when p_approve then null else nullif(trim(p_note), '') end,
    reviewed_at = now()
  where id = p_payment and status = 'menunggu';
end $$;

grant execute on function public.review_payment(uuid, boolean, text) to authenticated;

create or replace function public.get_unpaid_members(p_round uuid)
returns table(
  user_id uuid,
  full_name text,
  phone text,
  payment_status text,
  days_until_due int
)
language sql stable security definer set search_path = public as $$
  select
    m.user_id,
    pr.full_name,
    pr.phone,
    coalesce(py.status, 'belum_bayar') as payment_status,
    (r.due_date - current_date)::int as days_until_due
  from rounds r
  join members m on m.group_id = r.group_id
  join profiles pr on pr.id = m.user_id
  left join payments py on py.round_id = r.id and py.user_id = m.user_id
  where r.id = p_round
    and public.is_member(r.group_id)
    and m.status = 'aktif'
    and coalesce(py.status, 'belum_bayar') <> 'lunas'
  order by pr.full_name
$$;

grant execute on function public.get_unpaid_members(uuid) to authenticated;