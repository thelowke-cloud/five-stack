# Viewer notes

How the map viewer was checked and what changed because of it.

## Method
- `viewer.html` is a standalone harness: pick map, seed and level, play, pause, 1x/2x, skip to next kill, scrub.
- `scripts/contact-sheets.mjs` drives it with Playwright: for 5 rounds on every map it captures a frame every 0.5 display seconds and assembles one sheet per map in `screenshots/viewer/`. I opened every sheet, and single frames at 2x for detail.
- `tests/viewer-invariants.test.ts` runs 2,000 rounds per map (10,000 total, ~22 s) through the same timeline code the renderer uses and checks: dots stay in walkable space at every 50 ms sample, average leg speed never exceeds max speed and eased peak speed stays within 1.5x of it, every move follows a walk edge, every kill is between two dots standing on nodes joined by a sight edge with no active smoke or wall crossing it and with an unblinded shooter, dead players never move, aim, shoot, plant or throw, event times strictly increase, and the alive count on screen equals the sim's after every kill and at the end.
- `tests/variety.test.ts`: on every map, 100 rounds must use 4+ distinct openings (they use 10-20), round lengths must spread (sd > 8 s, short and long tails), every round must play in 8-12 s at 1x, and the first attacker's route must differ across rounds.

## What I saw and what I changed
1. **Attackers stacked on one dot.** Three players walked to the same staging node and sat on top of each other. Lanes now carry up to five staging spots near the stage point, all out of sight of the site, and any destination already claimed by a teammate is swapped for a free neighbouring node.
2. **Smokes landed on top of the defenders.** Smoke targets were the hold nodes themselves, which looked like the defender was standing in a cloud. Smokes now go 35% of the way from the hold toward the door, cutting the sight line instead.
3. **Single-file into the mid sightline.** Whole teams walked down a long corridor in front of a mid holder and died one at a time. Lanes that pass a long mid sightline now get an early smoke on it from whoever has a spare.
4. **Spawn-to-spawn sightlines.** The first kill on Saltworks and Kiln happened half a second in, spawn to spawn, straight down mid. Mid corridors on Saltworks, Kiln and Bellhouse were turned into doglegs, spawns got a wall in front of the corridor mouth, Quarry's spawn exit was moved off axis. A validator test now fails if any attacker spawn node sees a defender spawn node or a site.
5. **Quarry was a shooting gallery.** First contact at 3 s, attackers won 15% of rounds. Rebuilt it: two big open sites and a central plateau, still the most open map, now with a first contact around 14 s.
6. **The dropped spike was never picked up.** The fetcher was re-routed by the next execute call. The fetch is now sticky and passes to the next nearest attacker if the fetcher dies.
7. **The spike looked like a lime dot.** At 180 px thumbnails gold and lime are close. The spike is now a larger diamond with a dark outline; a carried spike is a small gold core inside the carrier's dot.
8. **Dots idling in the open.** Staging, hold and post-plant spots now prefer nodes that hug a wall or a box.
9. **Bugs the invariant tests caught:** a duelist's dash produced a jump between two non-adjacent nodes (dash now re-paths from where it lands); utility could be thrown in the same tick after its owner had already been shot (shots now resolve before scheduled actions); a smoke landing between target acquisition and the shot let a kill go through the smoke (the line is re-checked at the instant of the shot); sight edges grazing a box corner (sight is now an exact raster traversal).

## Still not right
- Rushes still bunch up in narrow mains; that is roughly what rushes look like, but four dots touching reads as one blob at 360 px.
- A player walking between nodes cannot be seen. Edges are short so it rarely shows, but occasionally a dot visibly walks past an enemy's line of sight without a fight.
- Default rounds have a quiet middle (staging for 30+ seconds). Time compression shrinks it, but those rounds still feel slower.
- Side balance per map at equal skill (level 60), after the final tuning:

  | Map | Attack rounds won | Character |
  |---|---|---|
  | Longreach | ~58% | Long rotate. Defenders arrive late |
  | Kiln | ~52% | |
  | Bellhouse | ~41% | |
  | Saltworks | ~32% | Retakes are too easy here; only 43% of plants win |
  | Quarry | ~27% | Open sites favour holders |

  Teams swap sides at half time, so matches stay fair. Saltworks and Quarry still need geometry work: more cover on the attacker side of the sites.
