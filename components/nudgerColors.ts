import { rgbOfColorRGBA } from "./fontTransparency";

type Reader = {
  read: (name: string, blockOrCondition: number | string) => unknown;
};

/** RemoteCalibrator. A build from before the setters existed has neither. */
type RemoteCalibrator = {
  setNudgerBackgroundColorRGBA?: (colorRGBA: unknown) => unknown;
  setNudgerTextColorRGBA?: (colorRGBA: unknown) => unknown;
};

const isBlock = (blockOrCondition: number | string): boolean =>
  typeof blockOrCondition === "number" || /^\d+$/.test(blockOrCondition);

export const setNudgerColors = (
  rc: RemoteCalibrator,
  reader: Reader,
  blockOrCondition: number | string,
): void => {
  const rgbOf = (name: string) => {
    const color = reader.read(name, blockOrCondition);
    return rgbOfColorRGBA(
      isBlock(blockOrCondition) ? (color as unknown[])[0] : color,
    );
  };
  rc.setNudgerBackgroundColorRGBA?.(rgbOf("screenColorRGBA"));
  rc.setNudgerTextColorRGBA?.(rgbOf("instructionFontColorRGBA"));
};
