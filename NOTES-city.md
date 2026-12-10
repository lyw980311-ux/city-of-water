# A City Made of Water — working notes

Side prototype of FabricProto (copy taken 12/10 15:55 CET). Brief: `BRIEF-city-of-water.md`. Historical
sources: `SOURCES.md`.

## Update 12/10 ~17:55 CET: why pour water, bigger, a guide for first-timers

Feedback:
- Everything should be bigger (buildings and curtain).
- First-time wearers don't know what to do.
- Pouring water into famous buildings has lost its meaning.

**Meaning.** The water now goes back only to the places where the river did a job, and once a place is full
the water does that job again. The famous buildings stay, but only as landmarks to help people find their
way.
- Water places (8): Ruismolen/Overmolen mills, fulling mill, Grande Ecluse, Pont de la Carpe, Pont Neuf,
  old port, the Senne vault, fish basins. Once full:
  - the mills' wheels turn;
  - the barge rocks;
  - the fish circle;
  - water flows under the bridges, through the sluice and through the vault.
- Landmarks (4): cathedral, town hall, Manneken Pis, Bourse. They are drawn whole from the start at 0.45
  brightness, with no ring, and never take water. `landmarksTakeWater` turns the old behaviour back on.
- Each water place's note now says what the water did there, for example "The river turned mill wheels
  (from 1175)" or "Covered 1867-1871: the river vanished". When a place is complete the guide shows
  "<name>: <what works again>" and "n of 8 places where the river worked".
- Data: `role` ("water" / "landmark") and `restored` in CityData. Progress and the final reveal count water
  places only.

**Bigger:**

| value | before | now |
|---|---|---|
| mapScale | 1.5 | 2.0 |
| structureScale | 1.8 | 2.4 |
| labelSize | 1.3 | 1.6 |
| FabricCurtain topAboveEye | 25 | 45 |

- The curtain is twice as wide and 20 cm taller. The cathedral is 44 cm tall, the town hall 42.
- At runtime: world = (2 x map x, y, 2 x map z - 320), with the floor at y = -150.
- The city spans about 50 deg left to right, 1.4 to 2.9 m ahead, so the viewer has to turn their head.

**Guide (CityGuide.ts).** One text panel, warm white, 85 cm ahead and 18 cm below the eyes. It stays put and
glides back once the view turns more than ~22 deg. The text follows what the person is doing:
1. The opening lines (8 s): "A City Made of Water / The Senne shaped Brussels: mills, quays, bridges. /
   In 1867-1871 it was buried. Bring it back."
2. Pinch a thread.
3. Keep holding.
4. Carry it to a ring.
5. Let go.
6. "The water flows there again".
7. Then it is off, except a 5 s line for each restored place.
8. If a stream is let go without a connection: "Almost: ...".

All lines are Inspector inputs; use `|` for a line break. Lens Studio drops the backslash of `\n` in @input
defaults, so `|` is used instead.

**Tested (Headless Preview):**
- The guide logged intro → pinch/hold → carry → let go → done → off → "The Senne vaulted: The buried river
  flows again".
- The vault completed through a kept connection.
- Line breaks are correct (Text component read back). No errors.

**Not checked:**
- On SPECS: field of view with the wider curtain, guide readability, landmark brightness.
- A capture of the whole scene at the new sizes.

## Update 12/10 ~17:40 CET: four new kinds (12 structures)

Request: more varied objects. Added four kinds, each with a different form and a different motion once
complete:

| id | kind | anchor (map) | form | motion once complete |
|---|---|---|---|---|
| old-port | port | Quai aux Briques (12.9, 28.1) | quay with bollards, barge with mast and square sail | the barge rolls (about 4 deg) |
| senne-vault | vault | Place De Brouckere (20.5, 49.0) | cut-away tunnel, boulevard on top, two street lamps | the river flows through the tunnel |
| fish-basins | fishbasins | (-4.0, 40.0), inside the block of the excavation | two basins, feed channel, small shed | five fish circle in the basin |
| fulling-mill | fullingmill | (-40, 14), inside the mill district | waterwheel, shaft, trip hammers, trough, tenter frames with cloth | the wheel turns |

