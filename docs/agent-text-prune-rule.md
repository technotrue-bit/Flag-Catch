# Agent-text prune rule

Committed before any ablation run.

**Rule:** drop the larger text set unless its median score beats the smaller one by at least 2 points.

Scores are 0–10. Variants:

- **A** — full agent-facing prose (the current root `README.md`)
- **B** — domain-only (modes, animals, worlds, combat, daily, online; no look/feel/layout/status)
- **C** — minimal root (title, how to run `npm run check`, pointer at `src/`; no skills or extra docs)

Compare medians in this order: if median(A) < median(B) + 2, drop A in favor of B; then if median(winner) < median(C) + 2, drop down to C. Ties go to the smaller text.
