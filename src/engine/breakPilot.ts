/** The entry point removes this device check entirely from production builds. */
export function isBreakDeviceStudy(
  enabled: string | undefined,
  location: Pick<Location, "hostname" | "pathname">,
) {
  return (
    enabled === "1" &&
    location.hostname === "localhost" &&
    location.pathname === "/examples/generated/letter-break-devices/index.html"
  );
}
