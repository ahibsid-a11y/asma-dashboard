import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { navItemsFor } from "./nav";

const hasReportAttendance = (accountType?: string, positions?: string[]) =>
  navItemsFor(accountType, positions).some((item) => item.key === "kehadiran-rapor");

describe("akses menu Kehadiran Rapor", () => {
  it("tersedia untuk wali kelas", () => {
    assert.equal(hasReportAttendance("wali_kelas"), true);
  });

  it("tersedia untuk Super Admin, Mudir, dan Kepala Sekolah", () => {
    for (const role of ["super_admin", "mudir", "kepala_sekolah"]) {
      assert.equal(hasReportAttendance(role), true);
    }
  });

  it("tersedia melalui multi-jabatan wali kelas", () => {
    assert.equal(hasReportAttendance("guru_mapel", ["guru_mapel", "wali_kelas"]), true);
  });

  it("tidak tersedia untuk santri atau guru tanpa jabatan wali kelas", () => {
    assert.equal(hasReportAttendance("santri"), false);
    assert.equal(hasReportAttendance("guru_mapel"), false);
  });
});
