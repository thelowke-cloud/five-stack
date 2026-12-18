# Decisions

Decisions made without being able to ask. Newest at the bottom of each section.

## Setup
- **Project location.** The working directory is already a git repository named `five-stack` (a clone of the GitHub repo, on branch `claude/trusting-cannon-1gi3qe`). Building at its root instead of a nested `five-stack/five-stack`.
- **Pushing.** The brief says "no remote, no push". I commit at every phase and do not push. Note: this run happens in a cloud container that is deleted some time after the session ends, so the commits only survive if the branch `claude/trusting-cannon-1gi3qe` is pushed (one push attempt was refused by the session's permission check, in line with the brief).
- **Stack.** TypeScript 5, Vite 6, Vitest 3, Playwright 1.63 (matches the pre-installed Chromium). No framework for the UI: small DOM helpers.
- **Fonts.** Inter and Space Grotesk taken from the `@fontsource` npm packages (latin subsets, woff2) and served from `public/fonts`. No network at runtime.

## Maps and the spatial sim
- **Map authoring.** A map is a set of named floor rectangles (rooms and corridors) carved out of solid, plus box rectangles for cover. Rooms that should connect overlap; the overlap becomes a doorway node (a chokepoint). Nodes are generated on a lattice inside rooms, at doorways and at the corners of cover boxes, and are named by the room they sit in ("A Door", "Mid", "B Market"). Hand-authoring rooms rather than individual nodes keeps the five maps editable and the graph consistent.
- **Walk edges** are derived: nodes within 7.5 units whose segment keeps 0.6 units of clearance from every wall. Long hops that pass right next to another node are pruned so paths go node to node.
- **Sight edges** are derived with an exact raster traversal (every raster cell the segment touches must be open). The validator re-checks them with an independent 0.03-unit sampler.
- **Movement is on nodes.** A player is only visible, and can only shoot or be shot, while standing on a node. Anyone with a visible enemy stops at the node they reached. So every kill happens between two dots standing on two nodes joined by a sight edge, and the line the viewer flashes is that edge. Players mid-edge are not visible to anyone: edges are short (under 7.5 units, about 3 seconds of walking at most) so this simplification is rarely visible.
- **Duels** are resolved by time-to-kill: reaction time (aim), turn time (facing vs. game sense), shooting time (weapon tier, armour, aim), log-normal noise (consistency). Whoever's shot lands first wins; others can join, so trades and crossfires fall out naturally. Holding an angle, peeker's advantage, flashes, recon, traps, low HP and stun all change the times, nothing rolls a winner directly.
- **Utility** is placed with an error that grows steeply as the utility stat falls (0.35 + 7.5·((100-util)/100)^1.6 units). Low-tier smokes routinely miss the line they were meant to cut; high-tier smokes land. This is how "utility is used badly by everyone at the bottom" comes out of the sim rather than out of a tier modifier.
- **Decision tick is 0.2 s.** Movement and shot times are exact; only decisions (who has seen whom) are taken on the tick. Halved the cost of a round versus 0.1 s with no visible change.
- **Viewer time compression.** The viewer plays sim time through a piecewise-linear map: stretches with no contact, utility, plant or defuse run fast, everything within ~1 s of an action runs near real time. The map is scaled so each round takes 8 to 12 seconds at 1x.
- **Easing.** Each continuous movement ("leg", a run of edges with no stop) uses a trapezoid speed profile (0.3 s accel/decel). Peak speed is at most 1.5x the leg's average speed; the invariant tests allow exactly that.
- **Rank names.** The brief itself uses "Immortal 3", so the ranked ladder is Iron, Bronze, Silver, Gold, Platinum, Diamond, Ascendant, Immortal (1-3) and a top tier called **Apex** (not the real game's name for it).
