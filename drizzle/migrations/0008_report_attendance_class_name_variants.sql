CREATE OR REPLACE FUNCTION public.normalize_class_name(_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  SELECT lower(btrim(regexp_replace(btrim(coalesce(_name, '')), '^kelas\s*', '', 'i')));
$$;

CREATE OR REPLACE FUNCTION public.can_manage_report_attendance(_actor uuid, _class_name text)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT public.normalize_class_name(_class_name) <> '' AND EXISTS (
    SELECT 1
    FROM public.classes c
    WHERE public.normalize_class_name(c.name) = public.normalize_class_name(_class_name)
      AND (
        c.homeroom_teacher_id = _actor
        OR EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = _actor
            AND ur.role IN ('super_admin', 'mudir', 'kepala_sekolah')
        )
        OR EXISTS (
          SELECT 1 FROM public.profile_positions pp
          WHERE pp.user_id = _actor
            AND pp.position IN ('super_admin', 'mudir', 'kepala_sekolah')
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_write_report_attendance(_actor uuid, _student_id uuid, _class_name text)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT public.can_manage_report_attendance(_actor, _class_name)
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = _student_id
        AND public.normalize_class_name(p.class) = public.normalize_class_name(_class_name)
        AND p.account_type = 'santri'
    );
$$;