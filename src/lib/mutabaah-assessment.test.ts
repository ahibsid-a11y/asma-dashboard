import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assessmentPatch, mutabaahAssessment, summarizeMutabaah } from "./mutabaah-assessment";
import { buildKesantrianReport } from "./kesantrian-report";
import { buildMutabaahSheets, parseMutabaahSheets, mutabaahCellKey } from "./mutabaah-excel";

describe("Penilaian Mutabaah sesuai kegiatan", () => {
  it("kegiatan tidak ada, sakit/izin/uzur dan sel tanpa catatan tidak menurunkan nilai; kosong lama menurunkan", () => {
    const rows = [{ status: true }, { assessment_status: "not_held", status: false }, { assessment_status: "excused", status: false }, {}, { status: false, assessment_status: null }];
    assert.deepEqual(summarizeMutabaah(rows), { completed: 1, expected: 2, excluded: 2, unassessed: 1, percentage: 50 });
  });
  it("tidak diikuti yang eksplisit tetap dihitung sebagai kegagalan", () => {
    assert.equal(summarizeMutabaah([{ status: true }, { status: false, assessment_status: "missed" }]).percentage, 50);
  });
  it("centang lama tetap dihitung, kosong lama tidak diikuti, tanpa catatan belum dinilai", () => {
    assert.equal(mutabaahAssessment({ status: true }), "completed");
    assert.equal(mutabaahAssessment({ status: false }), "missed");
    assert.equal(mutabaahAssessment({ status: false, assessment_status: null }), "missed");
    assert.equal(mutabaahAssessment(undefined), "unassessed");
    assert.equal(mutabaahAssessment({ status: false, assessment_status: "unassessed" }), "unassessed");
    // Contoh pemilik: 1.895 diikuti dan 312 kosong/tidak diikuti = 86% (B), bukan 100%.
    const rows = [...Array(1895).fill({ status: true }), ...Array(312).fill({ status: false })];
    assert.equal(summarizeMutabaah(rows).percentage, 86);
    assert.equal(summarizeMutabaah([{ status: false }]).percentage, 0);
    assert.equal(summarizeMutabaah([{}]).percentage, null);
  });
  it("status pengecualian tidak menimpa centang dan catatan", () => {
    assert.deepEqual(assessmentPatch("excused"), { assessment_status: "excused" });
    assert.equal(mutabaahAssessment({ status: true, assessment_status: "not_held" }), "not_held");
    assert.deepEqual(assessmentPatch("missed"), { assessment_status: "missed", status: false });
  });
  it("rapor menggunakan pembagi berbeda per kegiatan, bukan jumlah semua tanggal", () => {
    const acts = [{ id: "a", title: "Zikir pagi", category: "Ibadah" }, { id: "b", title: "Belajar malam", category: "Akademik" }];
    const report = buildKesantrianReport(acts, { a: 4 }, { a: 4 });
    assert.equal(report.overall?.grade, "A");
    assert.equal(report.groups[1]?.items[0]?.grade, null);
    assert.equal(buildKesantrianReport(acts, {}, {}).overall, null);
  });
  it("Excel mempertahankan pengecualian dan tidak mengartikan sel kosong sebagai gagal", () => {
    const students = [{ id: "s", name: "Uji", nis_nip: null }], activities = [{ id: "a", title: "Zikir pagi" }];
    const cells = { [mutabaahCellKey("s", "a", 1)]: { s: true, n: "Tetap", a: "excused" } };
    const sheets = buildMutabaahSheets("2026-11", students, activities, cells);
    assert.equal(sheets[0]?.rows[6]?.[1], "U");
    assert.equal(parseMutabaahSheets(sheets, { month: "2026-11", students, activities, cells }).changes.length, 0);
    sheets[0]!.rows[6]![2] = "T";
    sheets[0]!.rows[6]![3] = "-";
    const result = parseMutabaahSheets(sheets, { month: "2026-11", students, activities, cells });
    assert.deepEqual(result.changes.map((r) => r.assessment_status), ["not_held", "missed"]);
    assert.equal(result.changes[0]?.status, undefined);
  });
});

it("dua puluh kegiatan diikuti, sepuluh tidak ada: A, bukan nilai turun", () => {
  const rows = [...Array.from({ length: 20 }, () => ({ assessment_status: "completed" })), ...Array.from({ length: 10 }, () => ({ assessment_status: "not_held" }))];
  const counts = summarizeMutabaah(rows);
  assert.equal(counts.percentage, 100);
  assert.equal(counts.expected, 20);
});
