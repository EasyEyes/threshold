/**
 * displayPrecisionLayout — where things go on the display-precision test
 * page (components/displayPrecisionTest.js). Pure arithmetic, import-free,
 * so tests/displayPrecisionTest.unit.test.ts can run it in node.
 *
 * THE PAGE. Two numbers in the same font and size, one under the other,
 * left aligned so that each typed digit sits under the target digit it
 * answers:
 *
 *                 instructions (EE_typeNumberToMeasurePrecision)
 *
 *     Look here:  3 8 0 2 6 2        target: faint, on the canvas
 *     Type here:  3 8 _              typed: bright, in the page
 *                 result (EE_ShowMeasuredPrecision), digit buttons, Proceed
 *
 * The two numbers are set with single line spacing: the typed number's
 * baseline is one font size below the target's. Each label sits to the
 * left of the number it refers to.
 *
 * All lengths are CSS pixels. x runs right from the canvas's left edge and
 * y runs DOWN from its top edge, as in the page, not up as in PsychoJS.
 */

/**
 * Share of any spare height that goes above the numbers. The rest goes
 * below the buttons, so on a tall window the group sits a little above the
 * middle of the space under the instructions.
 */
const SPARE_HEIGHT_ABOVE = 0.4;

/**
 * Size and place the two numbers.
 *
 * The digits are as tall as the canvas allows, up to maxDigitHeightPx: the
 * whole number must fit beside the labels (width), and both numbers must fit
 * between the instructions and the buttons (height). The labels and the
 * numbers are centered across the canvas as one group.
 *
 * A digit's size is its font size ("em"). The three "PerEm" arguments
 * describe the font's digits as fractions of it: how far one digit advances
 * the pen, and how far their ink reaches above and below the baseline.
 *
 * @param {object} p
 * @param {number} p.canvasWidthPx
 * @param {number} p.canvasHeightPx
 * @param {number} p.digitCount - digits in the target number
 * @param {number} p.advancePerEm
 * @param {number} p.inkAscentPerEm
 * @param {number} p.inkDescentPerEm
 * @param {number} p.labelWidthPx - width of the label column
 * @param {number} p.labelGapPx - space between a label and its number
 * @param {number} p.topPx - first y the numbers may use (under the instructions)
 * @param {number} p.belowPx - height to keep free under the typed number
 * @param {number} p.sideMarginPx - space to keep free at the left and right
 * @param {number} p.maxDigitHeightPx
 * @param {number} p.minDigitHeightPx - never smaller, even if it overflows
 * @returns {{digitHeightPx: number, advancePx: number, numberWidthPx: number,
 *   labelLeftPx: number, numberLeftPx: number, targetBaselinePx: number,
 *   typedBaselinePx: number, inkAscentPx: number, inkDescentPx: number,
 *   belowTopPx: number, fits: boolean}} belowTopPx is where the typed
 *   number's ink ends; fits is false when minDigitHeightPx forced an overflow.
 */
export const fitPrecisionLayout = ({
  canvasWidthPx,
  canvasHeightPx,
  digitCount,
  advancePerEm,
  inkAscentPerEm,
  inkDescentPerEm,
  labelWidthPx,
  labelGapPx,
  topPx,
  belowPx,
  sideMarginPx,
  maxDigitHeightPx,
  minDigitHeightPx,
}) => {
  const n = Math.max(1, Math.floor(digitCount));
  // From the top of the target's ink to the bottom of the typed number's:
  // the target's ascent, one line, and the typed number's descent.
  const numbersPerEm = inkAscentPerEm + 1 + inkDescentPerEm;
  const widthForDigits =
    canvasWidthPx - 2 * sideMarginPx - labelWidthPx - labelGapPx;
  const heightForNumbers = canvasHeightPx - topPx - belowPx;
  const largestThatFits = Math.min(
    widthForDigits / (n * advancePerEm),
    heightForNumbers / numbersPerEm,
  );
  const digitHeightPx = Math.max(
    minDigitHeightPx,
    Math.floor(Math.min(maxDigitHeightPx, largestThatFits)),
  );

  const advancePx = digitHeightPx * advancePerEm;
  const numberWidthPx = n * advancePx;
  const groupWidthPx = labelWidthPx + labelGapPx + numberWidthPx;
  const labelLeftPx = Math.round(
    Math.max(sideMarginPx, (canvasWidthPx - groupWidthPx) / 2),
  );
  const numberLeftPx = labelLeftPx + labelWidthPx + labelGapPx;

  const inkAscentPx = inkAscentPerEm * digitHeightPx;
  const inkDescentPx = inkDescentPerEm * digitHeightPx;
  const spareHeightPx = Math.max(
    0,
    heightForNumbers - numbersPerEm * digitHeightPx,
  );
  const targetBaselinePx = Math.round(
    topPx + SPARE_HEIGHT_ABOVE * spareHeightPx + inkAscentPx,
  );
  // Single line spacing: one font size from baseline to baseline.
  const typedBaselinePx = targetBaselinePx + digitHeightPx;

  return {
    digitHeightPx,
    advancePx,
    numberWidthPx,
    labelLeftPx,
    numberLeftPx,
    targetBaselinePx,
    typedBaselinePx,
    inkAscentPx,
    inkDescentPx,
    belowTopPx: typedBaselinePx + inkDescentPx,
    fits: digitHeightPx <= largestThatFits,
  };
};

