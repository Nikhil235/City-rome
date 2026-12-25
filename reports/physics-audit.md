# Physics & Collision Audit — Terraced River City

Date: 2026-12-23
Scope: player movement, voxel/prop collision, vehicles (driven + AI), entity collision, camera occlusion, chunk-streaming effects on physics, interaction/raycast queries.
Method: source audit of `src/player/Collision.ts`, `PlayerController.ts`, `src/entities/VehicleManager.ts`, `src/world/ChunkManager.ts`, `PropsManager.ts`, `terrainGen.ts`, `terrainGen` layout, `src/main.ts`, `Interactables.ts`, `VoxelBuilder.ts`, `NpcManager.ts`, `MobManager.ts`, `AnimalManager.ts`, `DropManager.ts` + live repro in headless Chromium (Playwright) against the Vite dev server.
Status: **Audit only — no game code changed.**

Severity: Critical = physics broken in normal play / explains the reported "pass through cars, mount walls"; High = clearly wrong behaviour players hit regularly; Medium = real bug, narrower trigger; Low = edge case / fidelity.

| ID | Severity | Bug | How confirmed |
|----|----------|-----|---------------|
| PHY-01 | Critical | Player walks through all cars (parked & AI); driven car drives through parked cars | In-game |
| PHY-02 | Critical | Driven-car collision is 4 point probes: nose clips ~1 block into walls, no push-out/slide, ignores props/entities/cars, tunnels at speed | In-game + code |
| PHY-03 | Critical | Exiting a car into a wall embeds the player in geometry, and the Y-resolver lifts them to the rooftop ("mount walls") | In-game (tower exit → y=45 roof) |
| PHY-04 | Critical | Step height 1.05 climbs full 1-block walls, fence posts, bridge railings without jumping; diagonal stairs climb 2 blocks in one frame | In-game |
| PHY-05 | High | Player passes through NPCs, agents, animals, mobs; entities pass through each other | In-game (walked through Mira) |
| PHY-06 | High | AI traffic has zero collision (world/props/cars/player); teleports sideways on grid turns | Code |
| PHY-07 | High | Chase camera has no occlusion, clips through walls/buildings | Code |
| PHY-08 | High | Vehicles locked to y=15: cannot climb any 1-block curb/step/terrace, hover over water, exit always spawns at y=15.1 | Code + observed |
| PHY-09 | High | Unloaded/pending chunks report terrain-only blocks: ghost walls/houses, embedding when chunk loads, bad raycasts/A* | Code |
| PHY-10 | High | Missing/mismatched prop colliders: fence rails, carts, dock crates, boats, lanterns, waterwheels, windmills, bell; tree box mismatch | In-game + code |
| PHY-11 | Medium | Jump apex is frame-rate dependent and above design (1.54–1.79 measured vs 1.47 theoretical) | In-game |
| PHY-12 | Medium | Car enter prompt ignores walls/facing, 4.6 radius from car centre, top priority in interactables | Code |
| PHY-13 | Medium | Driving + open modal runs on-foot physics at the car position and makes the hidden player model reappear | Code |
| PHY-14 | Medium | Block break/place/interaction rays ignore props, vehicles, mobs, animals; occupancy only checks NPCs/agents | Code |
| PHY-15 | Low | Item/XP magnet pull moves drops through walls (no horizontal collision check) | Code |
| PHY-16 | Low | Arrows only test the voxel at their centre; pass through props/vehicles; can tunnel | Code |

---

## Critical

### PHY-01 — Player passes through every vehicle; driven car passes through other cars
**Evidence (in-game):**
- Walked straight through the parked Vice Coupe at `(5, 40)` and parked Ocean GT at `(5, 55.5)` — the player can stand inside the car body while the "E Drive …" prompt is showing.
- Drove the Vice Coupe south along `x=5` from `z=40` to `z=98.48`: passed through the parked car at `(5, 55.5)` without slowing or deflecting.