- Sources: the patrimoine.brussels leaflet (vaulting 1867-1871, fish basins found 1999, what mills drove),
  OSM for the anchors, visit.brussels / BVAH for the old port. Details: SOURCES.md.
- The Bourse label now reads "1867-1873, on the boulevard over the Senne" (source 1).
- `StructureGeo.motion` = spin (wheel, about Z), turn (fish, about Y) or rock (boat, roll about X).
  `buildWatermill` takes an optional `extra` callback, which the fulling mill uses.
- Tight spots: the fish basins sit 6 map cm from the Pont de la Carpe. Rings: Carpe 3.4, fish basins 2.7
  (map cm). Aim at those two carefully.
- Tested (Headless Preview):
  - All 12 build; captured at debugFill 1.
  - Hand pour into the old port, then release: the connection was kept, it reached complete, and the barge
    rolled. No errors.
- Not tested: the fish turning and the fulling mill completing (same code path as the wheel); anything on
  SPECS.

## Update 12/10 ~17:25 CET: less blue, bigger map, labels, connections that stay

Feedback: too much blue; the map should be bigger; people could not tell what things are; the growth was
hard to see. Then: "fewer blue lines" = the same lines, dimmer (not fewer).

- **Colour.** The shader has a 5th parameter `colS` (structure colour). Buildings, rings and beacons are now
  warm gold (`structureColour` 1.0, 0.74, 0.42). Water stays cyan: the water line, the light under the
  surface and the streams. The highlight is warm white (1.0, 0.95, 0.85).
- **Blue dimmed (scene values on FabricCurtain, no code change):**

  | value | before | now |
  |---|---|---|
  | curtainBrightness | 1 | 0.5 |
  | curtainRest | 0.65 | 0.3 |
  | streamBrightness | 0.85 | 0.45 |
  | groundwaterBrightness | 0.8 | 0.35 |
  | contourBrightness | 0.2 | 0.1 |
  | mapRest | 0.3 | 0.15 |

  The number of lines is unchanged.
- **Bigger map.** New `mapScale` = 1.5. CityWater sets the FabricCurtain object's scale to (1.5, 1, 1.5) at
  start: the floor map and the curtain's width grow, heights stay. FabricCurtain only sets its position and
  rotation, and its hit tests go through its inverse transform, so they follow. The structures (and the
  MapInfo card) get 1/1.5 horizontally, so they keep their shape. Side effects: the threads are 1.5x thicker
  horizontally, the curtain is 1.5x wider (check it fits the SPECS view), and the map's near edge is now
  about under the viewer (world z -15).
- **Bigger, brighter buildings.** structureScale 1.4 → 1.8; structureBrightness 1.3 → 1.5. The town hall
  is 31 cm tall, the cathedral 33.
- **Labels.** World-space Text over each building: the name and one line, warm white, facing the viewer
  (re-aimed after a 5 cm head move). Dim at rest (`labelRest` 0.45); full when near, called, filling or
  complete. `labelSize` 1.3. The notes use only what SOURCES.md supports. Where buildings sit close
  together (Manneken Pis / Hotel de Ville / Bourse), labels overlap a little from some angles.
- **Guide.** "Pinch a glowing thread and hold it. / Bring the water to a building: / the connection stays
  and the city fills." It floats 150 cm in front of the curtain, 25 cm below the eyes. It fades out after
  the first kept connection (`showGuide`, `guideText`).
- **Connections stay.** On release, if the stream was linked to a building (link > 0.5), it is kept: the
  arc eases into a resting curve from its source to the building and keeps pouring at `connectionFlow`
  (0.7 x flowRate x source factor) until the building is complete. The arc then stays as a calm stream.
  One kept connection per building (a new one replaces it). Ribbon slots: 3 hands + 8 kept. The kept arc is
  written only while it moves (about 2 s), then static.
