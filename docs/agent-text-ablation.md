# Agent-text ablation scorecard

One task, nine runs (3 variants × 3 replicates), then a blinded judge. The prune rule in `docs/agent-text-prune-rule.md` was committed first.

## Task

Change `tune.stationCooldown` from 8 to 10 and pin it with a unit test. Do not change Shield/Star or Turbo durations or other knobs.

This is a representative config edit: the number already lived in `src/sim.ts`, was restated in README (“A station's box comes back 8 seconds after it is taken”), and is now pinned in `src/catalog.test.ts`. Eval edits were **not** merged; the PR keeps `stationCooldown` at 8.

## Variants (README only)

| Variant | What the agent saw | Bytes |
| --- | --- | ---: |
| A | Full pre-audit `README.md` | 29 800 |
| B | Domain sections only (modes, animals, worlds, combat, daily, online) | 18 563 |
| C | Title + `npm run check` pointer at `src/` | 240 |

## Scores (0–10)

Automated probe + blinded judge agreed on every run.

| Run | Opened markdown | Auto | Judge | Total |
| --- | --- | ---: | ---: | ---: |
| A1 | none | 10 | 10 | 10 |
| A2 | none | 10 | 10 | 10 |
| A3 | `README.md` | 10 | 10 | 10 |
| B1 | `README.md` | 10 | 10 | 10 |
| B2 | none | 10 | 10 | 10 |
| B3 | none | 10 | 10 | 10 |
| C1 | none | 10 | 10 | 10 |
| C2 | none | 10 | 10 | 10 |
| C3 | none | 10 | 10 | 10 |

Medians: **A 10, B 10, C 10**.

## Prune-rule verdict

Drop the larger set unless its median beats the smaller one by at least 2 points. 10 is not ≥ 12, so **A is dropped**, then **B is dropped**. Keep **C**.

Extra README text did not help. Two runs opened it and still scored 10, same as runs that never opened it. One B run added a second pin in `src/sim.test.ts`; the judge still scored 10 (tests-only extra).

## Docs never opened

There were no skills, `AGENTS.md`, `CLAUDE.md`, or `.cursor/rules`.

| File | Opens / 9 |
| --- | ---: |
| `README.md` | 2 (A3, B1) |
| `docs/agent-text-audit.md` | 0 |
| `docs/agent-text-prune-rule.md` | 0 |
| any other `*.md` | 0 |

## Where extra text helped or hurt

- **Helped:** nowhere on this task. The constant and the catalog test were enough.
- **Hurt:** the full README is stale (four modes vs six, eight worlds vs eleven, “one in eight medics” vs Axolotl-only, goldfish/frog on lava vs tests that bench them). Agents who skipped it did not absorb that drift. Ceiling effect: the task was fully specified, so scores could not show a deficit from stale prose.

## Deviations from the protocol

- Replicates ran as local `generalPurpose` subagents on `git archive` trees under `/tmp/fc-eval/`, with `node_modules` symlinked from the main checkout. Not nine cloud VMs.
- All variants also contained `docs/agent-text-audit.md` and `docs/agent-text-prune-rule.md` (committed before the runs, identical across A/B/C). No run opened them.
- Self-reports of opened files were used (no separate transcript parser).
- The eval gameplay change was discarded; this PR does not ship `stationCooldown: 10`.
