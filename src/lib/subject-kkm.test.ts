import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { subjectKkmUpdate } from "./subject-kkm";

describe("KKM changes preserve saved academic data", () => {
  it("sends only the selected subject ID and KKM, never grades or assignments", () => {
    assert.deepEqual(subjectKkmUpdate("matematika", "80"), {
      action: "update", id: "matematika", kkm: 80,
    });
  });
  it("rejects invalid thresholds using the existing subject limits", () => {
    for (const value of ["", "49", "101", "75.5", "abc"]) {
      assert.throws(() => subjectKkmUpdate("matematika", value));
    }
    assert.equal(subjectKkmUpdate("matematika", "50").kkm, 50);
    assert.equal(subjectKkmUpdate("matematika", "100").kkm, 100);
  });
});