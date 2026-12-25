# AI Agent Playtest Summary

Updated: 2026-12-21T11:29:30.621Z

## [AI] Keeper — World & UI
- **Verdict:** ISSUES_FOUND
- **ON (working):**
  - [ON] Bell interaction triggers ring_bell on stone surface
  - [ON] West house door opens via open_house_west interaction
  - [ON] Player enters house, moves 4.583 units, and lands grounded on wood floor
  - [ON] Settings modal opens on Tab key
  - [ON] No console errors or warnings
- **OFF (issues):**
  - [OFF:high] Pause overlay does not appear after pressing Esc (src/ui/pauseOverlay.js or src/input/inputHandler.js) — pauseOverlay.visibleAfterEsc is false
  - [OFF:medium] Player is not grounded when ringing bell or opening door (src/player/playerController.js or src/interaction/interactionValidator.js) — bellInteract.grounded=false and doorOpen.grounded=false at y=15.08
  - [OFF:low] Zero movement distance for bell and door interactions (src/interaction/interactionRange.js) — bellInteract.movedDist=0 and doorOpen.movedDist=0
