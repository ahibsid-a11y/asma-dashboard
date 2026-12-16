import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatPondokRank, pondokRankingNote, pondokRankingSchema } from "./pondok-ranking";

describe("peringkat Rapor Pondok", () => {
  it("mencantumkan peringkat satu sampai sepuluh", () => {
    for (let rank = 1; rank <= 10; rank++) {
      assert.equal(formatPondokRank({ rank, total: 1000, status: "ready" }), String(rank));
    }
  });
  it("tidak mencantumkan peringkat di luar sepuluh", () => {
    assert.equal(formatPondokRank({ rank: 11, total: 800, status: "ready" }), "—");
    assert.equal(formatPondokRank({ rank: null, total: 800, status: "ready" }), "—");
  });
  it("menunda peringkat jika nilai kelas belum lengkap", () => {
    assert.equal(formatPondokRank({ rank: 1, total: null, status: "incomplete" }), "—");
    assert.match(pondokRankingNote({ rank: null, total: null, status: "incomplete" }), /belum lengkap/);
  });
  it("menerima total nol sebagai nilai yang sudah diisi", () => {
    const ranking = pondokRankingSchema.parse({ rank: 1, total: 0, status: "ready" });
    assert.equal(ranking.total, 0);
    assert.equal(formatPondokRank(ranking), "1");
  });
  it("tidak membuat peringkat jika belum ada mapel kelas", () => {
    assert.equal(formatPondokRank({ rank: null, total: null, status: "no_subjects" }), "—");
  });
});