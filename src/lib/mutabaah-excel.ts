import * as XLSX from "xlsx";
import { assessmentPatch, mutabaahAssessment, type MutabaahAssessment } from "./mutabaah-assessment";

/**
 * Ekspor/impor Mutaba'ah bulanan via Excel: satu berkas per bulan, satu lembar per santri.
 * Impor HANYA mengubah sel yang diisi: "v" = terlaksana, "-" = tidak terlaksana.
 * Sel kosong tidak pernah menghapus centang yang sudah tersimpan.
 */

export interface MutabaahExcelStudent {
  id: string;
  name: string;
  nis_nip: string | null;
}

export interface MutabaahExcelActivity {
  id: string;
  title: string;
}

export type MutabaahCells = Record<string, { s: boolean; n: string | null; a?: string | null }>;
export type MutabaahSheet = { name: string; rows: unknown[][] };

export interface MutabaahCellChange {
  student_id: string;
  activity_id: string;
  date: string;
  status?: boolean;
  assessment_status?: MutabaahAssessment;
}

export const mutabaahCellKey = (studentId: string, activityId: string, day: number) =>
  `${studentId}|${activityId}|${day}`;

export function daysInMonthOf(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(y ?? 0, m ?? 1, 0).getDate();
}

const pad = (n: number) => String(n).padStart(2, "0");
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const norm = (v: unknown) => str(v).toLowerCase().replace(/\s+/g, " ");

const TRUE_MARKS = new Set(["v", "✓", "✔", "1", "ya", "y", "true"]);
const FALSE_MARKS = new Set(["-", "0", "tidak", "false"]);

export function buildMutabaahSheets(
  month: string,
  students: MutabaahExcelStudent[],
  activities: MutabaahExcelActivity[],
  cells: MutabaahCells,
): MutabaahSheet[] {
  const days = daysInMonthOf(month);
  const used = new Set<string>();
  return students.map((s, idx) => {
    const base = `${idx + 1}. ${s.name}`.replace(/[\\/?*[\]:]/g, " ").slice(0, 31).trim();
    let name = base;
    for (let i = 2; used.has(name); i++) name = `${base.slice(0, 28)} ${i}`;
    used.add(name);
    const rows: unknown[][] = [
      ["Nama", s.name],
      ["NISN/NIS", s.nis_nip ?? ""],
      ["Bulan", month],
      ["Kode", s.id],
      [],
      ["Kegiatan", ...Array.from({ length: days }, (_, i) => i + 1)],
      ...activities.map((a) => [
        a.title,
        ...Array.from({ length: days }, (_, i) => {
          const cell = cells[mutabaahCellKey(s.id, a.id, i + 1)];
          const state = mutabaahAssessment({ status: cell?.s, assessment_status: cell?.a });
          return state === "completed" ? "v" : state === "missed" ? "-" : state === "not_held" ? "T" : state === "excused" ? "U" : "";
        }),
      ]),
    ];
    return { name, rows };
  });
}

export function downloadMutabaahExcel(
  month: string,
  dorm: string,
  students: MutabaahExcelStudent[],
  activities: MutabaahExcelActivity[],
  cells: MutabaahCells,
) {
  const book = XLSX.utils.book_new();
  const guide = XLSX.utils.aoa_to_sheet([
    ["Petunjuk pengisian Mutaba'ah"],
    ["Asrama", dorm],
    ["Bulan", month],
    [""],
    ["1.", 'Setiap santri memiliki satu lembar. Isi "v" pada tanggal kegiatan yang terlaksana.'],
    ["2.", 'Isi "-" = tidak diikuti, "T" = tidak ada kegiatan, "U" = sakit/izin/uzur, "?" = belum dinilai. T/U/? tidak mengurangi nilai.'],
    ["3.", "Sel yang dibiarkan kosong TIDAK mengubah data yang sudah tersimpan."],
    ["4.", "Jangan mengubah baris Nama, NISN/NIS, Bulan, Kode, dan nama kegiatan."],
    ["5.", "Simpan tetap berformat .xlsx lalu unggah lewat tombol Impor Excel pada bulan yang sama."],
  ]);
  guide["!cols"] = [{ wch: 10 }, { wch: 90 }];
  XLSX.utils.book_append_sheet(book, guide, "Petunjuk");
  for (const sheet of buildMutabaahSheets(month, students, activities, cells)) {
    const ws = XLSX.utils.aoa_to_sheet(sheet.rows);
    ws["!cols"] = [{ wch: 34 }, ...Array.from({ length: 31 }, () => ({ wch: 4 }))];
    XLSX.utils.book_append_sheet(book, ws, sheet.name);
  }
  const safeDorm = dorm.replace(/[^a-zA-Z0-9]+/g, "-") || "asrama";
  XLSX.writeFile(book, `mutabaah-${safeDorm}-${month}.xlsx`);
}

