# G4 G1.3 P3 — Handle/resource lifecycle, 100 real cycles (committed `b0f862b3`, round 32)

## Method

- `GetProcessHandleCount(GetCurrentProcess())` of the host process, sampled every 10 cycles
- 20 warmup cycles first (one-time koffi/JIT costs must not count as leak)
- Then **100 real spawn/stop cycles**, every 10th a failure path (missing exe)
- `WorkerRegistry.pruneTerminal()` + `activeCount` added (terminal records can never
  resurrect; emitted events stay the durable record)

## Measured (P3-REPORT)

```
{"cycles":100,"failureCycles":10,
 "handleBaseline":202,"handleFinal":217,"handlePeak":217,"handleDelta":15,
 "samples":[202,202,217,217,217,217,217,217,217,217,217],
 "rssDeltaMB":5,"activeWorkersFinal":0}
```

| Metric | Value | Reading |
| --- | --- | --- |
| baseline handles | 202 | after warmup |
| peak | 217 | reached at sample 3 |
| final | 217 | **flat tail: last 9 samples identical** |
| tail spread | 0 | within tolerance 4 |
| rss delta | 5 MB | over 120 spawns |
| active workers after each cycle | 0 | registry returns to zero |

## Verdict logic

A per-cycle handle leak would grow ~linearly (+90+ over 100 cycles). The plateau at
217 from cycle 20 onward proves **no unbounded handle growth** — the +15 step is one-time
lazy init, then steady state. Test asserts: tail flat ≤4, final ≤ peak, active count 0.

## Verification

```
worker-host: Test Files 4 passed, Tests 22 passed (22)
  (12 registry + 7 G1.2 acceptance + 2 G1.3 P1/P2 + 1 G1.3 P3 100-cycle)
tsc -b worker-host: exit 0
```

## G1.3 remaining

- P0 crash window create→assign (STARTUPINFOEXW / PROC_THREAD_ATTRIBUTE_JOB_LIST audit)
- P4 host-crash matrix (dispose vs TerminateProcess(host) vs crash at checkpoints)