**Root cause:**
- `VehicleManager` only builds render meshes/spawns cars (`src/entities/VehicleManager.ts:134–166`); it never registers collision boxes.
- `collectSolidBoxes` (`src/player/Collision.ts:23–51`) collects only solid voxels plus `chunks.getPropBoxesNear()`. No vehicle is ever a prop box.
- The driven-car check (`VehicleManager.ts:280–284`) also uses `chunks.isSolid` only.

**Impact:** cars are visual ghosts for the player, NPCs, mobs, AI traffic and other cars. You cannot take cover behind a car, stand on it, or be blocked by it. Walk-through also lets the enter prompt appear while already overlapping the car.

**Fix direction:** give every car a collider (ideally an OBB or an AABB updated whenever `x/z/yaw` change, registered through `chunks.addPropBox('car_'+id, …)` or a dedicated vehicle-collider list merged in `collectSolidBoxes`). Exclude the driven car when testing its own driver. Handle the player standing on / being pushed by a moving car (or at least push-out horizontally).

---

### PHY-02 — Driven-car collision is 4 axis-aligned point samples
**Evidence (in-game):**
- Reversed the Vice Coupe into the Main South Gatehouse east tower (wall face `z=29`): the car centre stopped at `z≈29.90` while the body (half-length 1.95) reached `z≈27.95` → the nose penetrated **1.05 blocks** into the tower. Speed flipped to 0; no depenetration, no slide.
- Same run passed cleanly through a parked car (PHY-01).

**Root cause** (`src/entities/VehicleManager.ts:277–291`):
```ts
const nx = c.x - Math.sin(c.yaw) * c.speed * clampedDt;
const nz = c.z - Math.cos(c.yaw) * c.speed * clampedDt;
const blocked =
  this.chunks.isSolid(Math.floor(nx + 0.9), Math.floor(c.y + 0.5), Math.floor(nz)) ||
  this.chunks.isSolid(Math.floor(nx - 0.9), Math.floor(c.y + 0.5), Math.floor(nz)) ||
  this.chunks.isSolid(Math.floor(nx), Math.floor(c.y + 0.5), Math.floor(nz + 0.9)) ||
  this.chunks.isSolid(Math.floor(nx), Math.floor(c.y + 0.5), Math.floor(nz - 0.9));
```
- Probes are in **world X/Z**, not the car's local axes; the body is 1.9 wide × 3.9 long (half-extents 0.95 × 1.95, corner radius 2.17), but probes are only 0.9 from centre. Head-on clipping up to 1.05 blocks; corner-first (45°) clipping can exceed ~1.2 blocks.
- Only probes at `c.y + 0.5`; ignores overhangs/ceilings and anything below/above that layer.
- Only `isSolid` voxels: no prop boxes, no vehicles, no NPCs/agents/animals/mobs/player.
- No substepping/sweep: top speed 24 u/s × dt clamp 0.05 = **1.2 blocks per step**, larger than the 0.9 probe offset and able to hop thin walls/props when frames are slow.
- Response is only `c.speed = -c.speed * 0.25`; the position is not corrected, there is no wall sliding and no minimum-translation push-out. Holding throttle at a wall produces repeated bounce/jitter while embedded. Turning while embedded rotates the body inside the wall.

**Impact:** car body regularly clips into buildings/walls; cars drive through each other, props and characters; wall contact feels sticky/bouncy; no sliding along walls.

**Fix direction:** test the car's actual oriented footprint (OBB vs voxel grid + prop AABBs + vehicle list + entity hulls), at several heights (bumper, beltline, roof). Substep motion to ≤0.3–0.4 block per test; compute time-of-impact or minimum translation vector, push out, slide along the wall, and only cancel the normal velocity component (plus a small restitution). Keep testing the *current* pose for penetration so a car that is already overlapping can recover.

---

