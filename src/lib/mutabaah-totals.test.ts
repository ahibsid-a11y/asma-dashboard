import assert from "node:assert/strict";
import { it } from "node:test";
import { readMutabaahTotals } from "./mutabaah-totals.server";
it("akumulasi membaca semua halaman walau batas respons kecil", async () => {
  const source = Array.from({ length: 5 }, (_, i) => ({ dimension: "activity", student_id: null, activity_id: String(i), day: null, completed: 1, expected: 1 }));
  const offsets: number[] = [];
  const query: any = { order() { return this; }, range(from: number) { offsets.push(from); return Promise.resolve({ data: source.slice(from, from + 2), error: null }); } };
  const client = { rpc: () => query };
  assert.deepEqual(await readMutabaahTotals(client, ["s"], "2026-07-01", "2026-12-31"), source);
  assert.deepEqual(offsets, [0, 2, 4, 5]);
});
it("kegagalan akumulasi tidak ditampilkan sebagai nilai nol", async () => {
  const query: any = { order() { return this; }, range() { return Promise.resolve({ data: null, error: { message: "failure" } }); } };
  await assert.rejects(readMutabaahTotals({ rpc: () => query }, ["s"], "2026-07-01", "2026-12-31"), /tidak dapat dimuat/);
});
