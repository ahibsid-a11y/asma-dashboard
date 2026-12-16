import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classNameKey, classNameVariants, pickPlanForClass } from "./curriculum-plan.server";

describe("pencocokan kelas pada nilai tersimpan", () => {
  it("membaca nilai lama berawalan Kelas saat master kelas memakai nama ringkas", () => {
    assert.deepEqual(classNameVariants("7A").sort(), ["7A", "Kelas 7A"].sort());
  });

  it("membaca nama ringkas saat data lama memakai awalan Kelas", () => {
    assert.deepEqual(classNameVariants("Kelas 7A").sort(), ["7A", "Kelas 7A"].sort());
  });
});

describe("perangkat ajar setelah nama kelas diubah", () => {
  const lama = { id: "lama", class_name: "Kelas 8A", created_at: "2026-09-15", content: 14 };
  const baruKosong = { id: "baru", class_name: "8A", created_at: "2026-12-16", content: 0 };

  it("tetap membuka perangkat ajar lama yang berisi, bukan kembaran kosong bernama baru", () => {
    assert.equal(pickPlanForClass([baruKosong, lama], "8A")?.id, "lama");
  });

  it("memilih nama kelas yang sama persis bila isinya setara", () => {
    assert.equal(pickPlanForClass([{ ...lama, content: 0 }, baruKosong], "8A")?.id, "baru");
  });

  it("menganggap Kelas 7A dan 7a sebagai kelas yang sama", () => {
    assert.equal(classNameKey("Kelas 7A"), classNameKey(" 7a "));
    assert.notEqual(classNameKey("7A"), classNameKey("7B"));
  });
});