### PHY-03 — Car exit embeds the player in geometry → physics lifts them to the roof ("mount walls")
**Evidence (in-game repro):**
1. Enter the parked Vice Coupe at `(5, 40)`.
2. Drive forward and back up toward the downtown tower (wall starts at `x=6`, spans `z=38..50`), stop at `(4.43, 15.00, 45.40)`, yaw `-0.61`.
3. Press `E` to exit. `exitVehicle` puts the player at `(6.15, 15.10, 46.60)` — inside the tower.
4. 120 ms later: `y=25.00`. ~374 ms after exit: **`y=45.00` (rooftop)**, where the player stays grounded.

**Root cause:**
- `VehicleManager.exitVehicle` (`src/entities/VehicleManager.ts:214–222`) hard-codes `sideX = c.x + cos(yaw)*2.1`, `sideZ = c.z - sin(yaw)*2.1`, `y = METRO_GROUND_Y + 1.1` with no clearance check. `main.ts:675–682` just copies that into `player.position`.
- `Collision.ts` Y-axis pass (`src/player/Collision.ts:213–236`): when `dy < 0`, every solid overlapping the player's swept box with `s.maxY > resolvedY` sets `resolvedY = max(resolvedY, s.maxY)` and `grounded = true`. There is no check that the block top is near the feet.
- `collectSolidBoxes` only scans blocks overlapping the current box (feet → head). So each frame the Y-resolver snaps the player to the top of the tallest wall column in the current vertical slice, the next frame scans the next slice, and the player **elevators up the column** (≈5 blocks/frame at 20 fps) until reaching the roof.
- Any other unvalidated position write triggers the same: teleports, `PlayerController.standUp()` offset (`PlayerController.ts:178–184`), future spawn points, save/load or fast travel if a stop is ever blocked.

**Impact:** this is the concrete "mount walls" path. Exiting beside a wall/building/tree/prop can snap you inside it and rocket you to the top of a tower or house.

**Fix direction:**
1. Safe exit: probe candidate exit spots (left, right, front, back, offsets 1.4–2.6) with the full player box at car ground height; pick the first non-overlapping, supported spot; otherwise fall back to the car roof or refuse to exit with a toast. Reuse the same helper for `standUp`, respawn, teleport and load.
2. Depenetration: if a box overlaps solids, push out **horizontally** along the minimum-overlap axis/nearest free direction; never resolve an embedded body vertically upward.
3. Downward Y resolve: only land on a top if it is at/below the feet + small tolerance, and pick the **highest top that is still below the feet**, not `max()` over the whole body. Blocks whose tops are far above the feet must be ignored by the downward pass.

---

### PHY-04 — Step height 1.05 lets the player walk up 1-block walls, fences and bridge railings; diagonal double-step gains 2 blocks/frame
**Evidence (in-game):**
- Walked onto a fence post (top `y=16.02`) from the plaza and across it without jumping.
- Walked straight up onto the Market Bridge railing (`z 1.6 → y 16.0`) and off the far side into the river (fell to `y=9.0`).
- Stairs, diagonal `W+D`: per-frame `maxStepUp = 2.00` blocks (two 1-block stair steps in a single frame) vs `1.00` for straight `W`.
- Verified not climbable head-on (good news): city walls (~7 high), gate towers, house walls, retaining walls, town hall, downtown towers — walking + jumping into them raises the player at most ~1.6 (single jump) and never mounts them.

**Root cause:**
- `PLAYER_STEP_HEIGHT = 1.05` (`src/config.ts:15`) is larger than a full voxel (1.0) and larger than the 1.02 fence post (`PropsManager.ts:580, 602–606`). `tryStepUp` (`Collision.ts:100–124`) accepts any solid whose top is `≤ py + 1.05`.
- In `moveWithCollisions`, the X pass (`Collision.ts:152–161`) and the Z pass (`Collision.ts:194–203`) both gate on the same `wasGrounded` argument; each can call `tryStepUp` and raise `py`. A single call can therefore climb two 1-block steps diagonally.
- The same function is used by NPCs, agents, animals and mobs, so they inherit the 1.05 step and double-step too.

