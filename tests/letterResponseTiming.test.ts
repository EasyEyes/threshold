import {
  letterClickTimeSec,
  letterResponseTimes,
} from "../components/letterResponseTiming";

test("R1/R2: keyboard seconds and click milliseconds keep their own origins", () => {
  const onset = 1050;
  const keys = [
    { name: "a", rt: 0.25 },
    { name: "a", rt: letterClickTimeSec(1175, onset) },
    { name: "b", rt: letterClickTimeSec(1550, onset) },
  ];
  expect(letterResponseTimes(keys)).toBe("0.25,0.125,0.5");
});

test("R3: an untimed key keeps its position and a measured zero survives", () => {
  expect(letterResponseTimes([{}, { rt: 0 }, {}, { rt: 0.1 }])).toBe(",0,,0.1");
  expect(letterResponseTimes([])).toBeUndefined();
  expect(
    letterResponseTimes([{}, { rt: -1 }, { rt: NaN }, { rt: Infinity }]),
  ).toBeUndefined();
});

test("R2/R3: missing, cleared or invalid click clocks cannot yield elapsed page time", () => {
  expect(letterClickTimeSec(500, 500)).toBe(0);
  expect(letterClickTimeSec(500, 0)).toBeUndefined();
  expect(letterClickTimeSec(500, undefined)).toBeUndefined();
  expect(letterClickTimeSec(500, NaN)).toBeUndefined();
  expect(letterClickTimeSec(500, 501)).toBeUndefined();
  expect(letterClickTimeSec(undefined, 500)).toBeUndefined();
  expect(letterClickTimeSec(Infinity, 500)).toBeUndefined();
});
