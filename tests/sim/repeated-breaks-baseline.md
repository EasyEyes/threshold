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
npm run build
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

**Phase 2.7 remains blocked.** Both renderers lost response times even when Chromium delivered the input. Independent device measurements and deployed calibration are still outstanding.

### Repeat the local checks

Use the Node version in `.nvmrc` and run from Threshold. Run the browser tests separately from builds that regenerate the study files.

```sh
VITE_NO_OPEN=1 npx playwright test tests/e2e/reactBreakKeypad.e2e.test.ts tests/e2e/reactBreakTiming.e2e.test.ts tests/e2e/reactBreakLifecycle.e2e.test.ts tests/e2e/skipTrialLifecycle.e2e.test.ts --workers=1 --output=/tmp/threshold-break-check
EE_REQUIRE_RESPONSE_TIMES=1 VITE_NO_OPEN=1 npx playwright test tests/e2e/reactBreakTiming.e2e.test.ts --workers=1 --output=/tmp/threshold-break-rt
```

The [timing test](../e2e/reactBreakTiming.e2e.test.ts) intercepts the simulator's trial choices and sends the same keys and clicks through Playwright. It pairs each trusted browser event with its trial and checks the saved key, correctness, target duration and lateness. Each renderer produces a `timing.json` attachment. The first command reports unusable response times. The second requires a finite, non-negative `key_resp.rt` on every trial.

Both runs produced five empty keyboard times and five `NaN` click times. All ten input events in each run had timestamps after the response controls opened. In [the letter trial](../../threshold.js), typed keys enter `_key_resp_allKeys.current`, while the response-time write depends on `key_resp.keys.length`. The click path indexes `showCharacterSetResponse.onsetTime[i]` after setting a single numeric onset. Review these engine paths separately before changing recorded data.

The [keypad test](../e2e/reactBreakKeypad.e2e.test.ts) connects the phone and receiver libraries over a local WebRTC data channel. The phone runs in an iframe with audio disabled. The test replaces the scheduler and public pairing service. Early Return, desktop Enter and Return during a pause did not advance the keypad-only break. After a restart, separate Return actions completed the new break and the legacy summary. The trial queue received only the next letter.

The legacy break used to accept Enter during recalibration and could leave a pending wait when the block restarted. The fallback now ignores input during recalibration and cancels the abandoned break. Tests cover restarts at 125 and 500 ms, restoration of the keypad handler and a fresh visit in the same block.

### Local results on 2026-12-24

All 40 targets across both Chromium runs met the study's duration and lateness limits. Each row covers ten trials, with times in milliseconds. The callback estimate counts unusually long gaps between consecutive `requestAnimationFrame` callbacks within each target, using the trial's median interval as a reference. It cannot establish how many frames reached the display.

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

### Physical device procedure

The keypad test above compiles the [device study](../e2e/letter-break-devices.csv) without simulation. To exercise React on this study only, start the local server from Threshold.

```sh
VITE_VERIFY_REACT_BREAK=1 VITE_NO_OPEN=1 npx vite --host localhost --port 55476 --strictPort
```

1. Open the [local device study](http://localhost:55476/examples/generated/letter-break-devices/index.html?preview-deploy=https://easyeyes.app&rngSeed=1). Verify the three blocks use keyboard, mixed input and keypad only. Calibration and timing bars are enabled. The local startup check stopped before camera access.
2. Repeat with a fresh session after restarting the server with `VITE_VERIFY_REACT_BREAK=0`. Use the same seed, devices and actions. Check the first input after each break, pause, restart and summary. Confirm that each action advances at most once and that Quit saves once.
3. For both renderers, record the display, refresh rate, browser, build and timing limits. Compare independently measured first frames, stimulus onset, duration, dropped frames and input times with the trial rows. Keep the timing evidence with the CSV for each run.
4. Check pairing and Return on a physical phone. Verify calibration and a mid-break recalibration on deployed participant templates before changing the default. The local setting only works on `localhost` at this exact study path in development mode.