**Impact:** every 1-block-high edge is auto-climbed without jumping: bridge railings (no longer protect from falling into the river), single-block walls/parapets, fence posts, curbs. Combined with the jump (PHY-11) players can mount 1.5–2 block ledges and chain onto low roofs. Diagonal stair traversal snaps two blocks per frame.

**Fix direction:** separate "climb stairs" from generic step-up. Either give staircases a half-block/ramp collider (preferred; keeps walking smooth with a 0.5–0.6 step height) or explicitly mark stair blocks and allow 1.0 only there. Set generic `PLAYER_STEP_HEIGHT` to ~0.6 so 1-block walls/railings block. Make fences/bridge railings ≥1.5 blocks tall with colliders covering the full rail length. In `moveWithCollisions`, consume the step: pass `wasGrounded && !steppedUp` to the second axis and don't allow step-up while airborne.

---

## High

### PHY-05 — Player and entities pass through each other
**Evidence (in-game):** walked straight through Mira at `(-9.15, 3.14)` from `x=-10.75` to `-6.38`.

**Root cause:** entity managers (`NpcManager`, `AgentAvatarManager`, `AnimalManager`, `MobManager`, `VehicleManager`) never add collision or separation. `collectSolidBoxes` only knows voxels + prop boxes; `PlayerController.update` has no entity push-out. NPCs/animals/mobs only collide with the static world via `moveWithCollisions`.

**Impact:** characters are intangible; the player can stand inside NPCs/mobs, NPCs walk through the player and each other, and mobs can overlap the player while attacking.

**Fix direction:** add capsule/AABB separation: player vs static/kinematic entities (push the player out; optionally nudge NPCs/animals slightly), NPC/agent/animal steering treats the player and cars as obstacles, mobs stop at the player's hull.

---

### PHY-06 — AI traffic ignores all collision
**Root cause** (`VehicleManager.ts:298–344`): AI cars advance `nx/nz` with no voxel, prop, vehicle, player or NPC checks. The only "collision" is `isInOldTownCore(nx, nz)` → instant 180° flip (`c.yaw += Math.PI`, skipping the move). Grid turns snap the lane offset (`c.x = cellX*32 ± 1.5` or `c.z = …`, lines 337–338), teleporting the car sideways by up to ~1.5 blocks. `recycleCarNearPlayer` (224–250) teleports distant cars to lane cells at fixed `y=15` with only an Old-Town/35-block-distance check.

**Impact:** AI cars pass through parked cars, the player (who also has no collision, PHY-01), each other, props; lane snaps can put a car into obstacles; no yielding/braking.

**Fix direction:** reuse the swept car collider from PHY-02 for AI movement; brake/stop on obstacle and wait; avoid snapping (interpolate turn arcs); check recycled spawn cells for occupancy.

---

### PHY-07 — Chase camera has no collision
**Root cause** (`VehicleManager.ts:347–358`): fixed `dist=7.4`, `cy = c.y + 3.2`, position lerped toward the target, no raycast. The on-foot third-person camera does use `raycastCameraDistance` (`PlayerController.ts:618`, `Collision.ts:260–278`), the car camera does not.

**Impact:** driving beside buildings, under the gatehouse, along walls or near trees puts the camera inside geometry, showing interiors/void and hiding the car.

**Fix direction:** sweep a sphere/ray from the car (`c.x, c.y+1.4, c.z`) to the desired camera point against voxels + prop boxes + vehicles; retract to the hit distance minus a 0.3 margin and lerp toward that safe distance; optionally pull the camera down if the roof is hit.

---

### PHY-08 — Vehicles are pinned to `y = METRO_GROUND_Y + 1`
**Root cause:** `VehicleManager.ts:146, 156, 240` spawn/recycle cars at `y=15`, `update` never changes `c.y`, probes sample `c.y+0.5` (lines 281–284), `exitVehicle` always returns `y = 15.1` (line 221). There is no gravity, ground sampling or wheel support.

