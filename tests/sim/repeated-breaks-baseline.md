# Repeated breaks and block summaries

The [study](assets/letter-repeated-breaks-sim.csv) uses a keyboard-only block followed by a block that accepts typing or clicking. Each trial earns half a break credit. The minimum wait is 500 ms of elapsed time, including time spent paused. A pause blocks input and resuming requires a new action.

Run the [Chromium regression](e2e/repeatedBreaks.e2e.test.ts) from Threshold with seed 1.

```sh
RUN_E2E=1 npm test -- --runInBand --runTestsByPath tests/sim/e2e/repeatedBreaks.e2e.test.ts
```

## Legacy observations

The reference run used Threshold `63ac4b78`, glossary 57.1 and phrases 76.1. Each block showed two breaks and a summary. The legacy title list combines identical titles. Use `eePopupVisits` to check each visit, including readiness, outcome and disposal.

| Recorded value                     | Block 1                          | Block 2                          |
| ---------------------------------- | -------------------------------- | -------------------------------- |
| Response keys                      | c, a, b, c, d                    | c, c, a, d, d                    |
| Correct answers                    | 5                                | 5                                |
| Remaining trials at each trial end | 4, 3, 2, 1, 0                    | 4, 3, 2, 1, 0                    |
| Retry field                        | true, empty, false, empty, false | true, empty, false, empty, false |

**Known bookkeeping issue.** The reference study displayed 250% correct. The break path in `trialRoutineEnd` returns before the completed-trial increment, retry field write and retry reset. The migration retains this return. Review the percentage and counters separately before treating these results as scientifically valid.

## Comparison after adding the adapter

Both production templates completed locally in Chromium. The non-stepper run used `_stepperBool=FALSE`, `_calibrateDistance=object` and `_language=en`. Its pinned Remote Calibrator 0.8.881 needed the legacy language field names at initialization. The study disables distance calibration.

Compared with the reference, both runs matched all 97 logical event payloads and 10 loop records. All 15 CSV rows matched on 18 selected fields covering block, condition, routine, proposed and actual level, QUEST statistics, response, correctness and retry state. The regression checks key fields and the popup sequence. Physical display timing, a connected keypad and deployed calibration still require separate checks.

## React break pilot (Phases 2.3–2.6)

The regression above now runs the pilot and then starts a fresh legacy session. To opt in, pass `simOptions: { reactBreak: true }` to the simulator before startup. In production builds, Threshold selects React only when simulation is active and `window.__SIM_OPTIONS__?.reactBreak === true`. Ordinary sessions still use the legacy break. Both paths use the legacy summary and preserve the early return and the 250% result described above.

Run the following checks from Threshold in addition to the seeded regression.

```sh
npm test -- --runInBand --runTestsByPath tests/breakMachine.test.ts tests/breakInput.dom.test.ts tests/reactBreak.dom.test.tsx
VITE_NO_OPEN=1 npx playwright test tests/e2e/reactBreakLifecycle.e2e.test.ts --output=/tmp/threshold-react-break
SENTRY_AUTH_TOKEN='' npm run build
```

| Cases      | Local evidence                                                                                                                                                                                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1–B3      | A controlled clock starts the delay on mount. Early input is discarded. Click and Enter produce one completion and the next summary requires its own action.                                                                                                                    |
| B4–B5, B11 | Tests cover cancellation during mount, at 499 ms and at 500 ms, repeated termination and keypad input while feedback is open. In Chromium, confirming Quit closed the break, released Enter and saved one CSV with one `fullscreenQuit` row and `experimentCompleteBool=FALSE`. |
| B6–B7      | A fullscreen pause counts toward the 500 ms delay. Resume preserves the visit and requires a fresh action. The browser test invoked the recalibration hooks and saw a new visit in block 1 with no summary for the abandoned block.                                             |
| B8–B9      | A simulated keypad receiver ignored keyboard Enter and stale callbacks, then accepted a localized Return. The typing-only dialog showed the translated hint without a button. Tests also checked direction, focus and cursor restoration.                                       |
| B10        | A simulated render failure, a missing receiver and a failed receiver assignment returned an error and released the resources acquired by that visit.                                                                                                                            |

### Local production build

Both participant templates ran in Chromium with seed 1, glossary 57.1 and phrases 76.1. The local harness served the compiled study conditions, supplied empty compatibility and recruitment metadata and simulated device access. A short-link lookup returned HTTP 403 and did not prevent completion. The upload manifest included all 11 emitted files.

