CREATE TABLE public.report_attendance_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  class_name text NOT NULL,
  academic_year text NOT NULL,
  semester text NOT NULL,
  sakit integer,
  izin integer,
  alpa integer,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT report_attendance_summaries_period_unique UNIQUE (student_id, academic_year, semester),
  CONSTRAINT report_attendance_summaries_semester_check CHECK (semester IN ('1', '2')),
  CONSTRAINT report_attendance_summaries_sakit_check CHECK (sakit IS NULL OR sakit >= 0),
  CONSTRAINT report_attendance_summaries_izin_check CHECK (izin IS NULL OR izin >= 0),
  CONSTRAINT report_attendance_summaries_alpa_check CHECK (alpa IS NULL OR alpa >= 0)
);

GRANT SELECT, INSERT, UPDATE ON public.report_attendance_summaries TO authenticated;
GRANT ALL ON public.report_attendance_summaries TO service_role;

ALTER TABLE public.report_attendance_summaries ENABLE ROW LEVEL SECURITY;

CREATE INDEX report_attendance_summaries_class_period_idx
  ON public.report_attendance_summaries (class_name, academic_year, semester);

CREATE OR REPLACE FUNCTION public.can_manage_report_attendance(_actor uuid, _class_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.classes c
    WHERE c.name = _class_name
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
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.can_manage_report_attendance(_actor, _class_name)
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = _student_id
        AND p.class = _class_name
        AND p.account_type = 'santri'
    );
$$;

REVOKE EXECUTE ON FUNCTION public.can_manage_report_attendance(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.can_write_report_attendance(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_report_attendance(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_write_report_attendance(uuid, uuid, text) TO authenticated, service_role;

CREATE POLICY "Students and authorized staff read report attendance"
  ON public.report_attendance_summaries FOR SELECT TO authenticated
  USING (
    auth.uid() = student_id
    OR public.can_manage_report_attendance(auth.uid(), class_name)
  );

CREATE POLICY "Authorized staff insert report attendance"
  ON public.report_attendance_summaries FOR INSERT TO authenticated
  WITH CHECK (
    updated_by = auth.uid()
    AND public.can_write_report_attendance(auth.uid(), student_id, class_name)
  );

CREATE POLICY "Authorized staff update report attendance"
  ON public.report_attendance_summaries FOR UPDATE TO authenticated
  USING (public.can_write_report_attendance(auth.uid(), student_id, class_name))
  WITH CHECK (
    updated_by = auth.uid()
    AND public.can_write_report_attendance(auth.uid(), student_id, class_name)
  );

CREATE TRIGGER update_report_attendance_summaries_updated_at
  BEFORE UPDATE ON public.report_attendance_summaries
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

COMMENT ON TABLE public.report_attendance_summaries IS 'Rekap manual resmi Sakit, Izin, dan Alfa untuk rapor; presensi digital tidak digabungkan.';
COMMENT ON COLUMN public.report_attendance_summaries.sakit IS 'Jumlah hari sakit; NULL berarti belum diisi, nol berarti memang nol hari.';
COMMENT ON COLUMN public.report_attendance_summaries.izin IS 'Jumlah hari izin; NULL berarti belum diisi, nol berarti memang nol hari.';
COMMENT ON COLUMN public.report_attendance_summaries.alpa IS 'Jumlah hari tanpa keterangan; NULL berarti belum diisi, nol berarti memang nol hari.';