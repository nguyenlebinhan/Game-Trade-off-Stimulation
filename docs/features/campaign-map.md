# Scenario selection and learning progression

## Learning flow

The campaign map lets the learner choose a workload scenario before entering its first level. Each scenario has a deterministic default workload and a four-stage learning path:

1. **General**: inspect a fixed workload and identify the bottleneck.
2. **Guided trade-offs**: compare a small set of architecture changes.
3. **Self-configure**: choose components and capacity under constraints.
4. **Deep dive**: reason about latency, retries, consistency, and failure recovery.

Flash sale is currently the only available scenario. Team chat and Video platform remain visible but disabled until their distinct gameplay is ready. In an available scenario, General introduces the workload and bottleneck diagnosis. Guided trade-offs requires a run for scale-up, a read replica, and sharding, then asks the learner to review a side-by-side result comparison. Self-configure raises traffic and asks the learner to build a healthy design within a 20-unit cost budget. Deep dive adds a 2.5× workload with skewed shards, a bounded database queue, and a 1,000 ms timeout; learners must rebalance traffic and configure enough capacity to clear errors and queued work. Each stage unlocks after the previous stage is completed, with per-stage progress saved locally.

## Scenario defaults

- **Flash sale**: read-heavy store workload at an elevated, steady request rate.
- **Team chat**: write-heavier message workload.
- **Video platform**: strongly read-heavy catalog workload.

These are teaching presets for the deterministic engine, not production benchmarks. General-level request rate, read/write mix, and database capacities are fixed to its level preset even when older saved settings exist. Changing scenario loads that scenario's General preset. Current scenario selection and per-scenario first-level completion are saved locally.

## Accessibility and persistence

- The map is a responsive, keyboard reachable modal with focus trapping, Escape dismissal, and focus restoration.
- Scenario choices expose their selected state to assistive technology.
- Scenario selection and stage completion are stored in the current browser only; no account sync is provided.
- The existing completion condition remains a healthy after-state with zero errors and zero queued work.