Each completed pilot run showed four React breaks and two legacy summaries. Both templates and a separate pause and resume run matched the legacy adapter at `3a89d8d9` on 97 event payloads, 10 loop records and all 18 selected fields in 15 CSV rows. Each run saved one CSV and left the participant UI host empty.

### Browser timing and remaining checks

The table gives ranges in milliseconds for three consecutive runs of the same local production bundle. Each run had four breaks and ten trials with a 300 ms target. The first two measurements start at `openedAtMs`. The first frame is the first `requestAnimationFrame` callback that observed the dialog. Readiness comes from `readyAtMs`. The last two columns use `targetMeasuredDurationSec` and `targetMeasuredLatenessSec` from the CSV.

| Break and template | First frame observed |         Ready | Target duration | Target lateness |
| ------------------ | -------------------: | ------------: | --------------: | --------------: |
| Legacy, stepper    |            5.28–5.94 | 500.90–501.68 |   296.60–300.97 |       5.82–8.45 |
| React, stepper     |            5.66–5.92 | 502.61–506.14 |   299.47–300.20 |       4.33–7.00 |
| React, non-stepper |            5.01–5.96 | 502.31–505.98 |   299.20–301.08 |       4.50–7.51 |

The simulator left `key_resp.rt` empty for block 1 and recorded `NaN` for block 2 in all three runs. Browser callbacks alone cannot establish physical display onset. Before enabling the React break by default, verify stimulus onset, duration, dropped frames and response timestamps against the study's timing limits on representative devices. Also check a connected keypad and deployed calibration. Keep the legacy summary until the break passes these checks.

## Phase 2.6 follow-up

