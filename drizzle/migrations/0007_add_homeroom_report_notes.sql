ALTER TABLE public.report_attendance_summaries
  ADD COLUMN homeroom_note text;

COMMENT ON COLUMN public.report_attendance_summaries.homeroom_note IS 'Catatan wali kelas per murid dan periode rapor; NULL berarti belum ada catatan.';