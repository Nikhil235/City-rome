# Physics & Collision Fixes — Terraced River City

Date: 2026-12-25
Follows: `reports/physics-audit.md` (PHY-01 … PHY-16)

## Implemented fixes

| ID | Fix |
|----|-----|
| PHY-01 | Real yaw-aware OBB collider per vehicle (`VehicleManager` + `registerObbCollider`). Player capsule separates from car OBBs (with sliding) and cars collide with props, entities and each other. |
| PHY-02 | Driven-car movement uses swept OBB tests + binary-search time-of-impact + depenetration/sliding against voxels, props, other cars and entity hulls instead of 4 point probes. |
| PHY-03 | Vehicle exit searches safe standing positions around the car body (`findSafeStandPosition`, floor/space/penetration checks) instead of blindly dropping the player at `y=15.1`; wall/tower exits no longer embed or lift the player. |
| PHY-04 | 1.05 auto-step removed; step-ups only occur while airborne from a jump (grounded movement cannot climb 1-block walls, fence posts or railings). |
| PHY-05 | Central entity-hull registry (`EntityHull`) with separation for player, NPCs, agents, animals and mobs; vehicles consult the same provider (`setEntityColliderProvider`). |
| PHY-06 | AI traffic gets look-ahead collision checks (voxels/props/cars/player/NPCs/entities), brakes/waits, yields and turns around cleanly; lane changes drift instead of teleporting; recycle validation uses the same collision/ground checks. |
| PHY-07 | Chase camera sweeps from the car to the desired camera point using `raycastWorld` (voxels + props + vehicles + entities), retracts to the first hit minus a safety margin, and relaxes back when clear. |
| PHY-08 | Vehicles sample ground support under wheels/bumpers, climb allowed curbs/stairs with gravity, settle on floors, float on water, and spawn/exit at the supported height. |
| PHY-09 | Unloaded/pending chunks no longer answer with terrain-only ghost blocks (unknown = solid barrier). Player, vehicles (driven/parked/AI), NPCs, agents, animals and mobs only simulate in loaded areas (`isAreaLoaded`); respawn/fast-travel await chunks around the destination. |
| PHY-10 | PropsManager registers full colliders: tree trunks, merged fence panels, lantern bodies/posts, yaw-aware boats/carts, dock crates, waterwheel hulls, windmill base/tower/roof/hub and bell body. |
| PHY-11 | Jump/gravity uses closed-form vertical integration with deliberate values (`v0 = 7.4`, `g = 24` → apex ≈ 1.14 blocks) so jump height is frame-rate independent. |
| PHY-12 | Car enter prompt uses distance to the car OBB (not centre), same-floor check, clear `raycastWorld` line of sight, facing-aware score shared with NPC/station prompts, and is suppressed for the driven car. |
| PHY-13 | Driving never runs on-foot physics while a modal is open; the car coasts with zero input, the player model stays hidden and the chase camera remains active. |
| PHY-14 | One shared `raycastWorld` (voxels + prop boxes + vehicle OBBs + entity hulls) drives block breaking, placement, station prompts, tree punching and mob/animal hit checks; `isCellOccupied` extends placement occupancy to all entities and vehicles. |
| PHY-15 | Item/XP magnet pull only applies when a clear `raycastWorld` line exists from drop to player chest (voxels, props, vehicles). |
| PHY-16 | Arrows use a swept segment each frame against voxels, props and vehicle OBBs (with player capsule sweep), so they stop on thin obstacles instead of tunnelling. |

## Browser verification (Playwright, Chromium, port 5188)

- **Jump (PHY-11):** tap Space at `(0.5, 15.0, 10.5)` → apex `1.140` blocks; returns grounded at `y=15.00`.
- **Car prompt (PHY-12):** facing parked Vice Coupe at body distance 2.35 / 2.05 → `Drive Vice Coupe`; facing away → none; body distance 2.55 (centre distance 4.5) → none; while driving → `Exit Vice Coupe`.
- **Unified ray (PHY-14):**
  - ray toward ground through parked car hits `obb car_10` at dist 2.99 and yields no voxel hit; clear lane hits ground block `(0,14,39)`.
  - mining behind car leaves ground blocks unchanged; clear-ground mining breaks `(0,14,39)`.
  - placement inside player cell `(0,15,10)` rejected; placement on clear cell `(0,15,7)` succeeds (`0 → 8`).
  - station prompt works (`Use Crafting Table`, `Open Chest`); with prop `cart_1` between player and chest, first hit is `prop cart_1` and no station prompt appears.
  - tree trunk ray hits `prop tree_-1,2_0`; three punches show toast `Tree felled! Check sapling & logs.`
- **Drop magnet (PHY-15):** XP orb 1.5 blocks away on open ground → level `0 → 2`; orb on opposite side of parked car (4.3 blocks through OBB) → level unchanged `2 → 2`.
- **Arrows (PHY-16):** arrow fired at fence: health unchanged; arrow fired in open at player: health `-3`, player lands grounded at `y=15.00`.
- **Chase camera (PHY-07):** stationary horizontal camera distance ≈ 7.4. During pulsed drive turning the car so the camera desired point lies inside the tower at `x=6`: camera retracted to `(5.71, 17.92, 43.93)` (just outside wall, dist 6.34, sweep hit wall) and min sampled distance 3.46; after turning away camera extended back to dist 7.43; zero samples inside solid blocks.
- **Map while driving (PHY-13):** map open (`worldmap-overlay` visible) while driving: car coasted `z 45.37 → 47.69`, speed `7.23 → 2.61` with W ignored; player `y` stayed `15.00`, grounded; camera stayed chase camera; after closing map + brake, exit placed player grounded at `(2.95, 15.00, 48.37)`.
- **AI traffic (PHY-06):** player placed in lane ahead of `car_0` → car waited (`aiWait > 0`), reversed direction (`dir -1 → +1`) and drove off; minimum front-bumper gap `3.70`, no overlap.
- **Earlier verified in this fix cycle:** entity separation (PHY-05: player stops at 0.65 from Mira), fence/cart prop collision (PHY-10: fence stops at `x=9.03`, cart at `z=7.81`), fast-travel landing grounded (PHY-09: `(64.50, 15.00, 98.50)`).
- **Console:** 0 errors, 0 warnings across verification runs.

## Final gates

- `npx tsc --noEmit` — pass
- `npm run build` — pass (only Vite chunk-size advisory)
- `npm run test:e2e -- all` — pass (movement `9.95` blocks, wall stop `x=-10.66`, console 0/0, pause overlay)
