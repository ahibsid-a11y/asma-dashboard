import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildMutabaahSheets, mutabaahCellKey, parseMutabaahSheets } from "./mutabaah-excel";

const students = [
  { id: "s1", name: "Ahmad", nis_nip: "001" },
  { id: "s2", name: "Budi", nis_nip: null },
];
const activities = [
  { id: "a1", title: "Salat malam" },
  { id: "a2", title: "Zikir pagi" },
];
const month = "2026-11";
const cells = {
  [mutabaahCellKey("s1", "a1", 3)]: { s: true, n: null },
  [mutabaahCellKey("s1", "a2", 5)]: { s: true, n: "catatan" },
};

describe("Excel Mutaba'ah bulanan", () => {
  it("ekspor: satu lembar per santri berisi centang tersimpan", () => {
    const sheets = buildMutabaahSheets(month, students, activities, cells);
    assert.equal(sheets.length, 2);
    const first = sheets[0]!;
    assert.equal(first.rows[5]!.length, 31); // Kegiatan + 30 hari November
    assert.equal(first.rows[6]![3], "v");
    assert.equal(first.rows[6]![4], "");
  });

  it("impor berkas yang tidak diubah tidak menghasilkan perubahan", () => {
    const sheets = buildMutabaahSheets(month, students, activities, cells);
    const result = parseMutabaahSheets(sheets, { month, students, activities, cells });
    assert.deepEqual(result.changes, []);
    assert.equal(result.perStudent.length, 2);
  });

  it("sel kosong tidak menghapus centang; hanya v dan - yang mengubah", () => {
    const sheets = buildMutabaahSheets(month, students, activities, cells);
    const row = sheets[0]!.rows[6]!;
    row[3] = ""; // centang tersimpan dikosongkan di Excel -> tetap
    row[4] = "v"; // centang baru tanggal 4
    sheets[0]!.rows[7]![5] = "-"; // hapus centang zikir tanggal 5
    sheets[0]!.rows[7]![6] = "??";
    const result = parseMutabaahSheets(sheets, { month, students, activities, cells });
    assert.deepEqual(result.changes, [
      { student_id: "s1", activity_id: "a1", date: "2026-11-04", assessment_status: "completed", status: true },
      { student_id: "s1", activity_id: "a2", date: "2026-11-05", assessment_status: "missed", status: false },
    ]);
    assert.equal(result.warnings.length, 1);
  });

  it("berkas bulan lain atau santri asing dilewati", () => {
    const sheets = buildMutabaahSheets("2026-10", students, activities, {});
    sheets[0]!.rows[6]![1] = "v";
    const wrongMonth = parseMutabaahSheets(sheets, { month, students, activities, cells });
    assert.deepEqual(wrongMonth.changes, []);
    assert.equal(wrongMonth.warnings.length, 2);

    const other = buildMutabaahSheets(month, [{ id: "zz", name: "Orang Lain", nis_nip: "999" }], activities, {});
    other[0]!.rows[6]![1] = "v";
    const unknown = parseMutabaahSheets(other, { month, students, activities, cells });
    assert.deepEqual(unknown.changes, []);
  });
});
