# EasyEyes color pipeline — photometer test protocol

Scientific validation of the three screen color parameters —
`_needColorSpace`, `_needColorFloat16Bool`, `_screenDitherBool` — with a
Cambridge Research Systems ColorCAL, oriented toward their intended use:
**text legibility research** (effect of foreground and background color on
legibility). Test 8 runs the same measurements from inside a real
experiment (`measureLuminance`, for `letter` and `reading`; movie there is
only a plumbing check).

Read this together with:

- `psychojs/src/util/ColorPipeline.js` — what the pipeline actually does.
- `components/colorPipelineProbe.js` — the measurement hooks used here.
- `tests/e2e/color-pipeline.e2e.test.ts` — the automated (drawing-buffer)
  half of this protocol. Those tests already prove, on every run: requested
  vs achieved reporting is truthful; URL switches cannot leak into
  participant runs; sub-LSB color survives to a float16 buffer for both
  background and text ink; dither's temporal mean lands between 8-bit codes
  while an undithered control quantizes; blackout detection still works
  under dither; filters run at device resolution.

**What the automated tests cannot see** — and what this protocol measures —
is everything after the drawing buffer: the OS compositor's ICC transform,
the cable, the panel's own bit depth and dithering. The photometer is the
only ground truth for _light_.

## 1. Apparatus and setup

- **Photometer**: CRS ColorCAL (USB). EasyEyes drives it over Web Serial
  (`components/ColorCAL.js`): it reads the factory calibration matrix
  (`r01`–`r03`) and issues `MES` readings, returning CIE X, Y, Z. It does
  NOT perform a zero (dark) calibration; if CRS's documentation for your
  unit calls for one, run it in CRS's own software first.
- **Picking the port**: the browser's chooser does not show the ColorCAL
  by name. On Windows it is the generic **"USB Serial Device (COMn)"**
  (USB vendor id `0861` = Cambridge Research Systems); on macOS a
  **"usbmodem…"** port. Chrome console lines about Bluetooth devices
  "blocked by the Serial blocklist" (headphones, game controllers) are
  harmless noise. If no USB serial entry appears at all, Windows has not
  bound a serial driver to the device — reconnect the cable, try another
  USB port, or install the CRS driver — and make sure no other program
  (CRS software, another browser tab) holds the port.
- **Instrument settling**: the ColorCAL is a slow, precise instrument. For
  readings unaffected by the previous level, allow **5 s** of settling at
  each new level before reading (the sweeps below default to
  `settleSec: 5`).
- **Positioning**: lay the laptop screen on its back and rest the photocell
  gently on the center of the screen. Ambient light then barely matters,
  but a dim room is still better, especially for dark levels.
- **Display state** (record all of this in your lab notebook; it defines
  the measurement):
  - Warm up the display ≥ 30 min.
  - Disable auto-brightness, True Tone / Night Shift / f.lux, and any
    "dynamic contrast". Fix the brightness slider and never touch it
    between calibration and study.
  - Note the OS display profile (ICC) in use; the browser converts the
    tagged canvas to exactly this profile.
  - Note `devicePixelRatio`, refresh rate, and whether the panel is
    wide-gamut (`__EEcolorProbe.report()` gives `displayP3Gamut`).
- **Browser**: Chrome or Edge. Web Serial requires Chromium. The float16
  backbuffer (`_needColorFloat16Bool`) requires Chromium ≥ 122; the probe's
  `report()` tells you truthfully whether each request was achieved.
- **Launching an instrumented run**: compile any example, serve the repo,
  and open it with the probe plus the pipeline configuration under test.
  URL overrides of `_screen*` are honored ONLY while instrumentation
  (`?colorPipelineProbe` or `?colorPipelineLog`) is active, so one compiled
  experiment can serve every configuration:

```sh
  npm run example -- Test-colorLegibility.xlsx
  npx vite            # serves the repo at http://localhost:5500
```

Then open, e.g.:

```
  http://localhost:5500/examples/generated/Test-colorLegibility/index.html?colorPipelineProbe=1&_needColorFloat16Bool=TRUE&_screenDitherBool=TRUE
```

Wait for the console line `[EasyEyes color pipeline] probe installed`,
then drive everything from the DevTools console via
`window.__EEcolorProbe`. Start every session with:

```js
__EEcolorProbe.report();
```

and confirm `applied`, `float16Backbuffer`, `dither`, `floatColorPath`
match what you requested, with `failures: []`. **A session whose report
does not match its intended configuration is invalid** — the report is
also written to the results CSV (`screenColorPipeline` column) so this
check can be repeated at analysis time for real study sessions.

**When to run sweeps**: while the app is idle, waiting for input — a
block-instructions page is ideal. The sweep hides the app's canvas stims
and drives the screen itself; an idle app won't interfere, and the
pipeline state is identical to trials (it is fixed at window creation).
Do NOT sweep during trials: the trial machinery rewrites the background
color (per-condition `screenColorRGBA`) and spawns stimuli mid-sweep,
which would fight the sweep's own presentation. Leftover DOM chrome (the
Proceed button, counters) is not hidden, but the photocell rests ON the
screen and sees only the panel area under its aperture, so UI at the
screen edges cannot reach it.

### No-console workflow: `_screenColorCheckBool`

The console commands above remain the full-control path, but the common
tests also run from an **in-app test page**
(`components/colorPipelineTestPage.js`): set the experiment-wide parameter
`_screenColorCheckBool` to TRUE (or, for experiments compiled
before the glossary gained it, append
`?_screenColorCheckBool=TRUE` to the URL). The page appears after
camera choice and before RC size/distance calibration (and after the
visual display-precision test when that also runs). It:

- exits fullscreen and offers a **Connect ColorCAL** button (Web Serial
  chooser — the device is "USB Serial Device (COMn)" / "usbmodem…");
- draws a dashed square at the screen center marking where the photocell
  must rest; the square disappears while a test runs;