/**
 * How far a flicker cell reaches above and below its digit's ink, as a
 * fraction of the digit height. Small enough to stay clear of the typed
 * number one line below.
 */
export const CELL_MARGIN_PER_EM = 0.08;

/** Margin of the pre-rendered strip around the cells, per digit height. */
const STRIP_MARGIN_PER_EM = 0.06;

/**
 * The rectangles of the target number on the canvas, snapped to whole
 * device pixels so that they can be drawn and copied without resampling.
 *
 *   cells  one per digit: the area whose color is exchanged with the
 *          digit's when flickering. They tile the number edge to edge.
 *   strip  the part of the canvas that holds the number: all the cells and
 *          a margin. It is what gets pre-rendered; everything outside it is
 *          plain background.
 *
 * @param {object} p
 * @param {object} p.layout - from fitPrecisionLayout
 * @param {number} p.digitCount
 * @param {number} p.resolution - device pixels per CSS pixel of the canvas
 * @param {number} p.canvasWidthPx
 * @param {number} p.canvasHeightPx
 * @returns {{cells: {x: number, y: number, width: number, height: number}[],
 *   strip: {x: number, y: number, width: number, height: number}}}
 */
export const precisionNumberRects = ({
  layout,
  digitCount,
  resolution,
  canvasWidthPx,
  canvasHeightPx,
}) => {
  const res = resolution > 0 ? resolution : 1;
  const snap = (v) => Math.round(v * res) / res;
  const n = Math.max(1, Math.floor(digitCount));
  const h = layout.digitHeightPx;

  const top = snap(
    layout.targetBaselinePx - layout.inkAscentPx - CELL_MARGIN_PER_EM * h,
  );
  const bottom = snap(
    layout.targetBaselinePx + layout.inkDescentPx + CELL_MARGIN_PER_EM * h,
  );
  // Shared edges: cell i ends exactly where cell i + 1 starts.
  const edges = [];
  for (let i = 0; i <= n; i++)
    edges.push(snap(layout.numberLeftPx + i * layout.advancePx));
  const cells = [];
  for (let i = 0; i < n; i++)
    cells.push({
      x: edges[i],
      y: top,
      width: edges[i + 1] - edges[i],
      height: bottom - top,
    });

  const margin = Math.max(2, STRIP_MARGIN_PER_EM * h);
  const floor = (v) => Math.floor(v * res) / res;
  const ceil = (v) => Math.ceil(v * res) / res;
  const left = Math.max(0, floor(edges[0] - margin));
  const right = Math.min(floor(canvasWidthPx), ceil(edges[n] + margin));
  const stripTop = Math.max(0, floor(top - margin));
  const stripBottom = Math.min(floor(canvasHeightPx), ceil(bottom + margin));
  return {
    cells,
    strip: {
      x: left,
      y: stripTop,
      width: Math.max(0, right - left),
      height: Math.max(0, stripBottom - stripTop),
    },
  };
};

/**
 * Where the two labels go, top edges in canvas y. Each is centered on the
 * ink of its number. When that would make them touch, the lower one moves
 * down: there is free space under it, beside the buttons.
 *
 * @param {object} p
 * @param {object} p.layout - from fitPrecisionLayout
 * @param {number} p.lookHeightPx - height of the "Look here" label
 * @param {number} p.typeHeightPx - height of the "Type here" label
 * @param {number} p.gapPx - least space between the two
 * @returns {{lookTopPx: number, typeTopPx: number, typeBottomPx: number}}
 */
export const placePrecisionLabels = ({
  layout,
  lookHeightPx,
  typeHeightPx,
  gapPx,
}) => {
  const inkCenter = (baselinePx) => baselinePx - layout.inkAscentPx / 2;
  const lookTopPx = Math.round(
    inkCenter(layout.targetBaselinePx) - lookHeightPx / 2,
  );
  const typeTopPx = Math.round(
    Math.max(
      inkCenter(layout.typedBaselinePx) - typeHeightPx / 2,
      lookTopPx + lookHeightPx + gapPx,
    ),
  );
  return { lookTopPx, typeTopPx, typeBottomPx: typeTopPx + typeHeightPx };
};