**Impact:**
- The probe layer `y=15.5` treats any 1-block rise (curb, raised pavement, step, Old Town terrace) as a solid wall, so cars cannot climb even a single-block step/terrace.
- If a car reaches non-solid low areas (river/quay edge, if reachable), it hovers at `y=15` because water and air are non-solid; no falling, floating or sinking.
- Exiting on any raised ground places the player at `y=15.1`, who then falls/clips into the terrain.
- Observed: the car stayed at `y=15.00` for the whole drive; exit landed at `y=15.0`.

**Fix direction:** per-frame ground support — sample the ground/top solid under the centre and four wheel points (or a short downward ray per wheel); set `c.y` from the supported height and align pitch/roll (or at least y); allow climbing ≤1-block steps if desired, block cliffs; add water handling (stop/float); derive exit `y` from the car's current supported height.

---

### PHY-09 — Unloaded / pending chunks answer collision queries with terrain-only blocks
**Root cause:**
- `ChunkManager.getBlock` (`src/world/ChunkManager.ts:390–403`): if the chunk is not integrated, returns `sampleWorldBlock(ix, iy, iz, WORLD_SEED)` — terrain/stream/base height only (`terrainGen.ts:709–733`); no houses, city walls, gatehouse, town hall, stairs, bridge or overrides.
- `PlayerController.update` (`PlayerController.ts:369–373`) only waits when the chunk under the player's centre is unloaded. A player straddling a chunk edge (or sweeping into a neighbor) collides against a pending chunk that answers with terrain-only blocks.
- Fast travel (`main.ts:568–577`) calls `chunks.update(x, z, 16)`, but the third argument is only the number of ready worker responses drained from `readyQueue` (`ChunkManager.ts:231–238`), not a preload radius. Destination and neighbor chunks are queued asynchronously and integrated at most 4 per frame; the per-frame `chunks.update(player.position.x, player.position.z, 4)` (`main.ts:1227`) requests neighbors only when the centre chunk changes. As soon as the centre chunk is integrated, the player can move while its neighbors are still pending.
- The same `getBlock` feeds `VoxelBuilder.raycastVoxel`, station rays, block placement, `NpcManager` A* (`VoxelPathfinder`), animals, arrows etc.

**Impact:** for a few frames after fast travel or fast movement across chunk borders, building walls in neighboring pending chunks do not exist for collision → walk through ghost walls/houses; when the chunk loads, the player is inside solid geometry → PHY-03 lifts them onto the roof. NPCs can path through unloaded chunks; raycasts/blocks can be ghosted.

**Fix direction:** never expose terrain-only data as collision truth. Mark pending/unloaded chunks as "unknown/solid barrier" for collision and raycasts, and freeze the player/NPCs/vehicles until every chunk overlapping their swept AABB (plus a 1-chunk margin) is integrated. For fast travel/spawn, add `awaitChunksAround(x, z, r)` and keep the loading/blocked state until those chunks are ready (or synchronously generate a collision-only voxel copy from the worker).

---

### PHY-10 — Missing and mismatched prop colliders
**Evidence (in-game):** walked through fence rails at `z=-4.05`; walked through the cart at `(-3.2, 6.2)` (`z 8.6 → 4.04`).

**Root cause** (`src/world/PropsManager.ts`): prop boxes are registered only for:
- trees (`174–183`, `322–331`): box `±0.72` horizontally, height `0.75 × tree height` — much wider than the visible trunk, shorter than the canopy;
- doors (`473–477`), planters (`533–537`), benches (`568–572`);
- fence posts only (`602–606`): `0.32 × 0.32 × 1.02` around the post. The rails (`buildFences`, `580–582`: 1.02-long geometry at y+0.82 and y+0.42) have **no** box.
- Lanterns/posts (`buildLanterns`, from `612`), boats, carts, dock crates, waterwheels, windmills and the bell never call `addPropBox`.

