import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildKesantrianReport, ibadahGroupOf, kesantrianGrade } from "./kesantrian-report";

describe("Rapor Kesantrian", () => {
  it("skala huruf: A 90+, B 75–89, C 60–74, D di bawah 60", () => {
    assert.deepEqual(kesantrianGrade(90), { grade: "A", label: "Sangat Baik" });
    assert.deepEqual(kesantrianGrade(89), { grade: "B", label: "Baik" });
    assert.deepEqual(kesantrianGrade(75), { grade: "B", label: "Baik" });
    assert.deepEqual(kesantrianGrade(74), { grade: "C", label: "Cukup" });
    assert.deepEqual(kesantrianGrade(60), { grade: "C", label: "Cukup" });
    assert.deepEqual(kesantrianGrade(59), { grade: "D", label: "Perlu Bimbingan" });
  });

  it("kegiatan ibadah diringkas ke kelompoknya", () => {
    assert.equal(ibadahGroupOf("Salat subuh berjama'ah"), "Solat Wajib");
    assert.equal(ibadahGroupOf("Hadir di masjid sblm azan asar"), "Ibadah Lainnya");
    assert.equal(ibadahGroupOf("Salat malam"), "Solat Sunnah");
    assert.equal(ibadahGroupOf("Salat sunah ba'diyah isya"), "Solat Sunnah");
    assert.equal(ibadahGroupOf("Zikir sore"), "Zikir Pagi dan Petang");
    assert.equal(ibadahGroupOf("Puasa Senin Kamis"), "Puasa Sunnah");
  });

  it("Solat Wajib hanya lima waktu, kedatangan ke masjid tidak mengubah nilainya", () => {
    const prayers = ["Subuh", "Zuhur", "Asar", "Maghrib", "Isya"].map((time) => ({
      id: time, title: `Salat ${time} berjama'ah`, category: "Ibadah",
    }));
    for (const prayer of prayers) assert.equal(ibadahGroupOf(prayer.title), "Solat Wajib");
    const arrivals = [
      "Hadir di masjid sblm azan asar",
      "Hadir dimasjid sblm azan maghrib",
      "Kehadiran sebelum salat subuh",
    ].map((title, i) => ({ id: `arrival-${i}`, title, category: "Ibadah" }));
    for (const arrival of arrivals) assert.notEqual(ibadahGroupOf(arrival.title), "Solat Wajib");
    assert.notEqual(ibadahGroupOf("Hadir berjamaah di masjid"), "Solat Wajib");
    assert.notEqual(ibadahGroupOf("Salat Jumat"), "Solat Wajib");
    const completed = Object.fromEntries(prayers.map((p) => [p.id, 10]));
    const assessed = { ...completed, ...Object.fromEntries(arrivals.map((a) => [a.id, 10])) };
    const report = buildKesantrianReport([...prayers, ...arrivals], completed, assessed);
    const wajib = report.groups.flatMap((group) => group.items).find((item) => item.name === "Solat Wajib");
    assert.deepEqual(wajib?.grade, { grade: "A", label: "Sangat Baik" });
    const baseline = buildKesantrianReport(prayers, completed, completed);
    assert.deepEqual(wajib?.grade, baseline.groups[0]!.items[0]!.grade);
  });

  it("Ibadah tanpa Puasa Sunnah hanya tiga baris; kategori lain tetap satu baris", () => {
    const activities = [
      { id: "1", title: "Salat malam", category: "Ibadah" },
      { id: "2", title: "Salat subuh berjama'ah", category: "Ibadah" },
      { id: "3", title: "Zikir pagi", category: "Ibadah" },
      { id: "4", title: "Halaqoh tahfiz bada subuh", category: "Tahfiz" },
      { id: "5", title: "Halaqoh tahfiz bada maghrib", category: "Tahfiz" },
    ];
    const report = buildKesantrianReport(activities, { "1": 10, "2": 8, "3": 5, "4": 10, "5": 0 }, { "1": 10, "2": 10, "3": 10, "4": 10, "5": 10 });
    assert.deepEqual(
      report.groups[0]!.items.map((i) => [i.name, i.grade?.grade]),
      [
        ["Solat Wajib", "B"],
        ["Solat Sunnah", "A"],
        ["Zikir Pagi dan Petang", "D"],
      ],
    );
    assert.equal(report.groups[1]!.aspect, "Tahfiz");
    assert.equal(report.groups[1]!.items.length, 1);
    assert.equal(report.groups[1]!.items[0]!.grade?.grade, "D");
    assert.equal(report.overall?.grade, "C"); // 33 dari 50 = 66%
  });

  it("tanpa catatan mutaba'ah tidak diberi nilai karangan", () => {
    const report = buildKesantrianReport([{ id: "1", title: "Zikir pagi", category: "Ibadah" }], {}, {});
    assert.equal(report.overall, null);
    assert.equal(report.groups[0]!.items[0]!.grade, null);
  });
});
