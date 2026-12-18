# Progress

## Phase 1: Engine (in progress)
- Done: seeded RNG, injected clock, types, 16 invented agents with kits and season patches, 48 traits with mechanical effects, 5 hand-authored maps compiled to walk/sight graphs, map tactics (lanes, holds, peeks, smoke spots, post-plant spots), spatial round sim with full event log.
- Verified: `tests/maps.test.ts` (map validator) passes on all 5 maps. Round sim runs ~1-2 ms/round.

## Phase 2: Viewer harness (in progress)
- Done: timeline model (shared with tests), canvas renderer, playback controller, `viewer.html` harness, contact-sheet capture script.
- Verified: invariant tests pass at 300 rounds/map (2000 pending).
