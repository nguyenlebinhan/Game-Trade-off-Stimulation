# Feature 8 — Campaign completion persistence

## Acceptance criteria

- General is marked `COMPLETED` after the learner observes the default workload, identifies the database bottleneck, tests an architecture change, and reaches zero errors and queue.
- Guided trade-offs completes after choosing one architecture strategy and running a comparison.
- Self-configure completes after a run with zero errors and queue within the 20-unit cost budget.
- Deep dive completes after a run with zero errors and queue, an even shard distribution, a bounded queue, and a timeout of at most 1,000 ms.
- Each stage's completion is stored locally and restores after reload; stages unlock in order within each scenario.
- Missing, malformed, or non-boolean completion data safely means incomplete.
- Reset clears scenario and completion state, providing a clear local reset path.
- Reset clears the current scenario's saved configuration and all four stage completions.

## Scope and verification

Progress is intentionally local to this browser. A saved scenario alone remains `IN PROGRESS`.

```bash
npm test
npm run build
```
