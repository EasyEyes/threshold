/** @jest-environment node */
import { ExperimentTable } from "../preprocess/experimentTable";
import { validateExperimentTable } from "../preprocess/validateExperimentTable";
import { loadGlossaryForTests } from "./helpers/glossary";

beforeAll(loadGlossaryForTests);
const errors = (distribution: string, location = "", legacy = "") => {
  const t = new ExperimentTable([
    ["block", "", "1"],
    ["_prolific3StudyDistribution", distribution],
    ["_prolific3Location", location],
    ["_online4Location", legacy],
    ["_online2Participants", "300"],
  ]);
  return validateExperimentTable(t).filter(
    (a) => a.name === "Invalid Prolific study distribution",
  );
};
it.each(["UK", "US"])(
  "validates %s representative locations before compilation",
  (kind) => {
    const country = kind === "UK" ? "UK" : "USA";
    const other = kind === "UK" ? "USA" : "UK";
    const distribution = `Representative sample ${kind}`;
    for (const location of [country, "", "All countries available"]) {
      expect(errors(distribution, location)).toEqual([]);
    }
    for (const location of [other, "UK,USA"]) {
      const result = errors(distribution, location);
      expect(result).toHaveLength(1);
      expect(result[0].kind).toBe("error");
      expect(result[0].message).toContain(distribution);
      expect(result[0].message).toContain(location);
      expect(result[0].message).toContain("leave the location blank");
    }
    expect(errors(distribution, country, other)).toEqual([]);
    expect(errors(distribution, "", other)).toHaveLength(1);
  },
);
it("directs retired representative input to the two current choices", () => {
  const result = errors("Representative sample");
  expect(result[0].message).toContain("Representative sample UK");
  expect(result[0].message).toContain("Representative sample US");
});
it.each(["UK", "US"])(
  "rejects undersized %s representative samples",
  (kind) => {
    const t = new ExperimentTable([
      ["block", "", "1"],
      ["_prolific3StudyDistribution", `Representative sample ${kind}`],
      ["_online2Participants", "4"],
    ]);
    expect(
      validateExperimentTable(t).some(
        (a) =>
          a.name === "Invalid Prolific study distribution" &&
          a.message.includes("300"),
      ),
    ).toBe(true);
  },
);
