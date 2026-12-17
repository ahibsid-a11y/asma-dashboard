import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { cssStringLiteral, formatReportPersonName, reportFooterText } from "./report-names";

describe("penulisan nama di rapor", () => {
  it("hanya huruf pertama tiap kata yang kapital", () => {
    assert.equal(formatReportPersonName("AHMAD FAUZI"), "Ahmad Fauzi");
    assert.equal(formatReportPersonName("muhammad al-fatih"), "Muhammad Al-Fatih");
    assert.equal(formatReportPersonName("ABDULLAH BIN UMAR"), "Abdullah bin Umar");
  });

  it("gelar dan sapaan tetap ditulis semestinya", () => {
    assert.equal(formatReportPersonName("UST. H. AHMAD FAUZAN, LC"), "Ust. H. Ahmad Fauzan, Lc.");
    assert.equal(formatReportPersonName("BUDI SANTOSO, S.PD., M.PD.I"), "Budi Santoso, S.Pd., M.Pd.I.");
    assert.equal(formatReportPersonName("Budi Santoso, S.Pd"), "Budi Santoso, S.Pd");
  });

  it("nama kosong tidak diisi karangan", () => {
    assert.equal(formatReportPersonName(null), "");
  });

  it("footer memuat nama, kelas, dan tahun ajaran", () => {
    assert.equal(
      reportFooterText({ name: "AHMAD FAUZI", className: "Kelas 7A", academicYear: "2026/2027" }),
      "Ahmad Fauzi – Kelas 7A – Tahun Ajaran 2026/2027",
    );
    assert.equal(reportFooterText({ name: "ahmad", className: "8B", academicYear: "" }), "Ahmad – Kelas 8B");
  });

  it("teks footer aman dijadikan CSS", () => {
    assert.equal(cssStringLiteral('A "B" \\ C'), '"A \\"B\\" \\\\ C"');
  });
});