- **Tested (Headless Preview):**
  - Senne thread 70 → Manneken Pis, release: "connection kept", fill went on rising.
  - Senne thread 70 → Hotel de Ville, release: it reached "complete" on its own.
  - The capture shows the arc, the gold building and readable labels. No errors.
- **Not checked:** on SPECS (the curtain width at 1.5, label readability, additive brightness), the guide
  position as seen from the head, MapInfo with the scaled map.
- In the Headless Preview now: world = (1.5 x map x, map y + 25, 1.5 x map z - 320). For example
  Hotel de Ville is at world (-23.1, -118, -235), and curtain thread 70 is at world (2.85, 25, -327.7).

## Update 12/10 ~17:05 CET: 8 structures at their real places, pour spots visible

After the user's test ("the pour spots can't be seen", "they are clustered", "put the real places of the
mills, bridges, cathedral, Manneken Pis... on the map, each one interactable"):
- **8 structures on the floor map, each at its real place** (OSM / patrimoine.brussels; table below):
  - the Overmolen mills (Ruismolen), Manneken Pis, the Pont de la Carpe, the Bourse;
  - the Hotel de Ville, the cathedral, the Pont Neuf and the Grande Ecluse.

  New line-drawing builders in CityMeshes.ts: `buildFountain`, `buildCathedral`, `buildTownHall`,
  `buildBourse` and `buildSluice`; `buildStructure(kind)` dispatches.
- **Pour spots are always visible**:
  - Every structure has a faint floor ring from anywhere (`ringVisibility`).
  - While the viewer holds water (a stream has reached the hand), the ring of every unfinished structure
    brightens, with ripples running in, and a 120 cm line of light (beacon) rises above it
    (`callWhenHolding`, `beaconHeight`). This adds no draw calls: the beacon is part of the ring mesh.
- **Ring sizes in the dense centre**: each ring's radius is at most `ringSpacing` (0.45) × the distance to
  the nearest other structure, so no two rings overlap.
- **Hand above a structure decides**: if the hand is above a structure (within `pourRadius` 8 cm or its
  ring), the nearest one gets the water. Only otherwise does the aim line from a distance pick one. Before
  this fix, the aim line won and the water went to a neighbour.
- **Tested in the Headless Preview with simulated hands**: Manneken Pis 0.47, Bourse 0.19, cathedral 0.22,
  with no spill into the neighbours. All 8 render correctly at `debugFill 1` (one capture).
- **Still available**: `placeOutsideMap` (off) puts the structures beside the map in rows, larger, each
  with a disc on its real spot and a line of light to it. It was tested with 2 structures.
- **Cost**: up to 8 ring draws are always on, plus a body draw per revealed structure (+1 wheel). That is
  17 draws at most, plus 1 for the streams. Not measured on SPECS.

## Status (step B, 12/10 16:35 CET): Phases 0–2 work in Preview, project saved

Base refreshed from FabricProto at 16:28 (rsync without Cache/Workspaces/Snapshots/esproj, then
`FabricProto.esproj` copied as `CityOfWater.esproj`). Lens Studio has CityOfWater open.

### Works (Headless Preview, simulated hands through PreviewInteractTool)

- TypeScript compiles. One fix was needed: `pourSound` is an `AudioTrackAsset`.
- `CityWater.graphShader` imports. `Assets/Shaders/CityWater.mat` uses it as its pass (Normal blend,
  depthWrite off; uniforms `fill look colW colH`).
- Scene: a root object **CityWater** with the CityWater component (`fabric` = FabricCurtain,
  `structureMaterial` = CityWater.mat, `pourSound` = Audio/RiverLoop.wav). At runtime it adds
  `City_ruismolen`, `City_pont-de-la-carpe`, `CityStreams` and `CityPour` under FabricCurtain. No errors in
  the log.