export async function readMutabaahWorkbook(file: File): Promise<MutabaahSheet[]> {
  const book = XLSX.read(await file.arrayBuffer(), { type: "array" });
  return book.SheetNames.map((name) => {
    const ws = book.Sheets[name];
    return {
      name,
      rows: ws ? (XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" }) as unknown[][]) : [],
    };
  });
}

export interface MutabaahImportResult {
  changes: MutabaahCellChange[];
  perStudent: { studentId: string; name: string; checked: number; unchecked: number; excluded?: number }[];
  warnings: string[];
}

export function parseMutabaahSheets(
  sheets: MutabaahSheet[],
  ctx: {
    month: string;
    students: MutabaahExcelStudent[];
    activities: MutabaahExcelActivity[];
    cells: MutabaahCells;
  },
): MutabaahImportResult {
  const days = daysInMonthOf(ctx.month);
  const result: MutabaahImportResult = { changes: [], perStudent: [], warnings: [] };
  const activityByTitle = new Map<string, MutabaahExcelActivity>();
  for (const a of ctx.activities) if (!activityByTitle.has(norm(a.title))) activityByTitle.set(norm(a.title), a);
  const seenStudents = new Set<string>();
  let unknownMarks = 0;

  for (const sheet of sheets) {
    const headerIdx = sheet.rows.findIndex((r) => norm(r[0]) === "kegiatan");
    if (headerIdx < 0) continue; // lembar petunjuk atau lembar lain
    const meta = new Map<string, string>();
    for (const r of sheet.rows.slice(0, headerIdx)) meta.set(norm(r[0]), str(r[1]));

    const sheetMonth = meta.get("bulan") ?? "";
    if (sheetMonth !== ctx.month) {
      result.warnings.push(`Lembar "${sheet.name}" dilewati: bulan pada berkas (${sheetMonth || "kosong"}) berbeda dengan bulan yang dibuka.`);
      continue;
    }
    const code = meta.get("kode") ?? "";
    const nis = meta.get("nisn/nis") ?? "";
    const name = norm(meta.get("nama"));
    const student =
      ctx.students.find((s) => s.id === code) ??
      (nis ? ctx.students.find((s) => str(s.nis_nip) === nis) : undefined) ??
      (name ? ctx.students.find((s) => norm(s.name) === name) : undefined);
    if (!student) {
      result.warnings.push(`Lembar "${sheet.name}" dilewati: santri tidak ditemukan di asrama ini.`);
      continue;
    }
    if (seenStudents.has(student.id)) {
      result.warnings.push(`Lembar "${sheet.name}" dilewati: santri yang sama sudah ada di lembar lain.`);
      continue;
    }
    seenStudents.add(student.id);

    const header = sheet.rows[headerIdx] ?? [];
    const dayCols: { col: number; day: number }[] = [];
    header.forEach((h, col) => {
      const day = Number(str(h));
      if (col > 0 && Number.isInteger(day) && day >= 1 && day <= days) dayCols.push({ col, day });
    });

    let checked = 0;
    let unchecked = 0;
    let excluded = 0;
    const seenActivities = new Set<string>();
    for (const row of sheet.rows.slice(headerIdx + 1)) {
      const title = norm(row[0]);
      if (!title) continue;
      const activity = activityByTitle.get(title);
      if (!activity) {
        result.warnings.push(`${student.name}: kegiatan "${str(row[0])}" tidak dikenal dan dilewati.`);
        continue;
      }
      if (seenActivities.has(activity.id)) continue;
      seenActivities.add(activity.id);
      for (const { col, day } of dayCols) {
        const mark = norm(row[col]);
        if (!mark) continue;
        const state: MutabaahAssessment | null = TRUE_MARKS.has(mark) ? "completed" : FALSE_MARKS.has(mark) ? "missed" : mark === "t" ? "not_held" : mark === "u" ? "excused" : mark === "?" ? "unassessed" : null;
        if (state === null) { unknownMarks += 1; continue; }
        const cell = ctx.cells[mutabaahCellKey(student.id, activity.id, day)];
        const current = mutabaahAssessment({ status: cell?.s, assessment_status: cell?.a });
        if (current === state) continue;
        result.changes.push({ student_id: student.id, activity_id: activity.id, date: `${ctx.month}-${pad(day)}`, ...assessmentPatch(state) });
        if (state === "completed") checked++;
        else if (state === "missed") unchecked++;
        else excluded++;
      }
    }
    result.perStudent.push({ studentId: student.id, name: student.name, checked, unchecked, excluded });
  }

  if (unknownMarks > 0) {
    result.warnings.push(`${unknownMarks} sel berisi tanda selain "v", "-", "T", "U", atau "?" dan tidak diubah.`);
  }
  return result;
}
