CREATE OR REPLACE FUNCTION public.can_manage_attendance(_actor uuid, _target uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.profiles; t public.profiles;
BEGIN
  IF _actor IS NULL OR _target IS NULL THEN RETURN false; END IF;
  IF public.is_attendance_overseer(_actor) THEN RETURN true; END IF;
  SELECT * INTO a FROM public.profiles WHERE id = _actor;
  SELECT * INTO t FROM public.profiles WHERE id = _target;
  IF a.id IS NULL OR t.id IS NULL THEN RETURN false; END IF;
  IF t.class IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.classes c
    WHERE c.homeroom_teacher_id = _actor AND c.name = t.class
  ) THEN
    RETURN true;
  END IF;
  RETURN CASE a.account_type
    WHEN 'musyrif_asrama' THEN a.dorm IS NOT NULL AND t.dorm = a.dorm
    WHEN 'musyrif_halaqoh' THEN a.halaqoh IS NOT NULL AND t.halaqoh = a.halaqoh
    WHEN 'wali_kelas' THEN a.class IS NOT NULL AND t.class = a.class
    WHEN 'guru_mapel' THEN a.class IS NOT NULL AND t.class = a.class
    WHEN 'tendik' THEN t.account_type IN ('tendik','kepala_rt_sarpras')
    ELSE false
  END;
END;
$$;