- **Phase 1**: `debugFill 0.5` shows the lower half of the wheel and the bridge with a bright water line.
  `debugAutoPour`: the mill completes, then the bridge; the "final reveal" log fires once. The wheel turns once
  complete.
- **Phase 2**:
  - **Senne thread**: a direct pinch on curtain thread 70, dragged above the mill, goes Selected →
    Extracting → Transferring. Mill fill 0 → 0.32. After release the fill stays at 0.32.
  - **Underground stream**: a ray pinch on map node 30 (a 43-node stream), lifted. Mill fill 0.32 → 0.49,
    kept after release.

  Two sources work, and the fill persists across releases. The stream ribbon is visible from the thread to
  the hand, and it falls into the mill.
- **Phase 4 (bridge)**: built, and it fills and completes under `debugAutoPour`. Not yet filled by hand.

### Seen, not fixed

- **Bridge flicker.** On the drag from the curtain to the mill, the hand crossed the bridge's column. The
  target switched to the bridge for about 0.3 s, so the bridge got a trace of water and left Hidden. This is
  harmless, but a minimum dwell before switching targets would avoid it (there is no input for that yet).
- **Slow pour from a lightly lifted stream.** A lightly lifted map stream (lift 19 of `maxLift` 90) gives
  strength 0.21, so it pours at about 68 % of the full rate.
- **Slow fill in the Headless Preview.** It is slower in wall time than the formula says, because `dt` is
  capped at 1/20 s and the headless preview runs below 20 fps. At 60 fps on the device it should match the
  formula (mill about 10 s from a hard-pulled Senne thread).

### Not verified

- **Anything on SPECS.** This covers:
  - frame rate and heat with the extra 6 draw calls;
  - how bright and readable the structures and stream look on the additive display;
  - real hand pinches, direct and by ray;
  - whether looking 28° down to the structures from the start spot is comfortable;
  - the pour sound (muted in the editor, never heard).
- **Groundwater as a source**: only the Senne and stream sources were tested.
- **Mouse in the visible Preview panel**: the tests used simulated hands in the headless preview.
- **Performance baseline**: not measured.
- **Phase 5 final reveal**: not built; logs only.

## Phase 0 — what the existing interaction really does (from FabricCurtain.ts)

- **Curtain** = 140 thin tube threads in one MeshBuilder mesh, standing on `SENNE_MAIN` (OSM, 1:1500). Local
  frame of the FabricCurtain object = the map frame: cm, +Y up, +Z towards the viewer, floor at
  y = -(eyeHeight + topAboveEye) = -175. Start spot at (0, distance = 320). The object places itself in front
  of the camera during its first 20 frames.
- **Grab (curtain)**: three ways. (1) Direct pinch (HandInputData `onPinchDown`): pinch point within
  `directRadius` 6 cm of a thread foot. (2) Hand ray: IK `Interactable` on a thin `GrabZone` slab
  (targetingMode 2), picks the thread under the cursor as seen from the eye. (3) Editor mouse = ray, hand null.
  A grab holds a band of ±`grabBand` threads (cosine weights).
- **Pull**: the palm's *downward* movement × gain (ray: eye-to-thread / eye-to-hand, up to `maxPullGain`)
  lowers the thread tops towards the river, up to `maxPull` 55 cm. A grab ends when the hand stops pinching
  for 0.08 s (polled). Then spring-back and wobble.
- **Life**: held threads gain life (faster with more pull). While there is flow, life spreads to neighbours
  above 0.5 and seeps into the stream and groundwater nodes, nearest first. Droplets run down a pulled
  thread; each one that reaches the river sends a ring of light over the floor. An energy pulse runs along
  the Senne and out through the culverts. Sounds: an ambient loop plus a "PullWater" loop at the pulled
  thread.
