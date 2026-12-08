ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'aktif'
  CHECK (status IN ('aktif', 'dikeluarkan'));

CREATE OR REPLACE FUNCTION public.is_member(g uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT EXISTS (
  SELECT 1 FROM members
  WHERE group_id = g AND user_id = auth.uid() AND status = 'aktif'
) $$;

CREATE OR REPLACE FUNCTION public.shares_group(u uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT EXISTS (
  SELECT 1 FROM members a
  JOIN members b USING (group_id)
  WHERE a.user_id = auth.uid() AND a.status = 'aktif'
    AND b.user_id = u
) $$;

DROP POLICY IF EXISTS m_read ON public.members;
CREATE POLICY m_read ON public.members
  FOR SELECT TO authenticated USING (public.is_member(group_id));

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

  -- Jika sudah menjadi anggota aktif, tidak perlu bergabung ulang
  IF EXISTS (
    SELECT 1
    FROM members
    WHERE group_id = g
      AND user_id = auth.uid()
      AND status = 'aktif'
  ) THEN
    RETURN g;
  END IF;

  -- Periksa hanya periode terakhir
  SELECT status INTO latest_status
  FROM rounds
  WHERE group_id = g
  ORDER BY number DESC
  LIMIT 1;

  IF latest_status IS NOT NULL AND latest_status <> 'berjalan' THEN
    RAISE EXCEPTION 'Periode saat ini tidak menerima anggota baru';
  END IF;

  -- Tambahkan anggota atau aktifkan kembali anggota yang dikeluarkan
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
  IF NOT coalesce(public.is_owner(p_group), false) THEN
    RAISE EXCEPTION 'Hanya pengurus';
  END IF;
  IF p_user = (SELECT owner_id FROM groups WHERE id = p_group) THEN
    RAISE EXCEPTION 'Pengurus kelompok tidak dapat dikeluarkan';
  END IF;
  UPDATE members
  SET status = 'dikeluarkan'
  WHERE group_id = p_group AND user_id = p_user AND status = 'aktif';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Anggota aktif tidak ditemukan';
  END IF;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.remove_member(uuid, uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.remove_member(uuid, uuid) FROM PUBLIC, anon;