- runs **opt-in tests, one button each** — currently Test 3 (effective
  bit depth for text contrast steps), Test 6 (chromatic pairs &
  color-space tagging), Test 9 (transfer function & the visual
  display-precision test's step series on black vs. the gray pedestal),
  and Test 10 (`fontTransparency`: is the light of the text a straight
  line in transparency?) — with editable, explained parameters
  (background, number and size of steps, colors, base levels,
  transparencies, readings per level, settle time);
- after each run downloads a **zip**: the raw `colorcal-*.csv` plus a
  self-contained `report.html` with the pipeline configuration, the
  parameters used, titled and axis-labeled plots (luminance staircase
  for Test 3; a CIE chromaticity diagram with sRGB/P3 triangles for
  Test 6; transfer function, per-base step increments, and normalized
  steps for Test 9; luminance vs transparency and the departure from the
  straight line for Test 10), and a glossary of every CSV column.

The page tests whatever pipeline the experiment booted with. Because the
parameter implies instrumentation mode, the `_screen*` URL overrides are
honored, so control configurations are one reload away, e.g.
`?_screenDitherBool=FALSE&_needColorFloat16Bool=FALSE` for Test 3's
dither-OFF control, or `?_needColorSpace=display-p3` for Test 6's
second tagging. New tests are added by appending to the `TESTS` registry
in `colorPipelineTestPage.js`.

### The three sweep instruments

| Instrument                                            | What it presents                                                                                                    | Driven by                      |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `__EEcolorProbe.photometer({levels})`                 | full-screen uniform levels                                                                                          | any photometer, SPACE advances |
| `__EEcolorProbe.measureBackgroundWithColorCAL({...})` | full-screen levels through the real float-background path                                                           | ColorCAL, automatic            |
| `__EEcolorProbe.measureTextWithColorCAL({...})`       | a real `visual.TextStim` (the class that draws letter, rsvpReading, and reading stimuli) with per-step fg/bg colors | ColorCAL, automatic            |

Both ColorCAL sweeps keep a render loop alive so the dither noise field
advances **every frame** (per-pixel temporal unbiasedness — see "Why there
is no frozen-frame photometer control" under Test 3), settle `settleSec`
per step, take `samplesPerLevel` XYZ readings, and save one CSV row per
reading to Downloads:

- `colorcal-background-*.csv`: `step, sample, requestedR/G/B, requestedR8Bit, bufferMeanR/G/B, bufferMinR, bufferMaxR, distinct8BitLevels, nits, X, Y, Z, xChroma, yChroma, timeSec`
- `colorcal-text-*.csv`: `step, sample, fgR/G/B, bgR/G/B, bufferPeakR/G/B, bufferMeanR/G/B, distinct8BitLevels, nits, X, Y, Z, xChroma, yChroma, timeSec`

The buffer columns tie every photometer reading to what the drawing buffer
held at that moment — when a test fails, they tell you which side of the
compositor lost the information.

The first ColorCAL call prompts for the serial port (pick the ColorCAL).
Do not combine probe sweeps with an experiment that itself connects the
ColorCAL (`measureLuminance=measure`): the port supports one reader.

### General measurement policy

- Repeat every sweep **3×**, and run one repetition in reversed level
  order to expose drift/hysteresis. Report per-level mean ± SD.
- Never accept a single anomalous reading: re-seat the photocell and
  re-measure before believing it.

## 2. The tests

### Test 1 — Display transfer function (baseline, pipeline OFF)

Open with `?colorPipelineProbe=1` and no `_screen*` overrides. Then:

```js
await __EEcolorProbe.measureBackgroundWithColorCAL({
  levels: Array.from({ length: 18 }, (_, i) => i / 17),
  samplesPerLevel: 3,
});
```

Fit `nits = a + b·level^γ`. This is the display's own transfer function
through the legacy 8-bit path; every later test is read against it.
_Accept_: smooth monotonic curve; γ typically 2.0–2.4; black level a > 0
recorded, not assumed zero.

### Test 2 — Text-path transfer function

Same URL, add `&_needColorFloat16Bool=TRUE&_screenDitherBool=TRUE`. Sweep the
**foreground** of a solid text block over a fixed background:

```js
await __EEcolorProbe.measureTextWithColorCAL({
  pairs: Array.from({ length: 18 }, (_, i) => ({ fg: i / 17, bg: 1 })),
  samplesPerLevel: 3,
});
```

The default stimulus is a block of █ glyphs — the photocell sees
essentially pure foreground, and any row-seam coverage is a constant
factor that cancels in fits. _Accept_: the fitted curve superimposes on
Test 1 (same γ within confidence intervals; a fixed multiplicative
coverage factor is allowed). Any _shape_ difference means the text path
(white-glyph rasterization × ColorizeFilter) distorts color — a stimulus
error that would contaminate a legibility study.

### Test 3 — Effective bit depth for text contrast steps (the core claim)

The reason `_screenDitherBool` exists: legibility studies need contrast
steps finer than 1/255. Measure the same fine staircase in four
configurations:

```js
const fine = Array.from({ length: 16 }, (_, i) => ({
  fg: 0.5 + i / 1023,
  bg: 0.5,
}));
await __EEcolorProbe.measureTextWithColorCAL({
  pairs: fine,
  samplesPerLevel: 3,
});
```

| Config (URL)                                        | Expectation                                                                  |
| --------------------------------------------------- | ---------------------------------------------------------------------------- |
| none (8-bit baseline — THE negative control)        | staircase: ~4 flat plateaus with 1/255 jumps, at the codes rounding predicts |
| `_needColorFloat16Bool=TRUE` only                   | see Test 7                                                                   |
| `_needColorFloat16Bool=TRUE&_screenDitherBool=TRUE` | monotonic ramp through all 16 levels                                         |

The dither-off baseline is the decisive control: same requests, same
session, same display. If it collapses to the code plateaus while the
dithered run resolves every step, the extra resolution is attributable to
the dither and to nothing else.

**Why there is no frozen-frame photometer control.** Noisy-bit dithering
is spatio-TEMPORAL: even one frozen frame carries the sub-LSB signal in
its _spatial_ average, and a photometer aperture integrates over tens of
thousands of pixels — so freezing the frame would NOT snap the reading
back to an 8-bit level, and that is correct physics, not a failure. What
freezing breaks is _per-pixel temporal_ unbiasedness (each pixel stuck at
one code), which a large-aperture instrument on a uniform field cannot
see. That property is machine-verified instead, by the automated e2e
dither tests: a single drawing-buffer pixel must take multiple values
across 64 frames, and the noise must be independent per device pixel
(`tests/e2e/color-pipeline.e2e.test.ts`). The probe sweeps keep a render
loop alive throughout, so real presentations never freeze in practice.

**Analysis**: regress mean nits on requested value (the display is locally
linear over ±8/1023). Effective LSB = the smallest step whose luminance
increment is statistically resolvable across the 3 repeats (paired t or
just non-overlapping ±2 SD); effective bits = log₂(1/LSB*eff). Accept*:
≥ 10 effective bits with dither at 60 Hz (Allard & Faubert 2008 predict
~2–3 extra bits); Spearman ρ ≈ 1 (strict monotonicity); the dithered
temporal mean unbiased (regression intercept consistent with Test 1).

Also confirm in the CSV that `distinct8BitLevels` > 1 for dithered steps
(the noise is really straddling codes) and = 1 for the baseline.

### Test 4 — Contrast accuracy of the study's actual fg/bg pairs

For the exact pairs of the planned experiment (here, the four
`Test-colorLegibility` conditions):

```js
await __EEcolorProbe.measureTextWithColorCAL({
  pairs: [
    { fg: 0, bg: 1 }, // blackOnWhite
    { fg: 1, bg: 0.004 }, // whiteOnNearBlack
    { fg: 0.45, bg: 0.55 }, // lowContrastGray
    { fg: [0, 0, 1], bg: [1, 1, 0] }, // blueOnYellow
  ],
  samplesPerLevel: 5,
});
```

Then measure each **background alone**
(`measureBackgroundWithColorCAL({levels: [1, 0.004, 0.55, [1,1,0]]})`) and
compute measured Weber contrast `(L_text − L_bg)/L_bg` from the block-text
and background luminances. _Accept_: measured contrast within ±5% of the
value predicted from Test 1's transfer function for every pair; report the
measured contrasts in the paper rather than nominal ones.

### Test 5 — Real letters: coverage must be color-independent

The float path rasterizes glyphs **white** and applies color as a float
uniform, so the glyph texture holds only coverage. Verify with real
letters (photometer sees the space-average of ink and background):

```js
const letters = { text: "DHKNORSVZ", heightPx: 200 };
await __EEcolorProbe.measureTextWithColorCAL({
  ...letters,
  pairs: [
    { fg: 0.2, bg: 1 },
    { fg: 0.4, bg: 1 },
    { fg: 0.8, bg: 1 },
  ],
});
```

_Accept_: after subtracting the background's contribution, measured
luminance is **linear** in the foreground's linear-light value (from
Test 1) — i.e., coverage (the slope) is one constant, independent of
color. Nonlinearity here would mean color changes re-rasterize or re-blend
glyphs, making letter rendering color-dependent — fatal for a color
legibility study. The automated `measureTextInk` tests already check this
at the buffer; this repeats it in light.

### Test 6 — Chromatic pairs and color-space tagging

With the ColorCAL's XYZ output, verify `_needColorSpace`:

```js
const primaries = [
  { fg: [1, 0, 0], bg: 0 },
  { fg: [0, 1, 0], bg: 0 },
  { fg: [0, 0, 1], bg: 0 },
];
// Run once with &_needColorSpace=srgb and once with display-p3
await __EEcolorProbe.measureTextWithColorCAL({
  pairs: primaries,
  samplesPerLevel: 3,
});
```

_Accept on a wide-gamut (P3) display_: sRGB-tagged red measures near sRGB
red chromaticity (x, y ≈ 0.640, 0.330); display-p3-tagged red moves toward
P3 red (≈ 0.680, 0.320); green and blue shift analogously.
_Accept on an sRGB-limited panel_: both taggings land on the panel's own
primaries (the tag cannot add gamut).
_Negative control (both panels)_: achromatic fields (R=G=B) must measure
identical Y and chromaticity under both taggings — the two spaces share
white point and transfer function, which is why grayscale experiments are
unaffected by the tag.

### Test 7 — Float16 alone: what does the compositor deliver?

`_needColorFloat16Bool=TRUE`, dither OFF, fine staircase from Test 3. The
buffer verifiably holds sub-LSB values (automated tests prove it; the
CSV's `bufferMeanR` shows it). The open question is physical: does the OS
compositor/scanout preserve more than 8 bits from an RGBA16F buffer?

_Expected on common 8-bit panels_: an 8-bit staircase — which is exactly
why `_screenDitherBool` exists. _On a 10-bit-effective pipe_ (some
Macs/EDR, 10-bit external monitors, and 8-bit panels whose scaler runs
FRC): finer steps. Native depth vs FRC is indistinguishable from here and
does not matter for experiments — what matters is the **effective
luminance precision**, which this test measures. The browser can only
supply hints, which `report()` now includes (`screenColorDepth`,
`minColor10Bits`, `dynamicRangeHigh`): treat them as context, never as a
measurement — `screen.colorDepth` may report 24 regardless, and
`(min-color: 10)` cannot distinguish native 10-bit from FRC.

**Sizing the dither to what you find.** The noisy-bit rule: the dither
amplitude (`ditherLsb` in `ColorPipeline.js`, compiled default 1/255)
must equal the **output pipe's own quantization step** — 1/255 on an
8-bit-effective pipe, 1/1023 on a 10-bit-effective pipe. The reward is
then ~2–3 further bits of _effective_ precision (≈1/1023 steps from an
8-bit pipe, ≈1/4095 from a 10-bit pipe). Do not set the amplitude to the
_target_ precision: noise narrower than the pipe's quantizer (e.g.
±0.5/4095 into a 1/1023 quantizer) leaves most values snapping
deterministically to the nearest code — biased means, banding back. And
oversizing (1/255 noise on a 10-bit pipe) stays unbiased but adds 4×
more noise than needed.

**Visual display-precision test (automatic).** The sizing above now
happens per session, without a photometer, controlled by the
experiment-wide parameter `_screenMeasurePrecision` (default
`assume8Bit` = no test, keep the 1/255 default; `test1Digit` = one digit
per precision; `test2Digits` = two digits per precision, cutting the
per-level guessing rate from 10% to 1%).
`components/displayPrecisionTest.js` runs the participant-facing check
after camera choice and before RC size/distance calibration (and before
the `_screenColorCheckBool` ColorCAL page, which therefore tests the final
configuration). It **requires a real
float16 (RGBA16F) drawing buffer** and refuses to run without one (records
`displayPrecisionValid=false`, keeps the 1/255 default): on an 8-bit buffer
the sub-8-bit digit steps would be quantized in the browser's own backbuffer
before reaching the display, so the test would characterize the buffer, not
the panel. That is enforced two ways — a compile-time check
(`_screenMeasurePrecision` test modes require `_needColorFloat16Bool=TRUE`) and
the runtime guard (Safari/Firefox/old Chrome can request float16 but not
achieve it). When it runs, with OUR dither suspended — it would synthesize
the very steps being measured (you'd be re-running Test 3) — and float16
carrying values intact through every chokepoint we control, it shows a
number in bold Arial (up to 216 pt, as large as the window allows), fading
from left to right: each precision level
contributes 1 or 2 digits, each drawn one code-LSB — 1/127 (7 bit), 1/255
(8), 1/511 (9), 1/1023 (10), 1/2047 (11), 1/4095 (12) — **above a gray
pedestal**, NOT on true black. The pedestal is the fix for the
profile/black-level dependence: near black those code steps are a minuscule
amount of light whose visibility is dominated by the panel's black level, ICC
profile, and room reflections (a true-black laptop shows nothing; a
mismatched profile lifts the shadows), whereas on an above-toe pedestal
the same code step lands on a steeper, consistent part of the transfer curve
and stays visible on any display. The pedestal is the experiment-wide
parameter `_screenMeasurePrecisionBackground` (default 0.3333, which the
buffer holds as **float16(1/3) = 0.333251953125 exactly**; the value used
is recorded as `displayPrecisionBackground` and in the result JSON, with
`pedestalOnCodeGrid`): a depth-b pipe outputs round(v·(2^b−1)), so the
pedestal must sit ON the pipe's code grid at every plausible depth — the
multiples of 1/3 are the only above-black values on the grid of every even
bit depth (3 divides 2^b−1 for even b), and the compiler cautions about any
other value. A mid-code pedestal silently inflates the reading: the first
cut (0.08 = 20.40 in 8-bit codes, 0.096 codes below the rounding boundary)
promoted the 9-, 10-, and 11-bit digits to full-code jumps on a pure 8-bit
pipe, making an 8-bit display read as 10-bit-effective — Test 9 measured
exactly that on the Windows laptop. Optional **flicker**
(`_screenMeasurePrecisionFlickerBool`, default FALSE;
`_screenMeasurePrecisionFlickerHz`, default 8 complete cycles per second,
at most 30): each digit's color is exchanged with its background's
repeatedly — the ordinary display alternating with a step-colored cell
holding a pedestal-colored digit — since sensitivity to an edge is highest
for contrast that alternates at a few Hz, so fainter steps may become
reportable. Swaps are frame-quantized; the achieved rate is recorded as
`displayPrecisionFlickerHz` (and `flicker.hzMeasured` in the JSON). Each of
the two frames is drawn once, by the float text path, into a float16
texture, and the page then shows one texture or the other, so a swap costs
one sprite instead of a filter pass per digit and a wait for the GPU. The
copies are used only if they match the live rendering value for value on
that computer; the JSON's `rendering` says `prerendered` or `live`. In a
study that calibrates viewing distance the camera is already on, and
RemoteCalibrator's camera loop runs its face model about 30 times a second
on the same GPU. With it running, two MacBooks showed 8 Hz as an irregular
1 to 3 Hz, so the model is paused while this page is up (the JSON's
`faceTrackingPaused` says whether there was a running loop to pause). It still measures a code-space step (what the dither
operates on): `test1Digit` shows 6 digits (typically 4 visible on a
10-bit-effective pipe), `test2Digits` 12 (typically 8). If the pipe resolves
a code step of size v the digit separates from the pedestal (by exactly one
output code, since the pedestal is on the grid); otherwise it quantizes back
to the pedestal and vanishes — so every digit is visible or absent, fading
monotonically left-to-right. A dithered/FRC pipe instead renders every step
faithfully on average and the fade is governed by contrast sensitivity —
either way the faintest fully-reported level bounds the effective precision
from below (perceptual ceiling ~10–11 bits at this pedestal: the 10-bit
step is ~0.6% Weber contrast). The participant copies the fading
number: the typed number appears in the same font and size directly under
it, left aligned and one line below, so each typed digit sits under the
digit it answers (translated instructions:
`EE_typeNumberToMeasurePrecision`, with `EE_LookHere` and `EE_TypeHere` to
the left of the two numbers; on-screen clickable digits 0…9 and a ⌫
button support non-Latin keyboards; digits are LTR in every language).
Each typed digit is scored right or wrong by position. `test1Digit` reports
the highest precision at which that digit and all brighter ones are right;
`test2Digits` reports the highest precision at which both digits are right,
whatever happened at lower precisions (a pair is guessed right only 1 time
in 100). `_screenMeasurePrecisionShow` decides whether the participant sees
the result (`EE_ShowMeasuredPrecision`): `now` shows it live while typing
(for the scientist's own checking; a participant could game it), `later`
shows it after RETURN, with the typed number frozen and its wrong digits
crossed out, and waits for a second RETURN, and `never` does not show it.
Correctly reporting all digits of a level sets a LOWER BOUND on the display's
effective precision — deliberately agnostic about whether that precision comes
from a native ≥10-bit panel or an 8-bit panel with FRC, which is
indistinguishable from here and irrelevant to dither sizing.
`ColorPipeline.setDitherLsb()` then pins the amplitude to the reported
level's step (fallback 1/255 when no level is reported) and
dither resumes. Results CSV: `displayPrecisionValid`,
`displayPrecisionBackground`, `displayPrecisionFlickerBool`,
`displayPrecisionFlickerHz` (achieved rate),
`displayPrecisionTargetString`, `displayPrecisionResponse`,
`displayPrecisionDigitsCorrect`, `displayPrecisionBits`,
`displayPrecisionLsb`, `screenDitherLsb`, the full `displayPrecisionTest`
JSON (which also records the `pedestal`), plus — for EVERY experiment, tested
or not — the browser hints `reportedRGBBits` (= `screen.colorDepth`),
`reportsAtLeast10BitsPerChannel` (= `(min-color: 10)`), and
`reportsHDRCapability` (= `(dynamic-range: high)`); treat the hints as
context, never as a measurement. For claims beyond the digit test, let the
photometer adjudicate (observer contrast thresholds become the ceiling); the
fine staircase of this Test 7 remains the ground truth.

### Test 8 — In-experiment photometry: `measureLuminance` (letter, reading, movie)

`measureLuminance` (off | measure | pretend) samples the ColorCAL **during
stimulus presentation** of a real trial, with `measureLuminanceDelaySec`
and `measureLuminanceHz` setting the first reading and the rate. It is
implemented for `targetKind` `letter`, `reading`, and `movie`
(`components/photometry.js`). Letter and reading are the ones that matter
here: they are drawn by `visual.TextStim` through the canvas pipeline, so
they exercise `_needColorSpace`, `_needColorFloat16Bool` and
`_screenDitherBool` exactly as a legibility experiment does. The movie
plays in an HTML `<video>` element that bypasses the pipeline (see
Caveats), so its block is only a plumbing check.

Connecting follows the in-app page's pattern, because Web Serial's port
chooser should be opened from a windowed page (from full screen, Chrome
drops full screen to show it and the request can stall) and by its own
button's gesture. On any block whose conditions have
`measureLuminance=measure`, leaving the block instructions (Proceed
button, RETURN for letter, SPACE for reading) **leaves full screen and
shows a Connect ColorCAL panel** over the instructions; click **Connect
ColorCAL** and pick the port in the chooser. Nothing re-enters full screen
by itself: once the panel reports the connection, **click Proceed (or
press the key) again** — that gesture returns to full screen and starts
the block. The Resume/Quit pause overlay is suspended from our own exit
until the block starts; a cancelled chooser just leaves the panel for a
retry. Do not also run probe sweeps in the same page session (one serial
reader).

#### Letter: the timeline is the design

A letter trial is background → target → background → response screen, and
three parameters set the three durations, so one trial measures the
background and the stimulus with the instrument settled on each:

| Trial phase                                     | Duration                             | Screen (with `markingFixationDuringTargetBool=FALSE`) |
| ----------------------------------------------- | ------------------------------------ | ----------------------------------------------------- |
| after the crosshair click, before the target    | `markingOffsetBeforeTargetOnsetSecs` | background alone (`screenColorRGBA`)                  |
| target                                          | `targetDurationSec`                  | the target letter (`fontColorRGBA`) on the background |
| after target offset, before the response screen | `markingOnsetAfterTargetOffsetSecs`  | background alone                                      |

Time zero of the luminance CSV is the requested target onset. The first
reading is at `measureLuminanceDelaySec` (negative = during the pre-target
background) and readings repeat every `1/measureLuminanceHz` until target
offset + `markingOnsetAfterTargetOffsetSecs`, when the response screen
takes over (no reading is started after that). Readings are on a grid
anchored at onset + delay; grid points earlier than the trial start are
skipped, so to sample the pre-target background set
`markingOffsetBeforeTargetOnsetSecs ≥ −measureLuminanceDelaySec`.

**A ColorCAL reading takes ≈ 3.3 s** (measured: MES round trip 3.31 s,
independent of light level) and integrates the screen over that span. Two
consequences shape the design. First, readings are sequential, so any
`measureLuminanceHz` above ≈ 0.3 just means back-to-back readings; a grid
point that comes due during a reading is taken as soon as it returns.
Second, a reading requested less than 3.3 s before a phase boundary
straddles it; the CSV labels such rows `mixed` — exclude them. To get two
clean readings per phase, use 8-s phases with a 4-s grid starting 7.6 s
before onset (readings at −7.6, −3.6, 0.4, 4.4, 8.4, 12.4 s, each ending
≥ 0.3 s before the next boundary), as the example table does; 6-s phases
at 1 Hz yield only one clean reading per phase. Each trial saves
`luminances-EXPERIMENT-BLOCK-NAME-TRIAL.csv` to Downloads:

| Column             | Meaning                                                                                                                                                                                              |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `luminanceTimeSec` | seconds since the requested target onset when the reading was requested (negative before it)                                                                                                         |
| `luminanceEndSec`  | when the reading returned; the ColorCAL integrated the screen from `luminanceTimeSec` to here                                                                                                        |
| `phase`            | `beforeTarget`, `target`, `afterTarget` when the screen showed the same thing throughout; `mixed` when a boundary (or the end of the window, where the response screen appears) fell inside the span |
| `luminanceNits`    | CIE Y, cd/m²                                                                                                                                                                                         |
| `xChroma, yChroma` | CIE 1931 chromaticity — the `_needColorSpace` check                                                                                                                                                  |

The results CSV's measured target lateness gives the render lag of the real
onset behind the requested one (a frame or two — irrelevant at this time
scale). The first reading of a phase begins within a second of the screen
change and, in the first run, agreed with the second to within its SD, so
both clean readings can be averaged; if in doubt, use the later one.
Pretend mode records −1 in every measured column.

**Analysis script.** Drop the downloaded `luminances-*` files (CSV or
XLSX) and the run's results CSV into `tools/measureLuminance/` and run
`python analyzeLuminances.py` there (Python 3; openpyxl only for XLSX
input). It excludes `mixed` readings (reconstructing them for files that
predate `luminanceEndSec`), prints per-condition phase means, regresses
the gray staircase against the slope predicted from the display's own
transfer function, compares the primaries with sRGB/P3, reports trialKind
counts from the results CSV, and writes `luminanceSummary.csv` plus a
self-contained `luminanceReport.html` with time courses, the staircase,
and a chromaticity diagram.

**Trial count.** `thresholdPracticeUntilCorrectBool` defaults to TRUE:
until a condition's first _correct_ response its trials are practice and
are retried, so a scientist clicking arbitrary shapes gets ~50% extra
trials. Set it FALSE (as the example table does) so every condition runs
exactly `conditionTrials` trials.

**Make the target the photocell's whole field.** For pure-foreground
readings the target must cover the photocell. Letter identification always
samples a target plus two flanker characters (even when no flankers are
drawn), so the character set needs **three distinct characters**; use three
glyphs that are all solid at the glyph center — full block, black square,
black circle (`fontCharacterSet` = █■●, U+2588 U+25A0 U+25CF; all in
WGL4 fonts such as `fontSource=browser`, `font=Arial`). They share a
baseline, and `targetSizeDeg` is the width of their union bounding box, so
at 8 deg the screen center lies ≥ 1.7 deg inside every glyph. Pin the
size — Quest must not shrink it — with `thresholdParameter=targetSizeDeg`,
`thresholdGuess=8` (deg; the size) and `thresholdGuessLogSd=0.001` (a
prior so narrow that every trial uses the guess); the readings do not
depend on which of the three shapes a trial draws. Real letters work too,
but then the photocell sees the space-average of ink and background, as in
Test 5. Set
`markingFixationDuringTargetBool=FALSE` so the crosshair is not on screen
during the trial, `responseAllowedEarlyBool=FALSE` so the response screen
cannot appear during the measurement, and keep the counter/condition-name
chrome if you like (it draws in a corner the centered photocell cannot
see).

#### `examples/tables/Test-measureLuminanceText.xlsx`

The in-experiment versions of Tests 3 and 6, plus a reading page. Phases
8 s / 8 s / 8 s, `measureLuminanceHz=0.25`, `measureLuminanceDelaySec=−7.6`:
readings at −7.6, −3.6, 0.4, 4.4, 8.4, 12.4 s, two clean ones per phase
(see above); `thresholdPracticeUntilCorrectBool=FALSE`.

- **Block 1** `pretendTiming` (`measureLuminance=pretend`, 2-s phases,
  delay −1.5): no hardware. The CSV must have six rows, times ≈ −1.5,
  −0.5, 0.5, 1.5, 2.5, 3.5 and phases before, before, target, target,
  after, after.
- **Block 2** `bitDepth+0 … +4` (Test 3): a 0.5 background, shape gray
  `0.5 + k/1023`, k = 0…4, 3 trials each. Use each trial's increment —
  its clean `target` reading minus its own clean background readings, as
  the analysis script does — not absolute target luminance: the display can
  drift by more than a 1/1023 step between trials (a 1% jump between two
  states was seen in the second run), which absolute readings carry into
  the staircase and increments cancel. Regress the increments on k: dithered
  (`_screenDitherBool=TRUE`, `_needColorFloat16Bool=TRUE`, as compiled) the
  five levels ascend monotonically with a slope equal to the display's
  luminance change per 1/1023 (predict it from the white and the 0.5
  background: `Y₀.₅·γ/(0.5·1023)` with `γ = log(Y₀.₅/Y_white)/log 0.5`; the
  first run gave 0.142 ± 0.007 vs 0.144 nits per step); the `afterTarget`
  rows give the 0.5 background itself. The undithered control needs no
  recompile: reload the same compiled experiment with
  `?colorPipelineLog=1&_screenDitherBool=FALSE&_needColorFloat16Bool=FALSE`
  (`colorPipelineLog` switches on instrumentation mode, under which the
  `_screen*` URL overrides are honored) and expect the plateaus of Test 3's
  baseline row. Extend the staircase by adding columns.
- **Block 3** `red, green, blue, white` (Test 6): saturated shapes on the
  0.004 near-black background (pure black defeats blackout detection).
  Tagged `srgb`, the `target` rows' `xChroma, yChroma` land near the sRGB
  primaries (0.640, 0.330 / 0.300, 0.600 / 0.150, 0.060); reload with
  `?colorPipelineLog=1&_needColorSpace=display-p3` and on a wide-gamut
  panel red and green move toward P3 (0.680, 0.320 / 0.265, 0.690) while
  white does not move. On an sRGB-limited panel both taggings land on the
  panel's own primaries.
- **Block 4** `readingPage`: a real reading page, sampled once per second
  from the moment it appears until SPACE turns it. This is the plumbing
  check for `reading`: the photocell sees the space-average of text and
  background. Note that ordinary reading takes its text color from
  `markingColorRGBA` (Caveat 2), and that a negative
  `measureLuminanceDelaySec` cannot reach before the page (there is no
  pre-target pause in reading; such grid points are skipped).

#### Movie (plumbing only)

`examples/tables/Test-measureLuminance.xlsx`:

- **Block 1** (`measureLuminance=pretend`): no hardware; every reading is
  −1. Verify timing: `luminance-*.csv` appears in Downloads after each
  trial with `frameTimeSec` and `luminanceTimeSec` both stepping 0…10 s.
- **Block 2** (`measureLuminance=measure`): 11-step gray ramp, 6 s per
  frame (`movieHz=measureLuminanceHz=1/6`), first reading 5 s after step
  onset (`measureLuminanceDelaySec=5`). Verify the luminance column
  reproduces Test 1's transfer function at the movie's gray levels.

Movie CSV columns: `frameTimeSec, movieValue, luminanceTimeSec,
luminanceNits`. The two time columns align only when
`measureLuminanceHz == movieHz`.

### Test 9 — Transfer function & the precision steps: black vs. gray pedestal (in-app)

The photometric counterpart of the visual display-precision test (Test 7,
`_screenMeasurePrecision`): it measures, in light, exactly the codes that
test draws its digits at, and so demonstrates the three facts the test's
design rests on — (a) near black, a code step is a minuscule amount of
light whose size depends on the display and its ICC profile, so digits
on black come and go with the profile; (b) on the gray pedestal the same
code step is a fixed few percent of a comfortable luminance; (c) a pipe
that quantizes to 8 bits resolves NO sub-8-bit step at a base that sits
on its code grid (black, 1/3), but at a mid-code base it promotes them to
whole codes — the artifact that made an 8-bit laptop read as 10-bit when
the pedestal was 0.08.

**Run it** from the `_screenColorCheckBool` page: connect the ColorCAL,
fill **Run label** with the OS display profile in use (e.g. `Color LCD`),
and press Run on "Transfer function & precision steps". Defaults: an
11-level uniform ramp 0→1; base levels `0` (black), `0.333251953125`
(= float16(1/3), the visual test's pedestal — code 84.98 of 255 and
340.92 of 1023, i.e. on both grids) and `0.08` (the first-cut pedestal,
code 20.40 of 255 — mid-code); EasyEyes' dither **suspended** for the run
(as the visual test does — set the field to `on` for a dither control);
3 readings per level; 5 s settling; about 5–6 min. Then change the OS
display profile (macOS: System Settings → Displays → Color profile; try
`Adobe RGB (1998)`), reload, and run again with that profile as the run
label. The test requires the float16 backbuffer (`_needColorFloat16Bool=TRUE`,
Chromium ≥ 122); without it the report carries a red warning, because the
sub-8-bit codes would then be quantized in the browser's own buffer.

**What it presents.** Every level is a text-path █ block (as in Test 3)
whose foreground is `base + step` on a background of `base` — the geometry
of a digit on its pedestal; the photocell sees the "digit ink". For each
base: the base alone, then `1/4095, 1/2047, 1/1023, 1/511, 1/255, 1/127`
added to it (faintest first, so each series ascends). The transfer ramp
uses `fg = bg = code` (a uniform field).

**Report** (`colorcal-test9-transferFunction-<label>-*.zip`):

- _Transfer function_ plot and table, with the fit `nits = a + b·code^γ`
  (a = measured black level). Expect γ ≈ 2.0–2.4 and a > 0; the curve's
  flattest part is at black, which is the whole problem with black-based
  digits.
- _Light added by each step, per base_ (Δ nits vs the base alone). From
  the sRGB curve, on black the 1/127 step is ≈ 1/1640 of white and the
  1/255 step ≈ 1/3300 (a few tenths of a nit on a laptop); on the 1/3
  pedestal the base is ≈ 9% of white and the 1/255 step adds ≈ 2.4%
  (Weber), 1/127 ≈ 4.9%.
- _Each step in units of the 1/255 step at the same base_ — the
  quantization fingerprint, with the ideal `255 × step` line
  (0.06, 0.12, 0.25, 0.50, 1, 2.01):

  | pipe                                                | base on the grid (black, 1/3) | mid-code base (0.08)                                                        |
  | --------------------------------------------------- | ----------------------------- | --------------------------------------------------------------------------- |
  | finer than 8 bits, or dithered (FRC, driver, macOS) | ≈ ideal, proportional         | ≈ ideal                                                                     |
  | pure 8-bit quantizer                                | 0, 0, 0, 0, 1, 2              | **1, 1, 1, (1), 1, 2** — sub-8-bit steps emit a whole code: false positives |

- _Reading_: auto-generated bullets in the run's own numbers (black vs
  pedestal light per step; a per-base verdict; the profile-comparison
  instruction). The verdict rests on the two largest sub-8-bit steps —
  1/511 (0.50 of an 8-bit step) and 1/1023 (0.25): "finer than 8 bits"
  needs both resolved and proportional; "full 8-bit jump" flags the
  mid-code artifact; "8-bit pipe" means 1/511 is absent where a fine pipe
  would have shown it clearly (marginal ~2 SE detections of the tiny steps
  are named as noise/drift); and two guards keep dim bases honest — "below
  noise floor" when not even the 1/255 step resolved (black, typically),
  "inconclusive" when a fine pipe's 1/511 increment would itself be within
  the noise there.

**Across profiles.** Compare the two reports' black rows against their
pedestal rows. A pure-power-law profile such as Adobe RGB (1998) makes
macOS send the panel ≈ 8.8/255 for our 1/127 code, 6.4/255 for 1/255,
4.7/255 for 1/511 — a 4–30× lift that turns sub-8-bit codes into ordinary
8-bit ones (so a "9-bit" visual result under that profile measured the
profile's arithmetic, not the panel) — while the pedestal itself moves by
< 1 code (84.98 → 85.69) and every step shrinks by ≈ 5%. That contrast is
the demonstration.

_Accept_: (a) pedestal rows: the 1/255 and 1/127 steps resolved (Δ > 2 SE)
under every profile, changing by only a few percent between profiles;
(b) black rows: Δ small in absolute terms and profile-dependent between
runs; (c) at the 1/3 base, sub-8-bit steps either unresolved (8-bit pipe)
or proportional (finer/dithered pipe) — never whole-code jumps; at 0.08
on an 8-bit pipe, whole-code jumps. Caveats: the photocell rests on the
screen and so excludes room light — Weber contrast at black therefore
overstates real-room visibility; argue the near-black case from absolute
Δ nits. On OLED/local-dimming panels the base field itself changes the
panel's state; note the display type. CSV adds `series`, `baseCode`,
`stepCode`, `stepLabel` to the `colorcal-text` schema.

### Test 10 — fontTransparency: light proportional to transparency (in-app)

`fontTransparency` mixes the font color with the screen color **on light**
(`components/fontTransparency.ts`): the app converts both colors to light
with the sRGB curve, mixes them, converts the mix back to an RGB value,
and draws the text opaque in that color. Light adds, so each tristimulus
value of the text (X, Y, Z; Y is luminance) should be a straight line in
transparency t,

```
(1 − t) × value(screen) + t × value(font color)
```

from the screen alone (t = 0) to the font color at full strength (t = 1).
That is what makes contrast proportional to transparency, and what keeps a
font color with the screen's luminance at that luminance for every t. The
automated tests (`tests/e2e/fontTransparency.e2e.test.ts`) prove that the
app draws exactly the RGB values the formula gives. This test measures
whether those values give proportional **light** on the display at hand.

**Run it** from the `_screenColorCheckBool` page: press Run on
"fontTransparency linearity". Defaults: white text (`1, 1, 1`) on a black
screen (`0, 0, 0`) at t = 0, 0.1, …, 1; 3 readings per level; 5 s
settling; about 3 min. The test asks the app's own `getDrawnFont` for the
color of each level, so it measures the shipped mix and not a copy of its
formula, and shows that color as a text-path █ block (as in Test 3).

- **Transparencies**: editable; the list must include 0 and 1, the two
  ends of the line. Add values near threshold (e.g.
  `0; 0.01; 0.02; 0.05; 0.1; 1`) to probe the low end.
- **Colors**: enter a study's own `fontColorRGBA` and `screenColorRGBA` to
  check them. For a font color with the screen's luminance the line is
  flat.
- **Control** (`on`): each t between 0 and 1 is measured a second time
  mixed on RGB values, t × font + (1 − t) × screen. That is what a
  stimulus's own opacity (and CSS opacity) gives, and what
  `fontTransparency` did before it mixed on light. About 5 min in all.

**Report** (`colorcal-test10-transparencyLinearity-<label>-*.zip`):

- _Luminance vs transparency_: linear-light mixing, with the R² of its
  least-squares line in the legend; the ideal linear response (the
  straight line between the two measured ends) as a dashed line; and the
  control (RGB-value mixing) when it was measured.
- _Residual analysis_: the luminance residual, measured − ideal, in cd/m²,
  about a dashed zero line. It shows departures that are too small to see
  in the first plot.
- _Departure from the straight line_ of X, Y, and Z, each as a percentage
  of its larger end reading.
- A table per mix: the drawn R, G, B; luminance and its SD; the line; the
  departure in nits and in percent; and the step from the screen as
  measured ÷ ideal (given only when the two ends differ in luminance by at
  least 25% of the brighter one; for a nearly flat line the ratio swings
  on departures of a fraction of a percent).
- _Reading_: the largest departures; R²; whether the departures exceed
  twice their standard error; and, for grays that reach black, the
  display's exponent γ from fitting luminance = black + b·RGB^γ to the
  drawn grays of 0.2 or more, next to the γ an exact sRGB display gives on
  the same values. (Nearer black the sRGB curve is a straight segment, not
  a power law; whether the display follows it there shows in the step from
  the screen at the lowest transparencies.) R² is a coarse measure: a
  display 3% of white off the line still gives R² = 0.999.

**What a departure means.** The mix assumes the sRGB curve, so the line is
exact only if the display, driven through the browser's color management
and its display profile (Caveat 5), follows that curve. A display whose
exponent is below sRGB's comes out brighter than the line at the middle
transparencies; one above it, darker. In the first run (white on black,
float16 and dither on, 2026-12-04) every level was above the line, by at
most 3.0% of white (11 nits at t = 0.5), with steps from the screen 1% to
9% larger than ideal; the fitted γ was 2.11, against 2.19 for sRGB on the
same values.

_Accept_: on a display that follows sRGB, departures within the reading
noise; on one that does not, departures of one sign and a few percent,
explained by the fitted γ. With the control on, the mix on RGB values
departs several times further (white on black on an sRGB display: about
−28% of white at t = 0.5). Report the departures with the stimulus: where
the step from the screen is k times its ideal, the contrast shown is k
times the nominal one. CSV adds `mix` and `transparency` to the
`colorcal-text` schema.

---

## 3. Caveats that bound any conclusions

1. **Movie bypasses the pipeline.** Movies are H.264/HEVC in a `<video>`
   element, not the WebGL canvas: `_screen*` parameters do not apply to
   them. Text (letter, rsvpReading, reading) is rendered by
   `visual.TextStim` through the pipeline — text is both the research
   target and the valid test target, which is why `measureLuminance`
   (Test 8) now samples letter and reading trials.
2. **Ordinary** `reading` **takes its text color from** `markingColorRGBA`**,**
   not `fontColorRGBA` (`components/readingAddons.js`, `_spawnStims`).
   `letter` and `rsvpReading` use `fontColorRGBA`. Until that is unified,
   a reading condition's foreground color must be set via
   `markingColorRGBA` — which also colors fixation marking. Budget for
   this in table design, or ask for the one-line change (it alters
   existing experiments' behavior, so it is deliberately not snuck in).
3. **Instructions are HTML nodes,** not canvas: `instructionFontColorRGBA`
   goes through CSS, not the pipeline. Fine for instructions; never use
   HTML text as a stimulus.
4. **Dither LSB defaults to 1/255 and can be measured per session.**
   When `_screenMeasurePrecision` is `test1Digit` or `test2Digits`, the
   visual display-precision test (Test 7 above;
   `components/displayPrecisionTest.js`) measures the session's
   effective precision at startup and sets the LSB (1/127…1/4095)
   accordingly; `screenDitherLsb` in the results CSV records what was
   in force. With the default `assume8Bit`, or when a participant
   reports no digits, the 1/255 default stands.
5. **The ICC profile is part of the stimulus.** The browser converts the
   tagged buffer to the OS display profile. Changing the profile (or
   letting the OS switch it) changes the light. Record it; re-verify after
   any OS/browser update — rerun Tests 2 and 3 as a 10-minute smoke check.
6. **One serial reader at a time**: don't mix probe sweeps and
   `measureLuminance=measure` in the same page session.

---

## 4. From verification to the legibility study

The compiled skeleton is `examples/tables/Test-colorLegibility.xlsx`
(4 conditions: black-on-white, white-on-near-black, low-contrast gray,
blue-on-yellow; `_needColorFloat16Bool` and `_screenDitherBool` ON; near-black
0.004 instead of 0 because the compiler rightly refuses backgrounds that
defeat blackout detection). Design notes for the real study:

- **Dependent measures.** Foveal acuity (`thresholdParameter= targetSizeDeg`, brief letters — the skeleton), and/or peripheral
  crowding (`spacingDeg`), and/or reading: ordinary `reading` for
  reading speed, `rsvpReading` for RSVP thresholds. Acuity and crowding
  give clean Quest thresholds; reading speed is the ecologically relevant
  endpoint. Measuring two of these on the same fg/bg pairs is a strong
  design (mechanism + application).
- **Contrast series, not just extremes.** The scientific payoff of dither:
  present text Weber contrasts in fine steps (e.g. 10 log-spaced values
  from 0.005 to 1.0 around a mid-gray background) — steps far below one
  8-bit code — and measure threshold vs contrast per color pair.
  Photometer-verify every planned pair with Test 4 **before** data
  collection, and report measured (not nominal) contrasts.
- **Isoluminant chromatic pairs.** For chromatic (e.g. blue-on-yellow)
  conditions, use ColorCAL Y readings to titrate the pair to equal
  luminance (or to a fixed luminance ratio); the pipeline's fine steps
  make the titration precise. Note that individual isoluminance differs
  from photometric; treat photometric isoluminance as the controlled
  variable.
- **Polarity and adaptation controls.** Dark-on-light vs light-on-dark
  differ via pupil size and adaptation, independent of hue. Counterbalance
  polarity across conditions; keep each block's surround
  (`screenColorRGBA`) equal to that condition's background so adaptation
  is stable within block; allow ≥ 30 s adaptation after background
  changes (an instruction screen suffices).
- **Within-observer design.** Color pairs as blocks (adaptation), block
  order counterbalanced across observers (Latin square), ≥ 2 sessions to
  estimate test–retest reliability. With ~35 Quest trials per threshold
  and within-observer threshold SDs of ~0.05–0.1 log units, expect to
  resolve color effects of ~0.05 log units with a handful of observers ×
  repeated thresholds; pilot 2–3 observers first and compute power from
  their observed SDs rather than trusting these priors.
- **Per-session verification.** Every session's results CSV carries the
  `screenColorPipeline` JSON (requested vs achieved + failures). Reject
  sessions where it differs from the registered configuration. For
  in-lab sessions, a 5-minute Test 4 spot check (the study's pairs,
  `samplesPerLevel: 3`) at the start of each testing day catches display
  drift.
- **Remote participants.** You cannot photometer their screens. The
  defensible claim structure is: (a) in-lab, photometer-verified
  characterization of the stimulus (this protocol); (b) remote data with
  the per-session `screenColorPipeline` report, `_needBrowser` gating,
  and the automated capability checks; (c) analysis excluding sessions
  whose reports show failures. For contrast-critical remote work, keep
  contrasts ≥ a few 8-bit LSBs or require dither-capable browsers.

---

## 5. Records to keep per apparatus

One row per (display × OS × browser version × profile): date, Test 1 γ and
black level, Test 3 effective bits (dither on/off), Test 6 primaries
(both taggings), Test 7 verdict, Test 9 step light at black vs. pedestal
and its quantization fingerprint, Test 10 largest departure from the
straight line and fitted γ, ambient conditions. Re-measure after any
change to the row's identity. These records are what turns "the code is
correct" into "the stimulus was what the paper says it was."