- **Map lift**: pinch a stream or groundwater node, either directly (`mapGrabRadius` 12) or with the IK ray on
  the `MapZone` floor slab. Raising the palm lifts the nodes within `liftRadius` 25 cm up to `maxLift` 90 cm;
  they come alive and feed the Senne. They spring back on release.
- **Public API** (only these): `pulledFoot`, `alive`. Everything else is private, but readable at runtime.
- **Performance work to keep**: per-thread partial vertex writes, uniforms sent only while active, floor at
  15 Hz, VRS 2x2 on device.
- **Interaction Kit 4.0.0**, Lens Studio 5.25.2.
- **Baseline performance**: not recorded. It needs Lens Studio or the device.

## Placement on the 1:1500 floor map (all from real places; sources in SOURCES.md)

| Structure (kind) | Map (x, z) cm | Anchor | Scale / capacity |
|---|---|---|---|
| Overmolen mills, Ruismolen (watermill) | (-32.8, 36.2) | Place Fontainas = Ile d'Overmolen (mill site itself not known) | 0.45 / 8 |
| Manneken Pis (fountain) | (-28.9, 52.8) | OSM node 240866019 | 0.6 / 5 |
| Pont de la Carpe (bridge) | (-8.4, 33.8) | Rue du Pont de la Carpe (OSM), span along the street | 0.5 / 6 |
| Bourse (bourse) | (-7.7, 47.3) | MapInfoData (OSM) | 0.7 / 7 |
| Hotel de Ville (townhall) | (-15.4, 56.7) | OSM way 1126164595 | 0.62 / 9 |
| Cathedral St Michael & St Gudula (cathedral) | (6.9, 90.0) | OSM way 13431536 | 0.8 / 10 |
| Pont Neuf (bridge) | (38.3, 54.9) | Rue du Pont Neuf (OSM), span along the street | 0.6 / 6 |
| Grande Ecluse (sluice) | (-77.4, 20.4) | Bd Poincare 77 (patrimoine.brussels address) | 0.8 / 6 |

- **Viewing angle**: the map is about 3.2 m square (local x -166..153, z -116..203). The viewer starts at
  z = 320, so the landmarks are 230–300 cm ahead, about 28° below eye level: look down, or walk onto the map.
- **Orientation**: landmarks turn their front to the start spot; bridges keep their street's direction.
- **Spacing in the centre**: neighbours are 12–17 cm apart (town hall to Bourse 12.2 cm), so the structures
  are 5–10 cm across and the rings 3–7 cm in radius.
- **Where to change things**: `structureScale` enlarges everything (above ~1.3 the centre overlaps); per
  structure, edit `scale` and `capacity` in CityData.ts.

## Architecture (new files only)

- `Assets/Scripts/City/CityData.ts`: structure definitions (id, kind, map anchor, axis, connections,
  provenance).
- `Assets/Scripts/City/CityMeshes.ts`: procedural low-poly geometry, built once. Thin 4-sided tubes (the
  thread language), a few faint membranes for the silhouette, a receiving ring, and a flow strip for the
  water under a completed structure.
- `Assets/Scripts/City/CityStructure.ts`: one structure. Stored `fill` (persists), smoothed `visual` level,
  states Hidden / Discoverable / Receiving / PartiallyRevealed / Complete / Active, completion fires once,
  wheel spin-up. Material values are sent only when they change; hidden parts are disabled.
- `Assets/Scripts/City/CityWater.ts`: the central component (all Inspector values in one place).
  - Reads FabricCurtain's live grabs (`grabs` = {it, hand, centre, pull}, `mapGrabs` = {it, hand, node,
    lift}, and `xs zs sx sz nStreamNodes`). All of that is in `readFabric()`. It writes nothing into
    FabricCurtain.
  - Source states: Selected → Extracting (pull/lift ≥ `extractThreshold`, or held `extractDelay` s) →
    Transferring (linked to a structure) → Releasing → Idle.
  - Every pinch is a source. Its kind is the Senne (curtain thread), an underground stream or groundwater
    (map node), each with its own flow factor.
  - Target: the hand inside a structure's column (`pourRadius`, up to `pourHeight`), or the hand ray /
    eye-to-hand line passing near it (`aimRadius`, `aimAngle`). The current target is kept until the hand
    is clearly off it.
  - Stream: 3 braided camera-facing strands per pinch, from the source foot up to the hand, then falling into
    the structure's base (or a short spill). It grows over `growTime` and drains back over `releaseTime`.
    One mesh for 3 slots; vertices are rewritten only while a stream is visible.