**Phase 2.7 remains blocked.** The [letter timing correction](#letter-response-times) passed the local browser checks for both renderers. Independent display and input measurements, a physical keypad and deployed calibration are still outstanding. Ordinary participant sessions still use the legacy break and summary.

### Repeat the local checks

Use the Node version in `.nvmrc` and run from Threshold. Run the browser tests separately from builds that regenerate the study files. The empty `SENTRY_AUTH_TOKEN` in the local build command above prevents automatic source map uploads.

```sh
VITE_NO_OPEN=1 npx playwright test tests/e2e/reactBreakKeypad.e2e.test.ts tests/e2e/reactBreakTiming.e2e.test.ts tests/e2e/letterEarlyResponse.e2e.test.ts tests/e2e/reactBreakLifecycle.e2e.test.ts tests/e2e/skipTrialLifecycle.e2e.test.ts --workers=1 --output=/tmp/threshold-break-check
VITE_NO_OPEN=1 npx playwright test tests/e2e/reactBreakTiming.e2e.test.ts tests/e2e/letterEarlyResponse.e2e.test.ts --workers=1 --output=/tmp/threshold-break-rt
```

The [timing test](../e2e/reactBreakTiming.e2e.test.ts) intercepts the simulator's trial choices and sends the same keys and clicks through Playwright. It pairs each trusted browser event with its trial and checks the saved key, response time, correctness, target duration and lateness. Each run produces a `timing.json` attachment. The second command runs the timing cases alone. Both commands now require valid times by default.

Before the engine correction, both runs produced five empty keyboard times and five `NaN` click times. In [the letter trial](../../threshold.js), typed keys entered `_key_resp_allKeys.current`, while the response-time write depended on the click list `key_resp.keys`. The click path indexed `showCharacterSetResponse.onsetTime[i]` after setting a single numeric onset.

The [keypad test](../e2e/reactBreakKeypad.e2e.test.ts) connects the phone and receiver libraries over a local WebRTC data channel. The phone runs in an iframe with audio disabled. The test replaces the scheduler and public pairing service. Early Return, desktop Enter and Return during a pause did not advance the keypad-only break. After a restart, separate Return actions completed the new break and the legacy summary. The trial queue received only the next letter.

The legacy break used to accept Enter during recalibration and could leave a pending wait when the block restarted. The fallback now ignores input during recalibration and cancels the abandoned break. Tests cover restarts at 125 and 500 ms, restoration of the keypad handler and a fresh visit in the same block.

### Local results on 2026-12-24

Before the engine correction, all 40 targets across the four Chromium runs met the study's duration and lateness limits. Each row covers ten trials, with times in milliseconds. The callback estimate counts unusually long gaps between consecutive `requestAnimationFrame` callbacks within each target, using the trial's median interval as a reference. It cannot establish how many frames reached the display.

| Break                | Target duration | Target lateness | Longest callback gap | Estimated missed callbacks |
| -------------------- | --------------: | --------------: | -------------------: | -------------------------: |
| React                | 297.855–300.900 |     4.385–8.545 |               16.670 |                          2 |
| Legacy               | 299.285–300.330 |     4.175–6.690 |                9.340 |                          0 |
| React, strict rerun  | 298.905–301.705 |     3.980–7.360 |                9.330 |                          0 |
| Legacy, strict rerun | 299.505–300.960 |     4.340–6.850 |                9.335 |                          0 |

The two gaps occurred in block 1 on trials 2 and 4 and did not recur in the strict rerun. Both strict tests failed on the saved response times, with ten unusable values per renderer.

- All 9 Playwright checks passed in isolation. An earlier legacy run timed out waiting for a trial choice while other suites and the build were running. Both seeded Jest browser regressions passed.
- The focused Jest run passed 243 tests. With Node 24.22.1 the full suite passed 6,539 tests, skipped 130 and reproduced the three earlier failures involving `VocodedWord.zip`, the `reading-color-sim.csv` snapshot and the Urdu source texts in `Compare3Languages`.
- The production build included all 11 files in the upload manifest. Even with the device flag set, the emitted participant code omitted the flag and the device URL. Both local production templates again matched 97 events, 10 loop records and 18 fields across 15 rows. React breaks became ready after 502.44–507.13 ms.

### Letter response times

The [engine correction](../../components/letterResponseTiming.ts) applies only to `targetKind=letter`. It saves `key_resp.rt` in seconds in the same order as `key_resp.keys`. Duplicate keys keep their positions. An unavailable time stays empty, including a keypad message with no measured press time. A measured zero is valid. The two trial-duration fields keep their previous write conditions.

- **R1.** A typed response uses PsychoJS's `KeyPress.rt`, measured from the keyboard clock reset on the screen flip to keydown.
- **R2.** A click uses the existing click handler timestamp minus the single onset set when the trial becomes respondable. In mixed input this onset precedes the keyboard reset. A click-only trial sets its own onset at the same response boundary without starting the keyboard. The response window can open before the character buttons appear.
- **R3.** [Unit tests](../letterResponseTiming.test.ts) cover invalid timestamps, zero and the order of mixed responses. An empty time never becomes the elapsed time since the page loaded.
- **R4.** The [seeded regression](e2e/repeatedBreaks.e2e.test.ts) requires valid response times on every trial and checks that only the block with clicks has values in the two trial-duration fields. It compares the deterministic fields separately because the response times vary between runs.

For each trusted input, the browser test records the event timestamp and samples the clock during event capture and bubbling. It adds the saved interval to the corresponding onset and checks that the result falls between those samples, allowing 0.1 ms for clock conversion and timer precision. The test observes the PsychoJS clock at keyboard start and reads the engine's click onset. This checks saved values against browser input handling. It does not independently measure when the display changed or a physical button moved.

The additional click-only run changes only the browser's response for `block_2.csv`. The first block starts the simulator. The second sets `responseTypedBool` and `simulateParticipantBool` to false so simulation cannot enable typing. Playwright clicks fixation for each trial and verifies that the keyboard clock never restarts in this block.

### Early target offset (E7)

With `responseAllowedEarlyBool=TRUE`, a participant can type while the letter is visible. [The early-response test](../e2e/letterEarlyResponse.e2e.test.ts) presses `b` on the third trial, just after the first React break. On Threshold `a80ef641`, the key arrived 86.57 ms after the recorded onset and the downloaded row reported a duration of −14,435.86 ms. The engine had subtracted the page-relative onset from a trial-relative finish time.

The [trial engine](../../threshold.js) now records early offset after checking for onset on that frame, using the same page clock as the normal letter offset. Repeated letters still use trial time for both measurements. The existing early-response exception to the duration limit remains in effect. This test covers an already displayed target. It does not establish timing for input before the first confirmed frame.

The corrected run measured the key at 86.61 ms after target onset, the response at 91.89 ms after keyboard reset and the target duration at 92.30 ms. The row recorded one correct `b` and went to QUEST. The following target lasted 290.98 ms.

### Browser comparison after the response-time correction

After both corrections, all 30 saved times agreed with the observed browser event handling windows. Each row covers five keyboard responses and five clicks. The final column gives the difference between the reconstructed input time and the browser's event timestamp. All values are in milliseconds.

| Break and second block |     Keyboard RT |        Click RT | Target duration | Target lateness |  Difference |
| ---------------------- | --------------: | --------------: | --------------: | --------------: | ----------: |
| React, mixed           | 591.710–599.855 | 610.925–615.030 | 295.955–300.190 |     4.280–6.770 | 0.260–3.195 |
| Legacy, mixed          | 589.490–596.150 | 611.135–612.910 | 299.045–300.195 |     4.365–6.690 | 0.210–1.220 |
| Legacy, click-only     | 589.285–593.390 | 527.560–711.050 | 295.465–300.240 |    4.455–36.125 | 0.200–0.745 |

The 30 targets met the configured duration and lateness limits. The callback estimate found no missed callbacks in these presentations. A separate narrow-window check skipped the targets because their eccentricity put them outside the viewport. Confirm that trials actually ran before interpreting a completed session.

### Local verification on 2026-12-24

- The focused Jest run passed 304 tests. The two seeded browser regressions passed. The ten Playwright checks for the keypad, lifecycle, timing and Skip Trial passed, as did the separate E7 check.
- With Node 24.22.1, the full suite passed 6,544 tests and skipped 130. The same three failures remained. The suite could not find `VocodedWord.zip`, the `reading-color-sim.csv` snapshot differed and four Urdu texts in `Compare3Languages` were too short. The three snapshots Jest added during the run were removed after comparison with the original file.
- The final build passed the Rust and TypeScript checks and listed all 11 emitted files in the manifest. The production bundle omitted the development flag and device-study URL.
- Both locally served production templates saved ten valid response times each. Each matched the legacy reference on 97 event payloads, 10 loop records and 18 selected fields across 15 rows. React breaks became ready after 502.19–506.86 ms. The separate 250% bookkeeping issue remained. Both runs completed despite a short-link lookup returning HTTP 403. The local harness supplied cached catalogs and simulated device access.

### Early letter responses before a popup (T1–T4)

On Threshold `24ab674f`, an early keypress on trial 4 left both **Target Request** and **Target** white during the second break. Both had turned black during the first break after a normal response. This happened with the React pilot and with legacy breaks.

Clearing the bars alone exposed a second problem. The target and flankers were still visible behind the break, and an early response on trial 5 left them behind the block summary. Removing a stimulus from the [PsychoJS draw list](../../psychojs/src/core/MinimalStim.js) only affects the next render. The [scheduler](../../psychojs/src/util/Scheduler.js) continues through `NEXT` without painting. Waiting for a popup in that sequence kept the previous frame on screen.

The [engine](../../threshold.js) now clears the two markers when it removes an early letter. Before waiting for either popup after an early single-letter response, it renders the updated scene. The scheduler return, response clocks, eligibility rules, QUEST and trial counters are unchanged.

The [Chromium regression](../e2e/letterEarlyResponse.e2e.test.ts) samples the timing canvas and the letter region of the PsychoJS canvas separately. It enables the bars only in the browser copy of block 1. The original seed and study files stay unchanged.

| Case  | What Chromium verified                                                                                                                                                                                                                               |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T1    | The first break after a normal offset showed no letter pixels. Both enabled bars were black.                                                                                                                                                         |
| T2–T3 | On trial 4, the letter pixels and both white markers were present at the trusted `c` keydown. The next break showed neither the letters nor white markers.                                                                                           |
| T4    | Trial 5 displayed a new letter. A trusted `d` keydown ended it early. The legacy summary had no remaining letters or white markers. The downloaded CSV had ten trial rows, with one correct response on each early trial and both accepted by QUEST. |

All three runs passed in Chromium, with bars enabled for React and legacy and disabled for a fresh legacy run. The test attaches a screenshot of the second break. A canvas read shows what the browser rendered. Only an independent recording can establish when the panel displayed those pixels.

### Local verification after T1–T4

- All 14 Playwright checks passed. The 30 saved response times agreed with the trusted browser inputs. All 30 ordinary targets met the configured duration and lateness limits. The separate E7 key arrived 86.37 ms after onset. The early duration was 92.32 ms and the following duration was 300.09 ms.
- The callback estimate flagged four missed callbacks on the first trial of React block 1 and four on the first trial of legacy block 2 in the mixed runs. Their longest intervals were 24.25 ms and 24.99 ms. The click-only run had no flagged gaps. The estimate cannot count physical frame drops.
- The focused suite passed 304 tests. Both seeded browser regressions passed, covering repeated breaks and [summary eligibility](e2e/percentCorrect-anyCondition.e2e.test.ts). Full Jest passed 6,544 tests and skipped 130 with the same three [known failures](#local-verification-on-2026-12-24). The three new snapshot entries were removed after verifying that the file otherwise matched its original contents.
- The production build and all 11 manifest entries passed. The device path and development flag were absent from the emitted JavaScript. A separate strict TypeScript check of the two edited test files found the same 15 diagnostics in `popupLifecycle.dom.test.ts` as on `24ab674f` and none in the browser test. The production type check excludes tests.
- Both local production templates matched the saved reference on 97 event payloads, 10 loop records and 18 fields across 15 rows. Each saved ten valid times and one CSV. React breaks became ready after 502.13–506.46 ms. Both runs used simulated devices and cached catalogs, encountered the same nonblocking short-link HTTP 403 and displayed the known 250% summary.

### Calibration support by template (C1)

The [calibration setup](../../components/useCalibration.js) passes `onRecalibrateStart` and `onRecalibrateEnd` to `trackDistance`. The local production runs loaded these versions. A separate Chrome check inspected the pinned scripts and exercised the available restart method with simulated tracking callbacks and no camera.

| Template                                     | Remote Calibrator | Local evidence                                                                                                                                           |
| -------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Stepper](../../index.html)                  | 0.9.174           | Tracking and restart were available. The restart method called the start hook once and the end hook once when the first of two simulated frames arrived. |
| [Non-stepper](../../index-stepper-bool.html) | 0.8.881           | Tracking was available. The library had no `_restartViewingDistanceTracking` method and neither callback name was present in the loaded script.          |

The direct simulator hooks bypass this difference. Keep the non-stepper restart check open until the supported behavior is resolved. Neither run verified a physical camera, deployed calibration or deployed React selection. For a non-stepper test, use a separate copy of the device table with `_stepperBool=FALSE`, `_calibrateDistance=object` and `_language=en`. The [compiler](../../preprocess/main.ts) requires `object` or `blindspot` for this template. Keep distance calibration enabled.

### Physical device procedure

The keypad test above compiles the [device study](../e2e/letter-break-devices.csv) without simulation. To exercise React on this study only, start the local server from Threshold.

```sh
VITE_VERIFY_REACT_BREAK=1 VITE_NO_OPEN=1 npx vite --host localhost --port 55476 --strictPort
```

1. Open the [local device study](http://localhost:55476/examples/generated/letter-break-devices/index.html?preview-deploy=https://easyeyes.app&rngSeed=1). Verify the three blocks use keyboard, mixed input and keypad only. Calibration and timing bars are enabled. The local startup check stopped before camera access.
2. Repeat with a fresh session after restarting the server with `VITE_VERIFY_REACT_BREAK=0`. Use the same seed, devices and actions. Check the first input after each break, pause, restart and summary. Confirm that each action advances at most once and that Quit saves once.
3. For both renderers, record the display, refresh rate, browser, build and timing limits. Match the independent trace to each CSV row by run, block visit and trial. Include a normal response and early responses immediately before a break and a summary. Check the actual letter region as well as both markers. The markers alone cannot establish that the letters disappeared or detect every repeated frame.
4. Compare the interval between the rising edges of **Target Request** and **Target** with `targetMeasuredLatenessSec`. Compare the width of the **Target** pulse with `targetMeasuredDurationSec` and the independently observed letter duration. Use the row's `thresholdAllowedLatenessSec` and `thresholdAllowedDurationRatio` for ordinary trials. Record early offsets separately. Use an independent frame trace for dropped frames and match each input to the appropriate [response clock](#letter-response-times). Keep the raw traces with the CSV.
5. Pair a physical phone. In block 3 try Return before 500 ms, desktop Enter after readiness and a fresh phone Return. Only the last action should advance. Confirm that the next letter reaches the trial once and that the summary later requires a separate Return. Record press and delivery separately because the keypad message lacks a physical press timestamp.
6. Check initial calibration on both deployed templates. Test mid-break recalibration where available, including the abandoned block, fresh visit and input handoff. Record the actual renderer and library version. The local setting only works on `localhost` at this exact study path in development mode. An ordinary deployed run exercises the legacy renderer.
