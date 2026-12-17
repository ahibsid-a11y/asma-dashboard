import { assessmentPatch, mutabaahAssessment, type MutabaahAssessment } from "./mutabaah-assessment";
import { mutabaahCellKey } from "./mutabaah-excel";

/** Rencana perubahan hanya untuk santri dan rentang yang dipilih; tanpa menyentuh catatan. */
export function planMutabaahRange(input: {
  studentId: string;
  month: string;
  activityIds: string[];
  start: number;
  end: number;
  lastFillableDay: number;
  state: MutabaahAssessment;
  overwrite: boolean;
  cells: Record<string, { s?: boolean; a?: string | null; n?: string | null }>;
}) {
  if (!input.studentId || input.activityIds.length === 0) throw new Error("Pilih minimal satu kegiatan.");
  if (!Number.isInteger(input.start) || !Number.isInteger(input.end) || input.start < 1 || input.end < input.start || input.end > input.lastFillableDay) {
    throw new Error("Pilih rentang tanggal yang valid dan sudah tiba dalam bulan ini.");
  }
  const updates = [];
  let protectedCount = 0;
  let replacedCount = 0;
  for (const activityId of new Set(input.activityIds)) {
    for (let day = input.start; day <= input.end; day++) {
      const cell = input.cells[mutabaahCellKey(input.studentId, activityId, day)];
      const previous = mutabaahAssessment({ status: cell?.s, assessment_status: cell?.a });
      if (previous === input.state) continue;
      if (previous !== "unassessed") {
        if (!input.overwrite) { protectedCount++; continue; }
        replacedCount++;
      }
      updates.push({ student_id: input.studentId, activity_id: activityId, date: `${input.month}-${String(day).padStart(2, "0")}`, ...assessmentPatch(input.state) });
    }
  }
  return { updates, protectedCount, replacedCount };
}