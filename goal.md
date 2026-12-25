# GOALS.md

## Vision (read-only)
Blocky forest village like the reference image; free roaming, no loading screens.

## Non-goals
- No multiplayer. No new dependencies without logging them in PROGRESS.md.
- Never edit GOALS.md, tests/, or main branch.

## Rules for the agent
- Work on ONE goal at a time, top to bottom by priority.
- A goal is done only when its Check command passes.

## Goals

### P0 — Core
- [ ] G1 Player movement
  - Given the game loaded, when I hold W for 2s, then the player moves forward ≥ 8 blocks.
  - Given a wall in front, when I hold W, then the player's position does not pass through it.
  - Check: `npm run test:e2e -- movement`
- [ ] G2 No errors
  - Given a fresh load, then the console shows 0 errors and 0 warnings after 10s.
  - Check: `npm run test:e2e -- console`
- [ ] G3 Pause and resume
  - Given pointer lock is active, when Esc is pressed, then a "Paused" overlay shows; clicking resumes.
  - Check: `npm run test:e2e -- pause`

### P1 — Performance
- [ ] G4 Frame rate
  - Given render distance 8, when walking for 30s, then average FPS ≥ 60 and draw calls < 300.
  - Check: `npm run bench`
- [ ] G5 Load time
  - Given a cold start, then the first playable frame appears in < 5s.
  - Check: `npm run bench -- load`

### P2 — Look and feel
- [ ] G6 Visual match
  - Given the spawn point, when a screenshot is taken, then it is saved to /shots for human review (no auto-pass).
  - Check: human review

## Done
(Agent moves finished goals here with date and commit hash.)