**Impact:** player and NPCs walk through fence railings, carts, crates, boats, lantern posts, waterwheel/mill structures; trees have 1.44-wide invisible buffers around thin trunks and intangible canopies. Driving (PHY-02) ignores all of them regardless.

**Fix direction:** register boxes while building every solid prop: fence rails as the full 1.02-long strips (merge adjacent fence run into one collider), thin tall post boxes for lanterns, multi-box hulls for carts/boats/crates/waterwheel supports/windmills/bell frame. Use a ~0.25–0.35 trunk radius up to canopy height for trees. Reuse one shared prop-box table for player, vehicles, rays and placement.

---

## Medium

### PHY-11 — Jump apex is frame-rate dependent and above design
**Evidence (in-game):** tap Space while standing at `(0.5, 15.0+, 10.5)`: apex `y=16.79` → **1.79 blocks** (max per-frame rise 0.42). Holding Space+W: rise 1.54. Design: `v=8.4`, `g=24` → `v²/2g = 1.47`. Semi-implicit Euler with the 0.05 s dt clamp alone gives 1.68.

**Root cause** (`PlayerController.ts:275, 475–482, 484–529`): gravity applied at frame start, jump sets `velocity.y = 8.4`, then position moves by `velocity.y * clampedDt` with `dt` clamped to 0.05 — no fixed timestep, so apex varies with frame rate and coarse steps overshoot the analytic peak.

**Impact:** jump height varies between ~1.47 and ~1.79 depending on FPS; combined with PHY-04 players can reach 1.5–2 block ledges. Feel changes with performance.

**Fix direction:** fixed physics timestep (accumulator at 1/120 or 1/60) or closed-form vertical integration; pick jump velocity for a deliberate apex (e.g., 7.2–7.6 u/s → 1.1–1.2 blocks); add explicit coyote-time/jump-buffer if desired.

---

### PHY-12 — Vehicle enter prompt ignores walls/facing and is checked first
**Root cause:**
- `VehicleManager.findNearestCar` (`VehicleManager.ts:193–204`) uses 3D distance from the player to the car **centre**, max 4.6, and returns the nearest car.
- `Interactables.update` (`src/entities/Interactables.ts:114–130`) checks the car before NPCs/agents/stations/doors/benches and returns immediately — no facing score, no distance-to-body, no line-of-sight.

**Impact:** the "Drive …" prompt appears up to ~2.65 blocks beyond the bumper, through walls/floors, and while standing inside the car (PHY-01). You can enter a car from inside an adjacent building or from the floor above; exiting immediately shows the re-enter prompt (2.1 < 4.6). It also steals priority from nearby NPCs/stations.

**Fix direction:** compute distance to the car's OBB (not the centre), require a clear voxel/prop ray from the eye to the car body, require roughly the same floor level, and score prompts with facing like other interactables. Suppress the enter prompt for the car you are currently driving.

---

### PHY-13 — Driving with a modal open runs on-foot physics at the car position
**Root cause** (`main.ts:1160–1180`): the driving branch is `if (driving && !anyModalOpen()) { … } else { vehicles.update(dt, player.position); player.update(dt); }`. When driving and any modal opens (map, settings, inventory, dialogue, death overlay), the else branch runs `player.update(dt)` while `player.position` is still synced to the car. Gravity drops the hidden player from `y=15` (inside the car) to the ground, `PlayerController.ts:593` sets `model.group.visible = !this.firstPerson` → the character model pops back into view at the car, and the camera switches to on-foot logic. Closing the modal snaps everything back to the car.

**Impact:** visual/camera glitch when opening the map while driving; the player's position/fall tracking is mutated for a frame and can leak into autosave coordinates if a save fires in that window.

**Fix direction:** when driving, skip `player.update` entirely regardless of modal state and keep the model hidden; let the car coast with zero input while a modal is open; only leave the car via an explicit exit.

---

