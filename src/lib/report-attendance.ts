export type ReportAttendanceField = "sakit" | "izin" | "alpa";

export type ReportAttendanceCounts = Record<ReportAttendanceField, number | null>;

/**
 * Rekap manual adalah satu-satunya sumber resmi rapor.
 * Nilai null berarti wali kelas belum mengisi; nol adalah data yang valid.
 */
export function officialReportAttendance(
  row?: Partial<ReportAttendanceCounts> | null,
): ReportAttendanceCounts {
  return {
    sakit: row?.sakit ?? null,
    izin: row?.izin ?? null,
    alpa: row?.alpa ?? null,
  };
}

/** Undefined berarti input tidak valid dan tidak boleh dikirim ke server. */
export function parseReportAttendanceInput(raw: string): number | null | undefined {
  const value = raw.trim();
  if (!value) return null;
  if (!/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed > 366) return undefined;
  return parsed;
}

export function isReportAttendanceComplete(value?: Partial<ReportAttendanceCounts> | null) {
  return value?.sakit != null && value?.izin != null && value?.alpa != null;
}

export function formatReportAttendanceValue(value: number | null | undefined) {
  return value == null ? "Belum diisi" : `${value} hari`;
}

export const HOMEROOM_NOTE_MAX_LENGTH = 2000;

/** Catatan kosong tidak diisi dengan kalimat contoh atau catatan murid lain. */
export function normalizeHomeroomNote(value: string | null | undefined): string | null {
  const note = value?.trim() ?? "";
  return note || null;
}

export function formatHomeroomNote(value: string | null | undefined): string {
  return normalizeHomeroomNote(value) ?? "Belum ada catatan wali kelas.";
}
