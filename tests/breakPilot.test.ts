import { isBreakDeviceStudy } from "../src/engine/breakPilot";

const study = {
  hostname: "localhost",
  pathname: "/examples/generated/letter-break-devices/index.html",
};

test("V2: device testing is confined to the local fixture", () => {
  expect(isBreakDeviceStudy("1", study)).toBe(true);
  expect(
    isBreakDeviceStudy("1", { ...study, hostname: "localhost.example.org" }),
  ).toBe(false);
  expect(
    isBreakDeviceStudy("1", {
      ...study,
      pathname: "/examples/generated/other/index.html",
    }),
  ).toBe(false);
});

test.each([undefined, "0", "true"])(
  "V2: a fresh server without explicit opt-in (%s) restores legacy",
  (enabled) => {
    expect(isBreakDeviceStudy(enabled, study)).toBe(false);
  },
);
