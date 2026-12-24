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