### PHY-14 — Break/place/interaction queries ignore props, vehicles, mobs and animals
**Root cause:**
- `VoxelBuilder.raycastVoxel` (`src/player/VoxelBuilder.ts:422–…`) is a DDA over `chunks.getBlock` only.
- Block placement (`VoxelBuilder.ts:360–380`) only checks `chunks.getBlock` and `isOccupiedByEntity`.
- `main.ts:756–771` `isOccupiedByEntity` checks only NPCs and agents — not mobs, animals or vehicles.
- Station interaction ray (`Interactables.ts:194–236`) is voxel-only.

**Impact:** blocks can be mined through cars, fences, benches, trees, NPCs and mobs; blocks can be placed inside vehicles, mobs and animals; glass/station detection ignores a car parked in front.

**Fix direction:** one shared world raycast returning voxels + prop boxes + vehicle OBBs + entity hulls, used for breaking, placing, station prompts and tree punching; extend occupancy to every dynamic entity and vehicle box.

---

## Low

### PHY-15 — Item/XP magnet pull ignores walls
**Root cause:** `DropManager.update` (`src/entities/DropManager.ts:214–231` for items, `276–290` for XP) moves drops directly toward the player each frame with no wall/prop check; only a vertical floor check exists (`239`, `290`).

**Impact:** drops and XP orbs lying against a wall/floor edge can be pulled through it into the player's inventory.

**Fix direction:** only pull when there is a clear line of sight (ray/spherecast against voxels/props/vehicles), or step the pull vector with collision and stop at obstacles.

### PHY-16 — Arrows only test the voxel at their centre
**Root cause:** `MobManager.updateArrows` (`src/entities/MobManager.ts:542–563`) integrates by `v*dt` and does a single `isSolidBlock(getBlock(floor(x), floor(y), floor(z)))` check. It ignores prop boxes, vehicles and other mobs; at speed 16 × dt 0.05 = 0.8 blocks/step, diagonal steps can skip thin obstacles.

**Impact:** arrows pass through carts/fences/vehicles and can occasionally tunnel through block corners.

**Fix direction:** swept segment/ray test against voxels, prop boxes and vehicle boxes per frame.

---

## What already works (verified)
- **Full voxel walls block the player.** Head-on walking + jumping into city walls (~7 high), gate towers, house walls, retaining walls, town hall and downtown towers never climbed or mounted them (max rise ≈ +1.6 from a single jump). The reported "mount walls" is reproduced by PHY-03 (car exit/teleport into solids) and PHY-04 (1-block auto-step), not by climbing tall walls.
- **Fast-travel stops are safe:** all four stops land grounded at `y=15.00`: `(0.5, 10.5)`, `(0.5, 64.5)`, `(-64.5, 64.5)`, `(64.5, 98.5)`.
- Planters, benches, doors and tree trunks do register collision boxes and block the player; normal voxel geometry (buildings, stairs, ground) blocks correctly head-on.
- On-foot third-person camera has voxel occlusion (`raycastCameraDistance`).
- Driving basics on flat open ground work: acceleration 0 → ~21.4 u/s in ~1.3 s, top speed 24 u/s (86 km/h HUD), braking, steering, HUD prompt/toast.
- Zero console errors or warnings in all audit runs.

## Suggested fix order
1. **PHY-03 + PHY-04** — stop the rooftop elevator and 1-block auto-climb first (these directly match "mount walls"; limited blast radius).
2. **PHY-01 + PHY-02 + PHY-08** — real vehicle colliders, swept/OBB car collision with depenetration and wall sliding, ground support and proper exit placement (fixes "pass through cars").
3. **PHY-05 + PHY-10 + PHY-09** — entity separation, complete prop boxes, no terrain-only ghost collision while chunks load.
4. **PHY-06, PHY-07, PHY-12, PHY-13, PHY-14** — AI traffic collision, chase-cam occlusion, vehicle prompt LoS, modal/driving loop, unified world raycast.
5. **PHY-11, PHY-15, PHY-16** — fixed-step jump tuning, drop magnet LoS, arrow sweep.
