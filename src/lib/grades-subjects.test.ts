import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { reportCompetencyDescriptions, selectAssignedSubjects, selectDinasReportSubjects } from "./grades-subjects";

describe("student subjects follow Manajemen Mapel", () => {
  const subjects = [
    { id: "matematika", is_active: true },
    { id: "tajwid", is_active: true },
    { id: "ipa", is_active: true },
    { id: "nonaktif", is_active: false },
  ];
  it("includes only active subjects assigned to the student's class", () => {
    assert.deepEqual(selectAssignedSubjects(subjects, [
      { subject_id: "matematika" }, { subject_id: "tajwid" }, { subject_id: "nonaktif" },
    ], false).map((s) => s.id), ["matematika", "tajwid"]);
  });
  it("does not invent subjects for an unassigned student class", () => {
    assert.deepEqual(selectAssignedSubjects(subjects, [], false), []);
  });
  it("does not replace unmatched assignments with the entire catalog", () => {
    assert.deepEqual(selectAssignedSubjects(subjects, [{ subject_id: "legacy-id" }]), []);
  });
});

describe("printed academic subjects preserve class assignments and saved scores", () => {
  const item = (id: string, group: string, score: number, code = id) => ({
    subject: { id, code, name: id, group, kkm: 75, order_index: 1, is_active: true },
    finalScore: score, letterGrade: "B", highestDesc: "Saved description", lowestDesc: null, teacherNotes: null,
  });
  it("does not replace the student's saved PAI score with a diniyyah average", () => {
    const pai = item("pai", "Umum", 88, "PAI");
    const result = selectDinasReportSubjects([pai, item("fiqih", "Diniyyah", 60)], () => "D");
    assert.equal(result.find((row) => row.subject.code === "PAI"), pai);
    assert.equal(result[0]?.finalScore, 88);
  });
  it("does not invent PAI or Arabic local content for a class without those assignments", () => {
    assert.deepEqual(selectDinasReportSubjects([item("matematika", "Umum", 82)], () => "B").map((row) => row.subject.id), ["matematika"]);
    assert.deepEqual(selectDinasReportSubjects([], () => "B"), []);
  });
  it("keeps manually assigned local-content subjects and their saved grades", () => {
    const local = item("mulok", "Muatan Lokal", 91, "MULOK");
    assert.deepEqual(selectDinasReportSubjects([local, item("arab", "Bahasa Arab", 70)], () => "C"), [local]);
  });
  it("uses KKM 70 for combined PAI and local content in every class", () => {
    const result = selectDinasReportSubjects([
      item("fiqih", "Diniyyah", 80),
      item("arab", "Bahasa Arab", 90),
    ], () => "B");
    assert.equal(result.find((row) => row.subject.code === "PAI")?.subject.kkm, 70);
    assert.equal(result.find((row) => row.subject.code === "MULOK")?.subject.kkm, 70);
  });
  it("uses only active class assignments when building combined report grades", () => {
    const catalog = [item("fiqih", "Diniyyah", 80), item("tauhid", "Diniyyah", 100)];
    const assigned = selectAssignedSubjects(catalog.map((row) => row.subject), [{ subject_id: "fiqih" }], false);
    const result = selectDinasReportSubjects(catalog.filter((row) => assigned.includes(row.subject)), () => "B");
    assert.equal(result[0]?.finalScore, 80);
    assert.deepEqual(result[0]?.components, [{ name: "fiqih", score: 80 }]);
  });
});

describe("report competencies use actual highest and lowest TP without thresholds", () => {
  it("shows both descriptions when all TP scores are above 75", () => {
    assert.deepEqual(reportCompetencyDescriptions([
      { code: "TP-1", desc: "Memahami pecahan", score: 90 },
      { code: "TP-2", desc: "Menghitung luas", score: 80 },
    ]), {
      highestDesc: "Murid menunjukan penguasaan dalam Memahami pecahan",
      lowestDesc: "Murid perlu bimbingan dan peningkatan dalam Menghitung luas",
    });
  });
  it("shows both descriptions when all TP scores are below 75, including zero", () => {
    assert.deepEqual(reportCompetencyDescriptions([
      { code: "TP-1", desc: "Membaca teks", score: 60 },
      { code: "TP-2", desc: "Menulis teks", score: 0 },
    ]), {
      highestDesc: "Murid menunjukan penguasaan dalam Membaca teks",
      lowestDesc: "Murid perlu bimbingan dan peningkatan dalam Menulis teks",
    });
  });
  it("uses the same teacher content for both descriptions when only one TP is assessed", () => {
    const result = reportCompetencyDescriptions([{ code: "TP-9", desc: "Isi guru", score: 75 }]);
    assert.equal(result.highestDesc, "Murid menunjukan penguasaan dalam Isi guru");
    assert.equal(result.lowestDesc, "Murid perlu bimbingan dan peningkatan dalam Isi guru");
  });
  it("does not invent competencies when no TP has an assessed score and content", () => {
    assert.deepEqual(reportCompetencyDescriptions([]), { highestDesc: null, lowestDesc: null });
    assert.deepEqual(reportCompetencyDescriptions([{ code: "TP-1", desc: "", score: 85 }]), { highestDesc: null, lowestDesc: null });
  });
  it("combined Dinas subjects retain TP content without modifying source scores", () => {
    const source = {
      subject: { id: "fiqih", code: "FIQ", name: "Fiqih", group: "Diniyyah", kkm: 75, order_index: 1, is_active: true },
      finalScore: 88, letterGrade: "B", highestDesc: null, lowestDesc: null, teacherNotes: null,
      tpList: [{ code: "TP-1", desc: "Memahami tata cara shalat", score: 88 }],
    };
    const before = JSON.stringify(source);
    const combined = selectDinasReportSubjects([source], () => "B")[0];
    assert.equal(combined?.highestDesc, "Murid menunjukan penguasaan dalam Memahami tata cara shalat");
    assert.equal(combined?.lowestDesc, "Murid perlu bimbingan dan peningkatan dalam Memahami tata cara shalat");
    assert.deepEqual(combined?.tpList, source.tpList);
    assert.equal(JSON.stringify(source), before);
  });
});