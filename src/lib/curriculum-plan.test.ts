import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classNameVariants } from "./curriculum-plan.server";

describe("pencocokan kelas pada nilai tersimpan", () => {
  it("membaca nilai lama berawalan Kelas saat master kelas memakai nama ringkas", () => {
    assert.deepEqual(classNameVariants("7A").sort(), ["7A", "Kelas 7A"].sort());
  });

  it("membaca nama ringkas saat data lama memakai awalan Kelas", () => {
    assert.deepEqual(classNameVariants("Kelas 7A").sort(), ["7A", "Kelas 7A"].sort());
  });
});
