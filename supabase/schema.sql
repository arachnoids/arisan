
-- 1. TABEL
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  phone text not null,
  address text not null,
  bank_name text not null,
  bank_account text not null
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  amount integer not null check (amount > 0),
  period text not null check (period in ('Mingguan','Bulanan')),
  owner_id uuid not null references public.profiles(id),
  invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)),
  ended boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  status text not null default 'aktif' check (status in ('aktif','dikeluarkan')),
  joined_at timestamptz not null default now(),
  status text not null default 'aktif'
    check (status in ('aktif', 'dikeluarkan')),
  primary key (group_id, user_id)
);

create table public.rounds (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  number integer not null,
  due_date date not null,
  meeting_date date not null,
  meeting_time time not null default '15:00',
  location text not null default '',
  reminder_sent_at timestamptz,
  status text not null default 'berjalan' check (status in ('berjalan','diundi','selesai')),
  winner_id uuid references public.profiles(id),
  pot bigint,
  drawn_at timestamptz,
  paid_out_at timestamptz,
  unique (group_id, number)
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  proof_path text not null,
  status text not null default 'menunggu' check (status in ('menunggu','lunas','ditolak')),
  created_at timestamptz not null default now(),
  unique (round_id, user_id)
);

create table public.attendance (
  round_id uuid not null references public.rounds(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  primary key (round_id, user_id)
);

-- 2. FUNGSI BANTU
<<<<<<< HEAD
create function public.is_member(g uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists(select 1 from members where group_id = g and user_id = auth.uid() and status = 'aktif') $$;
=======

CREATE OR REPLACE FUNCTION public.is_member(g uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM members
    WHERE group_id = g
      AND user_id = auth.uid()
      AND status = 'aktif'
  );
$$;
>>>>>>> a892de7 (Update group membership and drawing logic)

create function public.is_owner(g uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists(select 1 from groups where id = g and owner_id = auth.uid()) $$;

create function public.round_group(r uuid) returns uuid
language sql stable security definer set search_path = public as
$$ select group_id from rounds where id = r $$;

<<<<<<< HEAD
create function public.shares_group(u uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists(select 1 from members a join members b using (group_id)
   where a.user_id = auth.uid() and a.status = 'aktif' and b.user_id = u) $$;
=======
CREATE OR REPLACE FUNCTION public.shares_group(u uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM members a
    JOIN members b USING (group_id)
    WHERE a.user_id = auth.uid()
      AND b.user_id = u
      AND a.status = 'aktif'
      AND b.status = 'aktif'
  );
$$;
>>>>>>> a892de7 (Update group membership and drawing logic)

-- 3. KEAMANAN (Row Level Security): data hanya terlihat oleh anggota grup
alter table public.profiles   enable row level security;
alter table public.groups     enable row level security;
alter table public.members    enable row level security;
alter table public.rounds     enable row level security;
alter table public.payments   enable row level security;
alter table public.attendance enable row level security;

create policy p_read   on public.profiles for select to authenticated using (id = auth.uid() or public.shares_group(id));
create policy p_insert on public.profiles for insert to authenticated with check (id = auth.uid());
create policy p_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy g_read on public.groups     for select to authenticated using (public.is_member(id));
create policy m_read on public.members    for select to authenticated using (public.is_member(group_id));
create policy r_read on public.rounds     for select to authenticated using (public.is_member(group_id));
create policy y_read on public.payments   for select to authenticated using (user_id = auth.uid() or public.is_owner(public.round_group(round_id)));
create policy a_read on public.attendance for select to authenticated using (public.is_member(public.round_group(round_id)));

grant usage on schema public to authenticated;
grant select on public.profiles, public.groups, public.members, public.rounds, public.payments, public.attendance to authenticated;
grant insert, update on public.profiles to authenticated;

-- 4. LOGIKA BISNIS (semua perubahan data arisan lewat fungsi ini)
create function public.create_group(p_name text, p_amount int, p_period text, p_date date)
returns uuid language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  if auth.uid() is null then raise exception 'Silakan login'; end if;
  insert into groups(name, amount, period, owner_id) values (p_name, p_amount, p_period, auth.uid()) returning id into g;
  insert into members(group_id, user_id) values (g, auth.uid());
  insert into rounds(group_id, number, due_date, meeting_date) values (g, 1, p_date - 2, p_date);
  return g;
end $$;

create function public.update_group(p_group uuid, p_name text, p_amount int, p_period text, p_date date)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_owner(p_group) then raise exception 'Hanya pengurus'; end if;
  if exists(select 1 from payments p join rounds r on r.id = p.round_id where r.group_id = p_group)
     and p_amount <> (select amount from groups where id = p_group) then
    raise exception 'Nominal tidak bisa diubah setelah ada pembayaran';
  end if;
  update groups set name = p_name, amount = p_amount, period = p_period where id = p_group;
  update rounds set meeting_date = p_date, due_date = p_date - 2 where group_id = p_group and status = 'berjalan';
end $$;

create function public.group_preview(p_code text)
returns table(id uuid, name text, amount int, period text, owner_name text)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, g.amount, g.period, p.full_name
  from groups g join profiles p on p.id = g.owner_id
  where g.invite_code = upper(p_code) and not g.ended
$$;

<<<<<<< HEAD
create function public.join_group(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  select id into g from groups where invite_code = upper(p_code) and not ended for update;
  if g is null then raise exception 'Kode undangan tidak valid'; end if;
  if exists(select 1 from members where group_id = g and user_id = auth.uid() and status = 'aktif') then return g; end if;
  if exists(select 1 from rounds where group_id = g and status <> 'berjalan') then
    raise exception 'Pengundian sudah dimulai, grup tidak menerima anggota baru';
  end if;
  insert into members(group_id, user_id, status) values (g, auth.uid(), 'aktif')
  on conflict (group_id, user_id) do update set status = 'aktif', joined_at = now();
  return g;
end $$;
=======
CREATE OR REPLACE FUNCTION public.join_group(p_code text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  g uuid;
  latest_status text;
BEGIN
  SELECT id INTO g
  FROM groups
  WHERE invite_code = upper(trim(p_code))
    AND NOT ended
  FOR UPDATE;

  IF g IS NULL THEN
    RAISE EXCEPTION 'Kode undangan tidak valid';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM members
    WHERE group_id = g
      AND user_id = auth.uid()
      AND status = 'aktif'
  ) THEN
    RETURN g;
  END IF;

  SELECT status INTO latest_status
  FROM rounds
  WHERE group_id = g
  ORDER BY number DESC
  LIMIT 1;

  IF latest_status IS NOT NULL AND latest_status <> 'berjalan' THEN
    RAISE EXCEPTION 'Periode saat ini tidak menerima anggota baru';
  END IF;

  INSERT INTO members (group_id, user_id, status)
  VALUES (g, auth.uid(), 'aktif')
  ON CONFLICT (group_id, user_id)
  DO UPDATE SET
    status = 'aktif',
    joined_at = now();

  RETURN g;
END;
$function$;

CREATE OR REPLACE FUNCTION public.remove_member(p_group uuid, p_user uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT is_owner(p_group) THEN
    RAISE EXCEPTION 'Hanya pengurus yang dapat mengeluarkan anggota';
  END IF;

  IF p_user = auth.uid() THEN
    RAISE EXCEPTION 'Pengurus tidak dapat mengeluarkan dirinya sendiri';
  END IF;

  UPDATE members
  SET status = 'dikeluarkan'
  WHERE group_id = p_group
    AND user_id = p_user
    AND status = 'aktif';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Anggota aktif tidak ditemukan';
  END IF;
END;
$function$;
>>>>>>> a892de7 (Update group membership and drawing logic)

create function public.remove_member(p_group uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(is_owner(p_group), false) then raise exception 'Hanya pengurus'; end if;
  if p_user = (select owner_id from groups where id = p_group) then
    raise exception 'Pengurus kelompok tidak dapat dikeluarkan';
  end if;
  update members set status = 'dikeluarkan'
  where group_id = p_group and user_id = p_user and status = 'aktif';
  if not found then raise exception 'Anggota aktif tidak ditemukan'; end if;
end $$;

create function public.set_meeting(p_round uuid, p_due date, p_date date, p_time time, p_location text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(is_owner(round_group(p_round)), false) then raise exception 'Hanya pengurus'; end if;
  update rounds set due_date = p_due, meeting_date = p_date, meeting_time = p_time, location = p_location
  where id = p_round and status = 'berjalan';
end $$;

create function public.send_reminder(p_round uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(is_owner(round_group(p_round)), false) then raise exception 'Hanya pengurus'; end if;
  update rounds set reminder_sent_at = now() where id = p_round;
end $$;

create function public.submit_payment(p_round uuid, p_path text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(is_member(round_group(p_round)), false) then raise exception 'Bukan anggota grup'; end if;
  if (select status from rounds where id = p_round) <> 'berjalan' then raise exception 'Periode sudah diundi'; end if;
  if p_path not like p_round::text || '/' || auth.uid()::text || '/%' then raise exception 'Lokasi bukti tidak valid'; end if;
  insert into payments(round_id, user_id, proof_path) values (p_round, auth.uid(), p_path)
  on conflict (round_id, user_id) do update
    set proof_path = excluded.proof_path, status = 'menunggu', created_at = now()
    where payments.status <> 'lunas';
end $$;

create function public.review_payment(p_payment uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare r uuid;
begin
  select round_id into r from payments where id = p_payment;
  if not coalesce(is_owner(round_group(r)), false) then raise exception 'Hanya pengurus'; end if;
  update payments set status = case when p_approve then 'lunas' else 'ditolak' end
  where id = p_payment and status = 'menunggu';
end $$;

create function public.confirm_attendance(p_round uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(is_member(round_group(p_round)), false) then raise exception 'Bukan anggota grup'; end if;
  insert into attendance(round_id, user_id) values (p_round, auth.uid()) on conflict do nothing;
end $$;

-- Undian dilakukan di server agar tidak bisa dicurangi dari browser
create function public.draw_winner(p_round uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare r rounds; w uuid; total int; paid int;
begin
  select * into r from rounds where id = p_round for update;
  if not coalesce(is_owner(r.group_id), false) then raise exception 'Hanya pengurus'; end if;
  if r.status <> 'berjalan' then raise exception 'Periode ini sudah diundi'; end if;
<<<<<<< HEAD
  select count(*) into total from members where group_id = r.group_id and status = 'aktif';
  select count(*) into paid from payments p join members m on m.user_id = p.user_id
  where p.round_id = p_round and p.status = 'lunas' and m.group_id = r.group_id and m.status = 'aktif';
  if total < 2 then raise exception 'Minimal 2 anggota'; end if;
  if paid < total then raise exception 'Belum semua anggota lunas (% dari %)', paid, total; end if;
  select m.user_id into w from members m
  where m.group_id = r.group_id and m.status = 'aktif'
    and not exists(select 1 from rounds x where x.group_id = r.group_id and x.winner_id = m.user_id)
  order by gen_random_uuid() limit 1;
=======
  select count(*) into total
    from members
    where group_id = r.group_id
      and status = 'aktif';

  select count(*) into paid
    from payments p
    join members m
      on m.user_id = p.user_id
     and m.group_id = r.group_id
    where p.round_id = p_round
      and p.status = 'lunas'
      and m.status = 'aktif';

  if total < 2 then raise exception 'Minimal 2 anggota'; end if;
  if paid < total then raise exception 'Belum semua anggota lunas (% dari %)', paid, total; end if;

  select m.user_id into w
    from members m
    where m.group_id = r.group_id
      and m.status = 'aktif'
      and not exists(
        select 1 from rounds x
        where x.group_id = r.group_id
          and x.winner_id = m.user_id
      )
    order by gen_random_uuid()
    limit 1;
>>>>>>> a892de7 (Update group membership and drawing logic)
  if w is null then raise exception 'Semua anggota sudah pernah menang'; end if;
  update rounds set winner_id = w, status = 'diundi', drawn_at = now(),
    pot = paid::bigint * (select amount from groups where id = r.group_id)
  where id = p_round;
  return w;
end $$;

create function public.mark_paid_out(p_round uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(is_owner(round_group(p_round)), false) then raise exception 'Hanya pengurus'; end if;
  update rounds set paid_out_at = now() where id = p_round and status = 'diundi';
end $$;

create function public.next_period(p_group uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r rounds; step interval;
begin
  if not is_owner(p_group) then raise exception 'Hanya pengurus'; end if;
  select * into r from rounds where group_id = p_group order by number desc limit 1 for update;
  if r.status <> 'diundi' or r.paid_out_at is null then raise exception 'Selesaikan undian dan penyaluran dana dulu'; end if;
<<<<<<< HEAD
  if (select count(*) from rounds where group_id = p_group and winner_id is not null)
     >= (select count(*) from members where group_id = p_group and status = 'aktif') then
=======
  if not exists (
    select 1
    from members m
    where m.group_id = p_group
      and m.status = 'aktif'
      and not exists (
        select 1
        from rounds x
        where x.group_id = p_group
          and x.winner_id = m.user_id
      )
  ) then
>>>>>>> a892de7 (Update group membership and drawing logic)
    raise exception 'Semua anggota sudah menang. Akhiri arisan.';
  end if;
  select case period when 'Mingguan' then interval '7 days' else interval '1 month' end into step from groups where id = p_group;
  update rounds set status = 'selesai' where id = r.id;
  insert into rounds(group_id, number, due_date, meeting_date, meeting_time, location)
  values (p_group, r.number + 1, (r.due_date + step)::date, (r.meeting_date + step)::date, r.meeting_time, r.location);
end $$;

create function public.end_arisan(p_group uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_owner(p_group) then raise exception 'Hanya pengurus'; end if;
  if exists(select 1 from rounds where group_id = p_group and status <> 'selesai'
            and (status <> 'diundi' or paid_out_at is null)) then
    raise exception 'Selesaikan undian dan penyaluran dana dulu';
  end if;
  update rounds set status = 'selesai' where group_id = p_group;
  update groups set ended = true where id = p_group;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;

-- 5. STORAGE: bukti transfer (privat, maks 5 MB, JPG/PNG)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bukti', 'bukti', false, 5242880, array['image/jpeg','image/png']);

-- path file: <round_id>/<user_id>/<nama_file>
create policy bukti_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'bukti'
  and (storage.foldername(name))[2] = auth.uid()::text
  and public.is_member(public.round_group(((storage.foldername(name))[1])::uuid))
);
create policy bukti_read on storage.objects for select to authenticated using (
  bucket_id = 'bukti' and (
    (storage.foldername(name))[2] = auth.uid()::text
    or public.is_owner(public.round_group(((storage.foldername(name))[1])::uuid))
  )
);
