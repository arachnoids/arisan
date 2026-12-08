
-- 1. MEMBERSHIP STATUS
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'aktif'
  CHECK (status IN ('aktif', 'dikeluarkan'));


-- 2. IS MEMBER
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
  )
$$;


-- 3. SHARES GROUP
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
      AND a.status = 'aktif'
      AND b.user_id = u
      AND b.status = 'aktif'
  )
$$;


-- 4. MEMBERS POLICY
DROP POLICY IF EXISTS m_read ON public.members;

CREATE POLICY m_read ON public.members
  FOR SELECT TO authenticated
  USING (public.is_member(group_id));


-- 5. JOIN GROUP
CREATE OR REPLACE FUNCTION public.join_group(p_code text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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


-- 6. REMOVE MEMBER
CREATE OR REPLACE FUNCTION public.remove_member(p_group uuid, p_user uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF NOT coalesce(public.is_owner(p_group), false) THEN
    RAISE EXCEPTION 'Hanya pengurus yang dapat mengeluarkan anggota';
  END IF;

  IF p_user = auth.uid()
     OR p_user = (SELECT owner_id FROM groups WHERE id = p_group) THEN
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

GRANT EXECUTE ON FUNCTION public.remove_member(uuid, uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.remove_member(uuid, uuid) FROM PUBLIC, anon;


-- 7. DRAW WINNER
CREATE OR REPLACE FUNCTION public.draw_winner(p_round uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  r rounds;
  w uuid;
  total int;
  paid int;
BEGIN
  SELECT * INTO r
  FROM rounds
  WHERE id = p_round
  FOR UPDATE;

  IF NOT coalesce(is_owner(r.group_id), false) THEN
    RAISE EXCEPTION 'Hanya pengurus';
  END IF;

  IF r.status <> 'berjalan' THEN
    RAISE EXCEPTION 'Periode ini sudah diundi';
  END IF;

  SELECT count(*) INTO total
  FROM members
  WHERE group_id = r.group_id
    AND status = 'aktif';

  SELECT count(*) INTO paid
  FROM payments p
  JOIN members m
    ON m.user_id = p.user_id
   AND m.group_id = r.group_id
  WHERE p.round_id = p_round
    AND p.status = 'lunas'
    AND m.status = 'aktif';

  IF total < 2 THEN
    RAISE EXCEPTION 'Minimal 2 anggota';
  END IF;

  IF paid < total THEN
    RAISE EXCEPTION 'Belum semua anggota lunas (% dari %)', paid, total;
  END IF;

  SELECT m.user_id INTO w
  FROM members m
  WHERE m.group_id = r.group_id
    AND m.status = 'aktif'
    AND NOT EXISTS (
      SELECT 1
      FROM rounds x
      WHERE x.group_id = r.group_id
        AND x.winner_id = m.user_id
    )
  ORDER BY gen_random_uuid()
  LIMIT 1;

  IF w IS NULL THEN
    RAISE EXCEPTION 'Semua anggota sudah pernah menang';
  END IF;

  UPDATE rounds
  SET winner_id = w,
      status = 'diundi',
      drawn_at = now(),
      pot = paid::bigint * (
        SELECT amount
        FROM groups
        WHERE id = r.group_id
      )
  WHERE id = p_round;

  RETURN w;
END;
$function$;


-- 8. NEXT PERIOD
CREATE OR REPLACE FUNCTION public.next_period(p_group uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  r rounds;
  step interval;
BEGIN
  IF NOT is_owner(p_group) THEN
    RAISE EXCEPTION 'Hanya pengurus';
  END IF;

  SELECT * INTO r
  FROM rounds
  WHERE group_id = p_group
  ORDER BY number DESC
  LIMIT 1
  FOR UPDATE;

  IF r.status <> 'diundi' OR r.paid_out_at IS NULL THEN
    RAISE EXCEPTION 'Selesaikan undian dan penyaluran dana dulu';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM members m
    WHERE m.group_id = p_group
      AND m.status = 'aktif'
      AND NOT EXISTS (
        SELECT 1
        FROM rounds x
        WHERE x.group_id = p_group
          AND x.winner_id = m.user_id
      )
  ) THEN
    RAISE EXCEPTION 'Semua anggota sudah menang. Akhiri arisan.';
  END IF;

  SELECT CASE period
    WHEN 'Mingguan' THEN interval '7 days'
    ELSE interval '1 month'
  END
  INTO step
  FROM groups
  WHERE id = p_group;

  UPDATE rounds
  SET status = 'selesai'
  WHERE id = r.id;

  INSERT INTO rounds (
    group_id, number, due_date, meeting_date, meeting_time, location
  )
  VALUES (
    p_group,
    r.number + 1,
    (r.due_date + step)::date,
    (r.meeting_date + step)::date,
    r.meeting_time,
    r.location
  );
END;
$function$;
