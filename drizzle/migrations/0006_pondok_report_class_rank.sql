CREATE OR REPLACE FUNCTION public.get_pondok_report_rank(_student_id uuid, _semester text, _academic_year text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $function$
DECLARE
  student_class text;
  result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Silakan masuk terlebih dahulu'; END IF;
  IF NOT (auth.uid() = _student_id OR public.is_member_admin(auth.uid()) OR public.can_manage_attendance(auth.uid(), _student_id)) THEN
    RAISE EXCEPTION 'Anda tidak berwenang melihat rapor murid ini';
  END IF;
  IF _semester NOT IN ('1','2') OR _academic_year !~ '^\d{4}/\d{4}$' THEN RAISE EXCEPTION 'Periode rapor tidak valid'; END IF;
  SELECT class INTO student_class FROM public.profiles WHERE id = _student_id AND account_type = 'santri';
  IF student_class IS NULL OR trim(student_class) = '' THEN
    RETURN jsonb_build_object('rank',NULL,'total',NULL,'status','no_subjects');
  END IF;
  WITH assigned AS (
    SELECT DISTINCT a.id::text AS subject_id
    FROM public.academic_subjects a JOIN public.class_subject_assignments c ON c.subject_id = a.id::text
    WHERE a.is_active AND a."group" IN ('Umum','Diniyyah','Bahasa Arab','Muatan Lokal')
      AND c.academic_year = _academic_year
      AND lower(regexp_replace(trim(c.class_name), '^kelas\s*', '', 'i')) = lower(regexp_replace(trim(student_class), '^kelas\s*', '', 'i'))
  ), classmates AS (
    SELECT p.id FROM public.profiles p WHERE p.account_type='santri'
      AND (p.status='Aktif' OR p.id=_student_id)
      AND lower(regexp_replace(trim(p.class), '^kelas\s*', '', 'i')) = lower(regexp_replace(trim(student_class), '^kelas\s*', '', 'i'))
  ), totals AS (
    SELECT p.id, count(s.final_score) AS scored, sum(s.final_score) AS total
    FROM classmates p CROSS JOIN assigned a
    LEFT JOIN public.student_subject_summaries s ON s.student_id=p.id AND s.subject_id=a.subject_id
      AND s.semester=_semester AND s.academic_year=_academic_year
    GROUP BY p.id
  ), ranked AS (
    SELECT id,total,rank() OVER (ORDER BY total DESC) AS position FROM totals
    WHERE scored=(SELECT count(*) FROM assigned)
  )
  SELECT jsonb_build_object(
    'total',CASE WHEN t.scored=(SELECT count(*) FROM assigned) THEN t.total ELSE NULL END,
    'rank',CASE WHEN NOT EXISTS(SELECT 1 FROM totals WHERE scored < (SELECT count(*) FROM assigned)) AND r.position<=10 THEN r.position ELSE NULL END,
    'status',CASE WHEN NOT EXISTS(SELECT 1 FROM assigned) THEN 'no_subjects'
      WHEN EXISTS(SELECT 1 FROM totals WHERE scored < (SELECT count(*) FROM assigned)) THEN 'incomplete' ELSE 'ready' END
  ) INTO result FROM totals t LEFT JOIN ranked r ON r.id=t.id WHERE t.id=_student_id;
  RETURN coalesce(result,jsonb_build_object('rank',NULL,'total',NULL,'status','no_subjects'));
END;
$function$;
REVOKE ALL ON FUNCTION public.get_pondok_report_rank(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_pondok_report_rank(uuid,text,text) TO authenticated;
COMMENT ON FUNCTION public.get_pondok_report_rank(uuid,text,text) IS 'Only the authorized student report total and top-ten class rank; no peer identities or grades. Missing final scores postpone ranking, genuine zero scores are counted, ties use competition rank.';