CREATE OR REPLACE FUNCTION public.is_attendance_overseer(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id
      AND role IN ('super_admin','mudir','kepala_sekolah','kepala_tu','waka_kurikulum','kabid_kesantrian')
  ) OR EXISTS (
    SELECT 1 FROM public.profile_positions
    WHERE user_id = _user_id
      AND position IN ('super_admin','mudir','kepala_sekolah','kepala_tu','waka_kurikulum','kabid_kesantrian')
  )
$$;

REVOKE EXECUTE ON FUNCTION public.is_attendance_overseer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_attendance_overseer(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Students and authorized staff read report attendance" ON public.report_attendance_summaries;
CREATE POLICY "Students and authorized staff read report attendance"
  ON public.report_attendance_summaries FOR SELECT TO authenticated
  USING (
    auth.uid() = student_id
    OR public.can_manage_report_attendance(auth.uid(), class_name)
    OR public.is_attendance_overseer(auth.uid())
  );