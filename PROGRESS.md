# Progress

## Phase 1: Engine — done
- Seeded RNG, injected clock, types, 16 invented agents with kits and season patches, 48 traits, 5 maps compiled to walk/sight graphs, map tactics, spatial round sim with event log.
- Verified: `tests/maps.test.ts` (validator + spawn exposure) passes on all 5 maps.

## Phase 2: Viewer harness — done
- Timeline model shared with tests, canvas renderer, playback controller, `viewer.html`, contact sheets in `screenshots/viewer/`.
- Verified: invariants at 2,000 rounds/map pass; variety test passes; contact sheets inspected (see VIEWER_NOTES.md).
