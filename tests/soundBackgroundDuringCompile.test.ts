/**
 * @jest-environment node
 */
import Papa from "papaparse";
import { loadGlossaryForTests } from "./helpers/glossary";
import { getGlossary } from "../parameters/glossaryRegistry";
import { ExperimentTable } from "../preprocess/experimentTable";
import { validateExperimentTable } from "../preprocess/validateExperimentTable";

beforeAll(async () => {
  await loadGlossaryForTests();
  getGlossary().soundBackgroundDuring ??= {
    name: "soundBackgroundDuring",
    availability: "",
    type: "categorical",
    default: "response",
    explanation: "",
    example: "",
    categories: ["preStimulus", "stimulus", "response"],
  };
});

const wrongTypeErrors = (during: string) => {
  const csv = `_pavloviaNewStudyBool,TRUE,
block,,1,1
conditionName,,a,b
soundBackgroundDuring,,${during}
targetKind,,letter,letter`;
  const p = Papa.parse(csv, { skipEmptyLines: true });
  const t = new ExperimentTable(p.data as readonly (readonly string[])[]);
  return validateExperimentTable(t).filter(
    (e) =>
      e.name === "Parameter contains values of the wrong type" &&
      e.parameters?.includes("soundBackgroundDuring"),
  );
};

describe("soundBackgroundDuring compile check", () => {
  it("accepts a phase in any letter case", () => {
    expect(wrongTypeErrors("prestimulus,STIMULUS")).toHaveLength(0);
    expect(wrongTypeErrors("preStimulus,Response")).toHaveLength(0);
  });

  it("rejects a value that is not a phase", () => {
    expect(wrongTypeErrors("always,response")).toHaveLength(1);
  });
});