- `Assets/Shaders/CityWater.graphShader`: one Custom Code node + 4 vec4 parameters (`fill`, `look`, `colW`,
  `colH`). Code source: `Tools/city/CityWater.codenode.glsl`. Generator: `Tools/city/make_city_shader.py`,
  built from the `codeNode 2.graphShader` node blocks. kind in `texture1.y`: 0 line, 1 membrane, 2 ring,
  3 water under, 4 stream.
  - Reveal = a **height vertex attribute** (`texture1.x`, 0 floor .. 1 top), not object position, so the wheel
    can turn.
  - Luminous water line at the level, with small waves only while partly full.
  - Deeper parts dimmer, light gathering under the surface. A completion band climbs the structure once,
    then a soft breathing.
- Draw calls added: mill 3 (body, wheel, ring), bridge 2, streams 1. Hidden parts are disabled. No particles,
  no per-frame allocation beyond a few vec3, no full rebuilds.
- `Tools/city/place_sites.py`: lat/lon → floor-map placement (fit on MapInfoData PLACES, max error 0.06 cm).

## Tuning values (CityWater component, Inspector)

- Water interaction: extractThreshold, extractDelay, pourRadius, pourHeight, aimRadius, aimAngle, flowRate,
  senneFlow / streamFlow / groundwaterFlow, maxTransferDistance, streamWidth, streamStrands, growTime,
  releaseTime.
- Architecture: structureScale, capacityScale, ringSpacing, placeOutsideMap (+ outsideX / outsideZ /
  outsideSpacing / outsideScale / showOrigin), millHouse, initialFill, revealSpeed, completionTime,
  revealEdgeWidth, waveAmplitude, structureBrightness, ghostHint, discoverRadius, ringVisibility,
  callWhenHolding, beaconHeight, wheelSpeed, lineWidth. Per structure: `scale`, `capacity` in CityData.ts.
- Visual: waterColour, highlightColour, structureColour, streamBrightness, pulseSpeed.
- Map: mapScale (horizontal, 1.5). Connections: keepConnections, connectionFlow.
- Guidance: showLabels, labelSize, labelRest, showGuide, guideText.
- Audio: pourVolume, audioRange (optional `pourSound`, e.g. RiverLoop.wav; muted in the editor through
  FabricCurtain.muteInEditor).
- Experience: enableBridge, enableFinalReveal (logs only: Phase 5 not built), debugFill (force the level
  0..1 to check the look), debugAutoPour (editor: fills without hands), debugLog.
- At flowRate 1 the mill (10 units) fills in about 10 s from a hard-pulled Senne thread, up to ~24 s from a
  groundwater thread held without lifting (rate = flowRate x source factor x (0.6 + 0.4 x pull)).

## How to test in the editor

- Look: set `debugFill` to 0..1 on the CityWater object (-1 = off).
- Fill, completion, wheel without hands: `debugAutoPour` on (editor only).
- By hand: pinch a curtain thread (or a stream / groundwater node on the floor) and hold until the rings
  light up and the beacons rise. Move the hand above one structure, or point at it from a distance, wait,
  then release. The connection stays and goes on filling. In the Headless Preview at mapScale 1.5, world =
  (1.5 x, y + 25, 1.5 z - 320) of map, e.g. Manneken Pis at world (-43.4, -120, -240.8).
- Turn `debugLog` off for the demo (it prints a state line every ~2 s).
