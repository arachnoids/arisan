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