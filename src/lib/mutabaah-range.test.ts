import assert from "node:assert/strict";
import { it } from "node:test";
import { planMutabaahRange } from "./mutabaah-range";
import { mutabaahCellKey } from "./mutabaah-excel";

const base = { studentId: "santri", month: "2026-12", activityIds: ["a", "b"], start: 5, end: 12, lastFillableDay: 17, state: "not_held" as const, overwrite: false, cells: {} };
it("memilih beberapa kegiatan dan tanggal inklusif hanya untuk santri terbuka", () => {
  const result = planMutabaahRange(base);
  assert.equal(result.updates.length, 16);
  assert.ok(result.updates.every((u) => u.student_id === "santri" && ["a", "b"].includes(u.activity_id)));
  assert.equal(result.updates[0]!.date, "2026-12-05");
  assert.equal(result.updates.at(-1)!.date, "2026-12-12");
});
it("awal hanya mengisi belum dinilai, melindungi centang lama dan status pengecualian", () => {
  const cells: Record<string, { a: string | null }> = Object.fromEntries(["completed", "missed", "excused", "not_held"].map((a, i) => [mutabaahCellKey("santri", "a", i + 5), { a }]));
  cells[mutabaahCellKey("santri", "a", 9)] = { a: null };
  const legacy = { ...cells, [mutabaahCellKey("santri", "a", 10)]: { s: true, a: null, n: "Sakit" } };
  const result = planMutabaahRange({ ...base, cells: legacy });
  assert.equal(result.protectedCount, 4);
  assert.equal(result.updates.length, 11);
  assert.ok(!result.updates.some((u) => u.activity_id === "a" && u.date === "2026-12-10"));
});
it("penggantian eksplisit menghitung status lama tanpa mengirim catatan atau menghapus centang", () => {
  const result = planMutabaahRange({ ...base, start: 5, end: 5, activityIds: ["a"], overwrite: true, cells: { [mutabaahCellKey("santri", "a", 5)]: { s: true, a: "completed", n: "Sakit" } } });
  assert.equal(result.replacedCount, 1);
  assert.deepEqual(result.updates, [{ student_id: "santri", activity_id: "a", date: "2026-12-05", assessment_status: "not_held" }]);
});
it("menolak rentang terbalik, tanggal mendatang, pecahan dan kegiatan kosong", () => {
  for (const patch of [{ start: 12, end: 5 }, { end: 18 }, { start: 0 }, { start: 5.5 }, { activityIds: [] }]) assert.throws(() => planMutabaahRange({ ...base, ...patch }));
});
it("kosong lama boleh ditandai tidak ada kegiatan tanpa konfirmasi; tidak diikuti eksplisit tetap dilindungi", () => {
  const cells = { [mutabaahCellKey("santri", "a", 5)]: { s: false, a: null }, [mutabaahCellKey("santri", "a", 6)]: { s: false, a: "missed" } };
  const result = planMutabaahRange({ ...base, activityIds: ["a"], start: 5, end: 6, cells });
  assert.equal(result.protectedCount, 1);
  assert.equal(result.replacedCount, 0);
  assert.deepEqual(result.updates, [{ student_id: "santri", activity_id: "a", date: "2026-12-05", assessment_status: "not_held" }]);
});
