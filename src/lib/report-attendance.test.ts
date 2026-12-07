import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatReportAttendanceValue,
  isReportAttendanceComplete,
  officialReportAttendance,
  parseReportAttendanceInput,
} from "./report-attendance";

describe("rekap kehadiran manual rapor", () => {
  it("memakai angka manual apa adanya tanpa tambahan dari presensi digital", () => {
    assert.deepEqual(officialReportAttendance({ sakit: 2, izin: 1, alpa: 3 }), {
      sakit: 2,
      izin: 1,
      alpa: 3,
    });
  });

  it("mempertahankan nol sebagai data resmi", () => {
    assert.deepEqual(officialReportAttendance({ sakit: 0, izin: 0, alpa: 0 }), {
      sakit: 0,
      izin: 0,
      alpa: 0,
    });
    assert.equal(formatReportAttendanceValue(0), "0 hari");
  });

  it("membedakan rekap kosong dari nol", () => {
    assert.deepEqual(officialReportAttendance(null), { sakit: null, izin: null, alpa: null });
    assert.equal(formatReportAttendanceValue(null), "Belum diisi");
  });

  it("menerima hanya bilangan bulat 0 sampai 366 atau kolom kosong", () => {
    assert.equal(parseReportAttendanceInput(""), null);
    assert.equal(parseReportAttendanceInput("0"), 0);
    assert.equal(parseReportAttendanceInput("12"), 12);
    assert.equal(parseReportAttendanceInput("-1"), undefined);
    assert.equal(parseReportAttendanceInput("1.5"), undefined);
    assert.equal(parseReportAttendanceInput("367"), undefined);
  });

  it("menandai lengkap hanya jika ketiga kolom sudah diisi", () => {
    assert.equal(isReportAttendanceComplete({ sakit: 0, izin: 0, alpa: 0 }), true);
    assert.equal(isReportAttendanceComplete({ sakit: 0, izin: null, alpa: 0 }), false);
  });
});
