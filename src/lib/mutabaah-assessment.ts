/** Status eksplisit. Baris lama tanpa centang dihitung tidak diikuti (keputusan pemilik); sel tanpa catatan belum dinilai. */
export const MUTABAAH_ASSESSMENTS = ["completed", "missed", "not_held", "excused", "unassessed"] as const;
export type MutabaahAssessment = (typeof MUTABAAH_ASSESSMENTS)[number];
export const ASSESSMENT_LABELS: Record<MutabaahAssessment, string> = {
  completed: "Diikuti", missed: "Tidak diikuti", not_held: "Tidak ada kegiatan",
  excused: "Sakit / Izin / Uzur", unassessed: "Belum dinilai",
};
export function mutabaahAssessment(row?: { status?: boolean | undefined; assessment_status?: string | null | undefined }): MutabaahAssessment {
  const explicit = row?.assessment_status;
  if (MUTABAAH_ASSESSMENTS.some((s) => s === explicit)) return explicit as MutabaahAssessment;
  if (row?.status) return "completed";
  return row?.status === false ? "missed" : "unassessed";
}
/** Baris lama tanpa centang dan tanpa status eksplisit: belum pernah dinilai dengan sengaja. */
export function isLegacyBlank(row?: { status?: boolean | undefined; assessment_status?: string | null | undefined }) {
  return row?.status === false && !MUTABAAH_ASSESSMENTS.some((s) => s === row?.assessment_status);
}
export function summarizeMutabaah(rows: Iterable<{ status?: boolean | undefined; assessment_status?: string | null | undefined }>) {
  let completed = 0, expected = 0, excluded = 0, unassessed = 0;
  for (const row of rows) {
    const state = mutabaahAssessment(row);
    if (state === "completed" || state === "missed") {
      expected++;
      if (state === "completed") completed++;
    } else if (state === "unassessed") unassessed++;
    else excluded++;
  }
  return { completed, expected, excluded, unassessed, percentage: expected ? Math.round(completed / expected * 100) : null };
}
export function assessmentPatch(state: MutabaahAssessment) {
  // Pengecualian tidak menimpa centang lama; penilaian eksplisit menjadi acuan.
  return { assessment_status: state, ...(state === "completed" || state === "missed" ? { status: state === "completed" } : {}) };
}
