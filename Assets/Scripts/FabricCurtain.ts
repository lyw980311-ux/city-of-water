import {Interactable} from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import {InteractorEvent} from "InteractionKit.lspkg/Core/Interactor/InteractorEvent"
import {Interactor, InteractorInputType} from "InteractionKit.lspkg/Core/Interactor/Interactor"
import {HandInputData} from "InteractionKit.lspkg/Providers/HandInputData/HandInputData"
import {InteractionManager} from "InteractionKit.lspkg/Core/InteractionManager/InteractionManager"
import TrackedHand from "InteractionKit.lspkg/Providers/HandInputData/TrackedHand"
import {GW_ISOBATHS, GW_ROOTS, GW_WELLS} from "./GroundwaterData"
import {SENNE_MAIN, WATER_LINES} from "./SenneData"

// Spectacles variable rate shading (Pass.shadingRate); not in this project's typings, so checked at runtime
declare const ShadingRate: any

// d = depth to the water under the thread, whole metres (0 for the underground streams).
// f = brightness (edge fade x gradient), 0..1.
type ThreadRec = {node: number; w: number; x: number; z: number; h: number; lx: number; lz: number; T: number; d: number; f: number}
// one quad on the floor (groundwater droplet or stream dash) fed by node's life
type QuadRec = {node: number; x: number; z: number; tx: number; tz: number; len: number; wid: number; u2: number; kf: number}
// one pinch holding a band of threads. hand = null for the editor mouse (pull follows its ray instead of the palm)
type Grab = {
  it: Interactor | null
  hand: TrackedHand | null
  centre: number
  w: number[] // band weights, centre +- grabBand
  palm0: vec3 | null
  gain: number // cm of pull per cm the palm drops
  base: number
  rayD: number
  rayY0: number
  pull: number
  t0: number
  lost: number // seconds the tracked hand has not been pinching
  untracked: number // seconds the hand has been lost (a tracking blip pauses the grab, up to 0.4 s)
  paused: boolean
  soft: boolean // back after a blip: the finger gap decides until IK sees a new pinch
}
// one pinch lifting the map's threads (streams + groundwater) around a point; hand = null for the editor mouse
type MapGrab = {
  it: Interactor | null
  hand: TrackedHand | null
  node: number // the node pinched (its stream meets the Senne at curtain thread sMain[node])
  x: number
  z: number
  near: number[] // nodes within liftRadius
  nw: number[] // their weights
  palm0: vec3 | null
  gain: number // cm of lift per cm the palm rises
  base: number
  rayD: number
  rayY0: number
  lift: number
  t0: number
  lost: number
  untracked: number
  paused: boolean
  soft: boolean
  off: number[] // extra height a still-lifted neighbour had at the pinch, eased out (no dip on a re-grab)
}
// a ray pinch on the curtain slab that also points at a map thread: the hand's first move decides
// (down = pull the curtain thread, up = lift the map thread)
type PendingGrab = {
  it: Interactor
  hand: TrackedHand | null
  i: number // curtain thread under the ray
  k: number // map node the ray points at
  dist: number // world distance to that map thread, cm
  palm0: vec3 | null
  rayD: number
  rayY0: number
  t0: number
}

/**
 * The Fabric of Time — threads rise from the course of the Senne, drawn on the floor as a 1:1500 map
 * (OpenStreetMap). Pinch a thread and pull it down towards the river: it comes alive, droplets run down it,
 * and each droplet that reaches the floor sends a ring of light across the floor. Life spreads along the
 * river and seeps into the hidden water around it, which stays dark (see-through on Specs) until it arrives.
 *
 * Layers (each with its own look): the curtain (hero, brightest, carries the anamorphic picture "ZENNE",
 * the river, 1871, which only lines up from the start spot); underground streams (OSM culverts) as dashes of
 * light running along the lines, with a few short threads near the Senne junctions; groundwater (Bruxelles
 * Environnement, CC-BY) as droplets on the floor, denser, bigger and brighter where the water table is
 * shallow; faint water-table contours (BPSM model, May 2013); monitoring wells whose tubes fill to the
 * measured level, replaying the yearly record. A soft ring marks the start spot; stepping into it makes
 * the curtain shimmer once (re-arms after you leave).
 *
 * Curtain mesh: thin tubes; texture0 = anamorphic window UV from the start spot, texture1 = packed life and
 * droplet (see writeThread). Brightness, shimmer, proximity and the hover/grab glow are material values.
 * Only threads that changed are rewritten (setVertexInterleaved); the floor map and thread groups likewise. Floor-material meshes share one shader; texture1.y =
 * 2 * kind + fade picks the look (see codeNode 2.graphShader).
 * Local frame: origin = top centre of the threads, +Y up, +Z towards the viewer, floor at y = -height.
 */
@component
export class FabricCurtain extends BaseScriptComponent {
  @input
  @hint("Camera the installation is placed in front of at start")
  camera: SceneObject

  @input
  @allowUndefined
  @hint("Looping water sound, spatialised at the threads")
  water: AudioComponent

  @input
  @hint("Anamorphic mask: white = the picture that only lines up from the start spot")
  photo: Texture

  @input
  @hint("Material for the floor river (SenneFloor)")
  riverMaterial: Material

  @input threadCount: number = 140
  @input @hint("Distance from the user to the river at start, cm (320: the whole curtain fits the SPECS view)") distance: number = 320
  @input @hint("Floor below eye level, cm (no floor detection)") eyeHeight: number = 150
  @input @hint("Top of threads above eye level, cm") topAboveEye: number = 25
  @input @hint("Max random depth stagger between curtain threads, cm (more = stronger anamorphic break-up)") depthStagger: number = 24
  @input @hint("Curtain thread thickness as fraction of spacing") threadFill: number = 0.55
  @input @hint("Floor river width, cm") riverWidth: number = 5
  @input @hint("Seconds for the threads to rise out of the river at start") riseTime: number = 4
  @input @hint("Max pull, cm") maxPull: number = 55
  @input @hint("Spacing of the threads along the underground streams, cm") streamSpacing: number = 1.5
  @input @hint("Width of the threads rising over the map (streams, groundwater), cm") threadWidth: number = 0.9
  @input @hint("Mute the water sound in the Lens Studio editor") muteInEditor: boolean = true
  @input @hint("On Specs, shade 2x2 pixel blocks where supported (saves GPU; edges stay sharp). Turn off if the picture looks soft") coarseShading: boolean = true
  // ---- tuning (device) ----
  @input @hint("Curtain brightness (the hero layer), 0.5..1.5") curtainBrightness: number = 1.0
  @input @hint("Underground stream light (dashes + junction threads), 0..1") streamBrightness: number = 0.85
  @input @hint("Groundwater thread brightness, 0..1") groundwaterBrightness: number = 0.8
  @input @hint("Water-table contour brightness, 0..1") contourBrightness: number = 0.2
  @input @hint("Share of groundwater points that grow a thread, 0..1 (denser where the water is shallow)") groundwaterShare: number = 0.28
  @input @hint("Tallest groundwater thread (shallow water), cm") groundwaterHeight: number = 55
  @input @hint("Tallest stream thread (where it meets the Senne), cm") streamHeight: number = 110
  @input @hint("Seconds for a droplet to run down a pulled thread") dropTime: number = 1.1
  @input @hint("Speed of the light ring across the floor, cm/s") waveSpeed: number = 80
  @input @hint("Start-spot ring radius, cm; the curtain shimmers once when the head enters it") ringRadius: number = 25
  @input @hint("Things light up within this distance of the viewer's head, cm") proximityRadius: number = 110
  @input @hint("Brightness of the map layers away from the viewer, 0..1 (living water stays lit)") mapRest: number = 0.3
  @input @hint("Brightness of the curtain away from the viewer, 0..1 (the picture keeps its light)") curtainRest: number = 0.65
  // ---- hands ----
  @input @hint("Threads on each side of the pinched one that come along (soft falloff)") grabBand: number = 4
  @input @hint("Max pull gain from a distance: cm of pull per cm the hand drops") maxPullGain: number = 5
  @input @hint("Pinching within this distance of a thread grabs it directly, cm") directRadius: number = 6
  @input @hint("Spring-back stiffness after a release, 1/s^2 (higher = snappier)") springStiffness: number = 35
  @input @hint("Spring-back damping (8 with stiffness 35: one soft overshoot, settles in ~1 s)") springDamping: number = 8
  @input @hint("Sideways flick a released thread gets, cm/s (0 = none)") releaseWobble: number = 18
  @input @hint("How fast the sideways wobble settles (higher = calmer)") wobbleDamping: number = 3.5
  // ---- body ----
  @input @hint("Curtain threads within this distance of the head bend away from it, cm (0 = off)") headBendRadius: number = 40
  @input @hint("How far the nearest threads bend away from the head, cm") headBendAmount: number = 12
  @input @hint("Vertical reach of the bend above and below head height, cm") headBendSpan: number = 45
  // ---- energy through the water network ----
  @input @hint("Speed of the light pulse from a pinched thread along the Senne and out through the culverts, cm/s") energySpeed: number = 70
  @input @hint("Brightness of the pulse, 0..1.5 (0 = off)") energyStrength: number = 0.9
  @input @hint("Seconds for a pulse to fade out") energyFade: number = 3.5
  @input @hint("While a thread is pulled hard, a new pulse every this many seconds") energyInterval: number = 2.5
  // ---- sound (spatial; Specs mixes it in 3D) ----
  @input @hint("Quiet murmur of the river while it still sleeps, 0..1") waterBaseVolume: number = 0.12
  @input @hint("Extra water sound when you stand close to the threads, 0..1") waterNearBoost: number = 0.3
  @input @hint("Water sound once the whole river is alive, 0..1") waterAliveVolume: number = 0.55
  @input @hint("Second water sound at the pulled thread, follows the pull, 0..1 (0 = off)") pullWaterVolume: number = 0.35
  // ---- map threads (streams + groundwater) ----
  @input @hint("Pinch the stream and groundwater threads on the map and lift them") mapGrab: boolean = true
  @input @hint("A close pinch within this distance of a map thread (and no more than 10 cm above its top) grabs it, cm") mapGrabRadius: number = 8
  @input @hint("Map threads within this distance of the pinch lift together (soft falloff), cm") liftRadius: number = 25
  @input @hint("How high a map thread can be lifted, cm") maxLift: number = 90
  @input @hint("cm of lift per cm the hand rises (close pinch; from a distance it scales with the distance)") liftGain: number = 1.6

  // 6 rows: every attribute is linear along a thread except the wobble / bend bows
  private readonly SEG = 6
  private readonly SIDES = 4 // tube cross-section (diamond, one edge facing the viewer), no seam column
  private builder: MeshBuilder
  private floorBuilder: MeshBuilder
  private rmv: RenderMeshVisual
  private tr: Transform
  private H = 190
  private spacing = 2

  private xs: number[] = []
  private zs: number[] = []
  private pull: number[] = []
  private vel: number[] = []
  private life: number[] = []
  private wob: number[] = []
  private wobV: number[] = []
  // bend away from the head: offset (x, z) per thread with spring velocity; bendY = head height it centres on
  private bx: number[] = []
  private bz: number[] = []
  private bvx: number[] = []
  private bvz: number[] = []
  private bendY = 0
  private bendBusy = false
  private bendDbg = 0
  private rise: number[] = []
  private age = 0

  // floor water lines; pts = [x, z, cm along, thread index for life (-1 = mean), edge fade]
  // kind 0 = the Senne under the threads, 1 = underground (culverts), 2 = open water
  private floorLines: {kind: number; w: number; pts: number[][]}[] = []

  // underground stream network: nodes every streamSpacing cm along each culverted line
  private sx: number[] = []
  private sz: number[] = []
  private sFade: number[] = []
  private sDist: number[] = [] // network distance from the Senne, cm
  private sMain: number[] = [] // curtain thread whose life feeds this node
  private sLife: number[] = []
  private sGain: number[] = [] // share of the Senne's life a node reaches
  private sRate: number[] = [] // how fast it seeps there
  private lineNodeIds: number[][] = [] // per WATER_LINES index: its stream node ids (empty if none)
  private readonly STRIDE = 7
  // anamorphic window, as seen from the start spot: u = x / depth, v = (y - eye) / depth (match the shaders)
  // SPECS shows ~28 x 37 deg (u +-0.25, v +-0.33): the picture (drawn for u -0.45..0.45, v -0.85..0.25 by
  // Tools/make_anamorph.py) is mapped smaller (same aspect) so ZENNE + river + 1871 sit at +2.5..-17.6 deg and
  // fit the view even with the head level (floor kind 3 in codeNode 2.graphShader uses the same numbers)
  private readonly ANA_U0 = -0.25
  private readonly ANA_U1 = 0.25
  private readonly ANA_V0 = -0.46
  private readonly ANA_V1 = 0.15
  // thread groups on the floor material: one mesh each, life written in place when it changes
  // built = life last uploaded per node of [from, to), per group (two groups may share a node range)
  // built = life last uploaded per item; only items that moved are rewritten
  // hs / lifts / nodeItems: thread groups only (thread heights, lift last uploaded, item indices per node)
  // pend: a whole-mesh upload waits for the next frame (one bulk upload per frame among groups + floor)
  private groups: {
    items: {node: number}[]
    built: number[]
    builder: MeshBuilder
    verts: number[]
    vpt: number
    interval: number
    t: number
    hs: number[] | null
    lifts: number[] | null
    nodeItems: number[][] | null
    pend: boolean
  }[] = []
  private streamThreads: ThreadRec[] = []
  private dashes: QuadRec[] = []
  private gwThreads: ThreadRec[] = []
  // droplets: start time per curtain thread (-1 = none); reaching the river starts a floor wave
  private dropT0: number[] = []
  private nextDrop = 0
  // floor light wave: two latest start times, sharing the latest origin
  private waveO: number[] = [0, 0, 0, 0] // origins (x, z) of the two latest rings
  private waveT: number[] = [-1000, -1000]
  private waveSlot = 0
  private waveOn = false
  private fpass: any
  private cpass: any
  private riverTotal = 1 // cm along the Senne ribbon
  private flowAlong = 0
  private flowK = 0
  private flowSent = -1
  private energyT0 = -1000
  private energyOn = false
  private energyR = 0
  private energyS = 0
  private energyKill = -1 // a re-launch fades the running pulse out first (time it started fading)
  private now = 0
  // start spot: shimmer once when the head enters the ring, re-arm after it leaves
  private flashT0 = -1000
  private flashQ = 0
  private spotArmed = false
  private ringBuilder: MeshBuilder
  private ringInside = -1
  private nStreamNodes = 0
  // monitoring wells
  private wellBuilder: MeshBuilder
  private wellObj: SceneObject
  private readonly WELL_H = 70
  private wellClock = 0
  private wellTick = 0
  private wellPhase = -1
  private wellFirst: number[] = []
  private wellVerts: number[] = []
  // persistent vertex data, rewritten in place (no per-frame arrays)
  private VPT = 0 // curtain vertices per thread
  private cv: number[] = []
  private cLen: number[] = []
  private cWob: number[] = []
  private cQ: number[] = []
  private cBx: number[] = []
  private cBz: number[] = []
  private cBy: number[] = []
  private rx: number[] = [] // tube ring offsets and shading, once
  private rz: number[] = []
  private rsh: number[] = []
  private changed: number[] = []
  private changed2: number[] = []
  private bulkUsed = false // a group or the floor re-uploaded its whole mesh this frame
  private floorPend = false
  private seepT = 0
  private v7: number[] = [0, 0, 0, 0, 0, 0, 0]
  private floorVerts: number[] = []
  private floorSrc: number[] = [] // per floor point: thread index, -(node + 2), -1 = mean, -99 = never changes
  private floorT = 0
  private aliveNow = 0
  private lifeNext: number[] = []
  private riseDone = false
  private spreadBusy = false
  private seepBusy = true
  private zRiver: number[] = [] // river centreline z under each curtain thread (its foot is staggered off it)

  private grab: Interactable
  private grabs: Grab[] = []
  private hold: number[] = [] // > 0 while a grab holds the thread (springs skip it)
  private hands: TrackedHand[] = [] // [left, right]
  // map lift: per node (streams + groundwater) height added to its threads, spring velocity, held target
  private mapZone: Interactable
  private mapGrabs: MapGrab[] = []
  private nodeLift: number[] = []
  private nodeLiftV: number[] = []
  private nodeLiftT: number[] = [] // target while held this frame, -1 = free
  private liftActive: number[] = [] // nodes that lift, move or are held
  private liftIn: boolean[] = []
  private nodeTop: number[] = [] // tallest thread at a node, cm (0 = none: dashes only)
  private liftBusy = false
  private liftMoved = false // a node's lift moved this frame (the groups rewrite those tops)
  private liftSettled: number[] = [] // nodes that came to rest this frame (one last top write)
  private mapCand: number[] = [] // nodes that carry a thread: what a ray can pick on the map
  private pickS = 0
  private pickErr = 0 // smallest miss found by the last pick, any node (debug)
  private pickAny = -1
  private pickDist = 0
  private pending: PendingGrab[] = []
  private mapDbg = 0
  private hoverIt: Interactor | null = null
  private hoverT = -1000
  private hoverIdx = -1
  private hoverX = 0
  private hoverAmt = 0
  private grabAmt = 0
  private hoverSent = -1
  private zMid = 0
  private inv: mat4 // curtain world -> local, cached when placed
  private head: vec3 = new vec3(0, 0, 0) // camera in curtain space, this frame
  private flow = 0
  private placedFrames = 0
  private volume = 0
  private pullAudio: AudioComponent | null = null
  private pullAudioTr: Transform | null = null
  private pullVol = 0
  private pullAt = -1
  private isEditor = false
  private dbgT = 0

  onAwake() {
    this.tr = this.getSceneObject().getTransform()
    this.rmv = this.getSceneObject().getComponent("Component.RenderMeshVisual")
    this.isEditor = global.deviceInfoSystem.isEditor()
    this.H = this.topAboveEye + this.eyeHeight
    const pass = this.rmv.mainMaterial.mainPass as any
    this.cpass = pass
    pass.photoTex = this.photo
    pass.glow = new vec4(this.curtainBrightness, 0, 0, 0)
    pass.near = new vec4(0, 10000, this.proximityRadius, this.curtainRest)
    pass.hover = new vec4(0, 5, 0, 0)
    // tubes are wound counter-clockwise outward: draw only their front halves (the hidden back faces were
    // shaded and blended too)
    pass.twoSided = false
    pass.cullMode = CullMode.Back
    // the curtain is see-through: the floor-material meshes get render order -1 so they draw before it, and
    // its depth writes cannot punch holes in the floor threads behind it. (Moving the curtain to order 1
    // instead dims it in the Specs preview.) It keeps writing depth so each tube shows its front half.
    const fpass = this.riverMaterial.mainPass as any
    this.fpass = fpass
    fpass.anaTex = this.photo
    // start spot in the object space of the floor-level children (they sit at y = -H + 0.5); w = wave speed
    fpass.eyePos = new vec4(0, this.eyeHeight - 0.5, this.distance, this.waveSpeed)
    fpass.wave = new vec4(0, 0, 0, 0)
    fpass.waveK = new vec4(0, 0, 0, 0)
    fpass.near = new vec4(0, 10000, this.proximityRadius, this.mapRest)
    fpass.flow = new vec4(0, 0, 0, 0)
    this.setShadingRate([pass, fpass])
    this.initThreads()
    this.buildMesh()
    this.initStreams()
    this.initGroundwater()
    this.buildWaterTable() // first: the contours lie under the river ribbons and threads (no depth writes)
    this.buildFloor()
    this.buildQuadGroup("StreamDashes", this.dashes, 0.12)
    this.buildBillboardGroup("StreamThreads", this.streamThreads, 0.2)
    this.buildBillboardGroup("GroundwaterThreads", this.gwThreads, 0.3)
    this.buildRing()
    this.buildWells()
    this.createGrabZone()
    this.initLift()
    this.createMapZone()
    this.inv = this.tr.getInvertedWorldTransform()
    this.createEvent("OnStartEvent").bind(() => this.onStart())
    this.createEvent("UpdateEvent").bind(() => this.onUpdate())
  }

  /** Shade 2x2 pixel blocks on Specs where supported (coverage and depth stay per pixel; the looks are soft). */
  private setShadingRate(passes: any[]) {
    if (!this.coarseShading) {
      print("[Fabric] VRS: off (Inspector)")
      return
    }
    if (typeof ShadingRate === "undefined") {
      print("[Fabric] VRS: not available in this runtime")
      return
    }
    const dis: any = global.deviceInfoSystem
    let ok = !this.isEditor
    if (!dis.getSupportedShadingRates) print("[Fabric] VRS: no rate query" + (ok ? ", requesting 2x2" : ""))
    else {
      const rates: any[] = dis.getSupportedShadingRates(4) || []
      ok = rates.indexOf(ShadingRate.Rate2x2) >= 0
      print("[Fabric] VRS rates (MSAA 4): " + rates.join(",") + (ok ? " -> 2x2" : " -> off"))
    }
    if (!ok) return
    for (const p of passes) p.shadingRate = ShadingRate.Rate2x2
  }

  private onStart() {
    // per-interactor events (one grab per hand); a grab really ends when its hand opens (polled in onUpdate),
    // because IK sends TriggerEndOutside / Canceled when the ray leaves the slab or drops mid-pinch on device
    const hid = HandInputData.getInstance()
    for (const side of ["left", "right"] as const) {
      const h = hid.getHand(side)
      this.hands.push(h)
      h.onPinchDown.add(() => this.tryDirectGrab(h))
    }
    this.grab.onHoverEnter.add((e: InteractorEvent) => this.noteHover(e))
    this.grab.onHoverUpdate.add((e: InteractorEvent) => this.noteHover(e))
    this.grab.onInteractorTriggerStart.add((e: InteractorEvent) => this.beginGrab(e.interactor))
    this.grab.onInteractorTriggerEnd.add((e: InteractorEvent) => this.endGrabOf(e.interactor))
    this.grab.onInteractorTriggerEndOutside.add((e: InteractorEvent) => this.endGrabOf(e.interactor))
    this.grab.onTriggerCanceled.add((e: InteractorEvent) => this.endGrabOf(e.interactor))
    if (this.mapZone) {
      this.mapZone.onInteractorTriggerStart.add((e: InteractorEvent) => this.beginMapGrab(e.interactor))
      this.mapZone.onInteractorTriggerEnd.add((e: InteractorEvent) => this.endMapGrabOf(e.interactor))
      this.mapZone.onInteractorTriggerEndOutside.add((e: InteractorEvent) => this.endMapGrabOf(e.interactor))
      this.mapZone.onTriggerCanceled.add((e: InteractorEvent) => this.endMapGrabOf(e.interactor))
    }
    if (this.water) {
      this.water.playbackMode = Audio.PlaybackMode.LowPower
      this.water.volume = 0
      this.water.play(-1)
      if (this.pullWaterVolume > 0 && this.water.audioTrack) this.makePullAudio()
    }
  }

  /** A second spatial loop on the river at the pulled thread: you hear the water where you pull it. */
  private makePullAudio() {
    const obj = global.scene.createSceneObject("PullWater")
    obj.setParent(this.getSceneObject())
    obj.getTransform().setLocalPosition(new vec3(0, -this.H + 2, 0))
    const a = obj.createComponent("Component.AudioComponent") as AudioComponent
    a.audioTrack = this.water.audioTrack
    a.playbackMode = Audio.PlaybackMode.LowPower
    const sp = a.spatialAudio
    sp.enabled = true
    sp.distanceEffect.enabled = true
    sp.distanceEffect.minDistance = 40
    sp.distanceEffect.maxDistance = 600
    sp.positionEffect.enabled = true
    a.volume = 0
    a.play(-1)
    // start half a loop apart from the ambient one so the two never phase
    try {
      a.position = a.duration * 0.5
    } catch (e) {}
    this.pullAudio = a
    this.pullAudioTr = obj.getTransform()
  }

  // ---------- setup ----------

  /** Resample a flat [x, z, x, z, ...] polyline to points every `step` cm; returns [x, z, along]. */
  private resample(flat: number[], step: number): number[][] {
    const pts: number[][] = []
    for (let k = 0; k + 1 < flat.length; k += 2) pts.push([flat[k], flat[k + 1]])
    const out: number[][] = [[pts[0][0], pts[0][1], 0]]
    let along = 0
    let carry = 0
    for (let k = 0; k + 1 < pts.length; k++) {
      const ax = pts[k][0]
      const az = pts[k][1]
      const dx = pts[k + 1][0] - ax
      const dz = pts[k + 1][1] - az
      const len = Math.sqrt(dx * dx + dz * dz)
      let d = step - carry
      while (d <= len) {
        out.push([ax + (dx * d) / len, az + (dz * d) / len, along + d])
        d += step
      }
      carry = len - (d - step)
      along += len
    }
    const last = pts[pts.length - 1]
    if (carry > step * 0.3) out.push([last[0], last[1], along])
    return out
  }

  private pathLength(flat: number[]): number {
    let L = 0
    for (let k = 0; k + 3 < flat.length; k += 2) {
      L += Math.sqrt(Math.pow(flat[k + 2] - flat[k], 2) + Math.pow(flat[k + 3] - flat[k + 1], 2))
    }
    return L
  }

  private initThreads() {
    const N = this.threadCount
    const total = this.pathLength(SENNE_MAIN)
    this.spacing = total / N
    const pts = this.resample(SENNE_MAIN, this.spacing)
    for (let i = 0; i < N; i++) {
      const p = pts[Math.min(pts.length - 1, Math.round(((i + 0.5) * (pts.length - 1)) / N))]
      this.xs.push(p[0])
      this.zRiver.push(p[1])
      const r = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1)
      this.zs.push(p[1] + (r - 0.5) * this.depthStagger)
      this.pull.push(0)
      this.vel.push(0)
      this.life.push(0)
      this.wob.push(0)
      this.wobV.push(0)
      this.bx.push(0)
      this.bz.push(0)
      this.bvx.push(0)
      this.bvz.push(0)
      this.rise.push(0)
      this.dropT0.push(-1)
      this.hold.push(0)
      this.lifeNext.push(0)
    }
  }

  private buildMesh() {
    this.builder = new MeshBuilder([
      {name: "position", components: 3},
      {name: "texture0", components: 2},
      {name: "texture1", components: 2},
    ])
    this.builder.topology = MeshTopology.Triangles
    this.builder.indexType = MeshIndexType.UInt16
    const ring = this.SIDES
    this.VPT = (this.SEG + 1) * ring
    // tube ring, lit from upper-left-front in the x-z plane
    const rad = (this.spacing * this.threadFill) / 2
    const lx = -0.45
    const lz = 0.89
    for (let j = 0; j < ring; j++) {
      const a = Math.PI / 2 + (2 * Math.PI * j) / ring
      const nx = Math.cos(a)
      const nz = Math.sin(a)
      this.rx.push(nx * rad)
      this.rz.push(nz * rad)
      this.rsh.push(Math.max(0, Math.min(1, 0.5 + 0.5 * (nx * lx + nz * lz))))
    }
    const N = this.threadCount
    this.cv = new Array(N * this.VPT * this.STRIDE).fill(0)
    for (let i = 0; i < N; i++) {
      this.cLen.push(0)
      this.cWob.push(0)
      this.cQ.push(0)
      this.cBx.push(0)
      this.cBz.push(0)
      this.cBy.push(0)
      this.writeThread(i, 0, 0)
    }
    this.builder.appendVerticesInterleaved(this.cv)
    const idx: number[] = []
    for (let i = 0; i < N; i++) {
      const b = i * this.VPT
      for (let r = 0; r < this.SEG; r++) {
        for (let j = 0; j < ring; j++) {
          const a0 = b + r * ring + j
          const a1 = b + r * ring + ((j + 1) % ring)
          idx.push(a0, a1, a0 + ring, a1, a1 + ring, a0 + ring) // counter-clockwise seen from outside
        }
      }
    }
    this.builder.appendIndices(idx)
    this.builder.updateMesh()
    this.rmv.mesh = this.builder.getMesh()
  }

  /**
   * Thread i as a thin tube rooted in the river (pulling brings the top down), written in place into cv.
   * texture0 = anamorphic window UV of the thread's centre line (the whole tube shares one picture sample,
   * so no thread is split lengthwise); texture1 = (s + 2 * q, shade + 2 * i), q = lifeQ + 101 * dropQ.
   * Whole-number parts are constant along a thread; the varying s and shade are the fractions.
   */
  private writeThread(i: number, len: number, q: number) {
    const cv = this.cv
    const S = this.STRIDE
    const x0 = this.xs[i]
    const zc = this.zs[i]
    const w = this.wob[i]
    const H = this.H
    const eyeY = -this.topAboveEye
    const iu = 1 / (this.ANA_U1 - this.ANA_U0)
    const iv = 1 / (this.ANA_V1 - this.ANA_V0)
    const bx = this.bx[i]
    const bz = this.bz[i]
    const bent = bx !== 0 || bz !== 0
    const bY = this.bendY
    const bS = 1 / Math.max(5, this.headBendSpan)
    let inv = 1 / Math.max(1, this.distance - zc)
    let o = i * this.VPT * S
    for (let r = 0; r <= this.SEG; r++) {
      const s = r / this.SEG // 0 top, 1 bottom (river)
      const y = -H + (1 - s) * len
      let xr = x0 + w * (1 - s) * (1 - s)
      let zr = zc
      if (bent) {
        // strongest at head height, the root stays in the river
        const e = (y - bY) * bS
        const bw = Math.exp(-e * e) * Math.min(1, 3 * (1 - s))
        xr += bx * bw
        zr += bz * bw
        inv = 1 / Math.max(1, this.distance - zr)
      }
      const au = (xr * inv - this.ANA_U0) * iu
      const av = ((y - eyeY) * inv - this.ANA_V0) * iv
      const u1 = 2 * q + s
      for (let j = 0; j < this.SIDES; j++) {
        cv[o] = xr + this.rx[j]
        cv[o + 1] = y
        cv[o + 2] = zr + this.rz[j]
        cv[o + 3] = au
        cv[o + 4] = av
        cv[o + 5] = u1
        cv[o + 6] = this.rsh[j] + 2 * i // shade + 2 * thread index (its own dormant phase in the shader)
        o += S
      }
    }
  }

  /** Rewrite the threads whose length, wobble, life or droplet changed; few -> per vertex, many -> one bulk upload. */
  private syncCurtain() {
    const N = this.threadCount
    const H = this.H
    const T = Math.max(0.3, this.dropTime)
    let n = 0
    for (let i = 0; i < N; i++) {
      const rr = this.rise[i]
      const len = (H - this.pull[i]) * rr * rr * (3 - 2 * rr)
      // packed per thread: life and droplet position (0 = none, else 1 + position along the thread * 100)
      const dq = this.dropT0[i] >= 0 ? 1 + Math.round(Math.min(1, (this.now - this.dropT0[i]) / T) * 100) : 0
      const q = Math.round(this.life[i] * 100) + 101 * dq
      // a head-height shift moves a bent thread by ~2% of its bend per cm: rewrite once that adds up
      const bm = Math.abs(this.bx[i]) + Math.abs(this.bz[i])
      const bentMoved =
        Math.abs(this.bx[i] - this.cBx[i]) >= 0.2 ||
        Math.abs(this.bz[i] - this.cBz[i]) >= 0.2 ||
        (bm === 0 && (this.cBx[i] !== 0 || this.cBz[i] !== 0)) ||
        (bm > 0 && Math.abs(this.bendY - this.cBy[i]) * bm >= 4)
      // one exact write once the thread has come to rest (the thresholds below may leave a hair's offset)
      const atRest = rr === 1 && this.pull[i] === 0 && this.vel[i] === 0 && this.wob[i] === 0 && (len !== this.cLen[i] || this.cWob[i] !== 0)
      if (!bentMoved && !atRest && q === this.cQ[i] && Math.abs(len - this.cLen[i]) < 0.05 && Math.abs(this.wob[i] - this.cWob[i]) < 0.03) continue
      this.cLen[i] = len
      this.cWob[i] = this.wob[i]
      this.cQ[i] = q
      this.cBx[i] = this.bx[i]
      this.cBz[i] = this.bz[i]
      this.cBy[i] = this.bendY
      this.writeThread(i, len, q)
      this.changed[n++] = i
    }
    if (n === 0) return
    if (n * this.VPT > 500) {
      this.builder.eraseVertices(0, this.builder.getVerticesCount())
      this.builder.appendVerticesInterleaved(this.cv)
    } else {
      const cv = this.cv
      const v7 = this.v7
      const S = this.STRIDE
      for (let c = 0; c < n; c++) {
        const v0 = this.changed[c] * this.VPT
        for (let v = 0; v < this.VPT; v++) {
          const o = (v0 + v) * S
          for (let k = 0; k < S; k++) v7[k] = cv[o + k]
          this.builder.setVertexInterleaved(v0 + v, v7)
        }
      }
    }
    this.builder.updateMesh()
  }

  /** Floor map: the Senne under the threads + every waterway around it, most of them underground. */
  private buildFloor() {
    const main = this.resample(SENNE_MAIN, 2)
    const total = main[main.length - 1][2]
    this.riverTotal = total
    this.floorLines.push({
      kind: 0,
      w: this.riverWidth,
      pts: main.map((p) => [p[0], p[1], p[2], Math.min(this.threadCount - 1, Math.floor((p[2] / total) * this.threadCount)), 1]),
    })
    // the depth stagger sets thread feet off the ribbon: a thin root from the river to each foot, lit with its life
    for (let i = 0; i < this.threadCount; i++) {
      const dz = this.zs[i] - this.zRiver[i]
      if (Math.abs(dz) < this.riverWidth * 0.4) continue
      this.floorLines.push({
        kind: 0,
        w: 0.7,
        // along continues from the thread's place on the river, so bands and the pull flow run on up the root
        pts: [
          [this.xs[i], this.zRiver[i], this.alongOf(i), i, 1],
          [this.xs[i], this.zs[i], this.alongOf(i) + Math.abs(dz), i, 1],
        ],
      })
    }
    for (let li = 0; li < WATER_LINES.length; li++) {
      const line = WATER_LINES[li]
      const xz: number[] = []
      for (let k = 0; k + 2 < line.pts.length; k += 3) xz.push(line.pts[k], line.pts[k + 1])
      if (xz.length < 4) continue
      // carry the edge fade of the nearest source point; underground lines take life from their stream nodes
      const ids = this.lineNodeIds[li] || []
      const sp = Math.max(0.5, this.streamSpacing)
      const pts = this.resample(xz, 2).map((p) => [
        p[0],
        p[1],
        p[2],
        -1,
        this.fadeAt(line.pts, p[0], p[1]),
        line.kind !== 1 ? -1 : ids.length > 0 ? ids[Math.min(ids.length - 1, Math.round(p[2] / sp))] : this.nearestNode(p[0], p[1]),
      ])
      if (pts.length > 1) this.floorLines.push({kind: line.kind, w: line.w, pts: pts})
    }
    const obj = global.scene.createSceneObject("SenneFloorMap")
    obj.setParent(this.getSceneObject())
    obj.getTransform().setLocalPosition(new vec3(0, -this.H + 0.5, 0))
    const vis = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    vis.mainMaterial = this.riverMaterial
    vis.setRenderOrder(-1) // floor layers draw before the curtain (see onAwake)
    this.floorBuilder = new MeshBuilder([
      {name: "position", components: 3},
      {name: "texture0", components: 2},
      {name: "texture1", components: 2},
    ])
    this.floorBuilder.topology = MeshTopology.Triangles
    this.floorBuilder.indexType = MeshIndexType.UInt16
    this.floorVerts = this.floorData()
    this.floorBuilder.appendVerticesInterleaved(this.floorVerts)
    const idx: number[] = []
    let base = 0
    for (const line of this.floorLines) {
      for (let k = 0; k + 1 < line.pts.length; k++) {
        const a0 = base + k * 2
        idx.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3)
      }
      base += line.pts.length * 2
    }
    this.floorBuilder.appendIndices(idx)
    this.floorBuilder.updateMesh()
    vis.mesh = this.floorBuilder.getMesh()
  }

  /** texture0 = (cm along, across 0..1); texture1 = (life, kind * 2 + edge fade). Also fills floorSrc. */
  private floorData(): number[] {
    const out: number[] = []
    this.floorSrc = []
    const mean = this.alive
    for (const line of this.floorLines) {
      const w = line.w / 2
      const y = line.kind === 0 ? 0 : line.kind === 1 ? -0.3 : -0.15
      const pts = line.pts
      for (let k = 0; k < pts.length; k++) {
        const p = pts[k]
        const q0 = pts[Math.max(0, k - 1)]
        const q1 = pts[Math.min(pts.length - 1, k + 1)]
        let tx = q1[0] - q0[0]
        let tz = q1[1] - q0[1]
        const tl = Math.max(1e-4, Math.sqrt(tx * tx + tz * tz))
        tx /= tl
        tz /= tl
        const L = p[3] >= 0 ? this.life[p[3]] : p.length > 5 && p[5] >= 0 ? this.sLife[p[5]] : mean
        // open water (kind 2) never reads life in the shader
        this.floorSrc.push(line.kind === 2 ? -99 : p[3] >= 0 ? p[3] : p.length > 5 && p[5] >= 0 ? -(p[5] + 2) : -1)
        const kf = line.kind * 2 + Math.min(0.999, p[4])
        for (let side = 0; side < 2; side++) {
          const o = side === 0 ? -w : w
          out.push(p[0] - tz * o, y, p[1] + tx * o)
          out.push(p[2], side)
          out.push(L, kf)
        }
      }
    }
    return out
  }

  /** Edge fade of the source point nearest to (x, z); src = flat [x, z, fade, ...]. */
  private fadeAt(src: number[], x: number, z: number): number {
    let best = 0
    let bd = 1e9
    for (let k = 0; k + 2 < src.length; k += 3) {
      const d = Math.abs(src[k] - x) + Math.abs(src[k + 1] - z)
      if (d < bd) {
        bd = d
        best = k
      }
    }
    return src[best + 2]
  }

  private nearestNode(x: number, z: number): number {
    let best = -1
    let bd = 1e9
    for (let k = 0; k < this.sx.length; k++) {
      const d = Math.abs(this.sx[k] - x) + Math.abs(this.sz[k] - z)
      if (d < bd) {
        bd = d
        best = k
      }
    }
    return best
  }

  /** Cheap deterministic 0..1 noise. */
  private hash(n: number): number {
    const v = Math.sin(n * 12.9898 + 78.233) * 43758.5453
    return v - Math.floor(v)
  }

  /**
   * Underground stream network: nodes along every culverted line, linked at junctions. Network distance
   * from the Senne (multi-source Dijkstra) orders the rise and the spread of life.
   */
  private initStreams() {
    const lineNodes: number[][] = []
    const sp = Math.max(0.5, this.streamSpacing)
    for (let li = 0; li < WATER_LINES.length; li++) {
      const line = WATER_LINES[li]
      this.lineNodeIds.push([])
      if (line.kind !== 1) continue
      const xz: number[] = []
      for (let k = 0; k + 2 < line.pts.length; k += 3) xz.push(line.pts[k], line.pts[k + 1])
      if (xz.length < 4 || this.pathLength(xz) < sp * 2) continue
      const ids: number[] = this.lineNodeIds[li]
      for (const p of this.resample(xz, sp)) {
        ids.push(this.sx.length)
        this.sx.push(p[0])
        this.sz.push(p[1])
        this.sFade.push(this.fadeAt(line.pts, p[0], p[1]))
      }
      lineNodes.push(ids)
    }
    const n = this.sx.length
    const nb: number[][] = []
    const nw: number[][] = []
    for (let i = 0; i < n; i++) {
      nb.push([])
      nw.push([])
    }
    const link = (a: number, b: number, w: number) => {
      nb[a].push(b)
      nw[a].push(w)
      nb[b].push(a)
      nw[b].push(w)
    }
    const d2 = (a: number, b: number) => Math.sqrt(Math.pow(this.sx[a] - this.sx[b], 2) + Math.pow(this.sz[a] - this.sz[b], 2))
    for (const ids of lineNodes) for (let k = 0; k + 1 < ids.length; k++) link(ids[k], ids[k + 1], d2(ids[k], ids[k + 1]))
    // junctions: each line end joins the nearest node of another line within 3 cm
    for (let li = 0; li < lineNodes.length; li++) {
      const ends = [lineNodes[li][0], lineNodes[li][lineNodes[li].length - 1]]
      for (const e of ends) {
        let best = -1
        let bd = 3
        for (let lj = 0; lj < lineNodes.length; lj++) {
          if (lj === li) continue
          for (const m of lineNodes[lj]) {
            const d = d2(e, m)
            if (d < bd) {
              bd = d
              best = m
            }
          }
        }
        if (best >= 0) link(e, best, bd)
      }
    }
    // distance to the curtain threads; nodes at the Senne are the sources
    const dMain: number[] = []
    const jMain: number[] = []
    for (let i = 0; i < n; i++) {
      let bj = 0
      let bd = 1e18
      for (let j = 0; j < this.threadCount; j++) {
        const dx = this.xs[j] - this.sx[i]
        const dz = this.zs[j] - this.sz[i]
        const d = dx * dx + dz * dz
        if (d < bd) {
          bd = d
          bj = j
        }
      }
      dMain.push(Math.sqrt(bd))
      jMain.push(bj)
    }
    // shortest network distance from the Senne: queue relaxation (the graph is chains + a few junctions)
    const dist: number[] = []
    const src: number[] = []
    const inQ: boolean[] = []
    const queue: number[] = []
    for (let i = 0; i < n; i++) {
      const isSrc = dMain[i] < 5
      dist.push(isSrc ? dMain[i] : 1e9)
      src.push(jMain[i])
      inQ.push(isSrc)
      if (isSrc) queue.push(i)
    }
    for (let head = 0; head < queue.length; head++) {
      const u = queue[head]
      inQ[u] = false
      for (let k = 0; k < nb[u].length; k++) {
        const v = nb[u][k]
        if (dist[u] + nw[u][k] < dist[v] - 1e-6) {
          dist[v] = dist[u] + nw[u][k]
          src[v] = src[u]
          if (!inQ[v]) {
            inQ[v] = true
            queue.push(v)
          }
        }
      }
    }
    for (let i = 0; i < n; i++) {
      // streams not joined to the Senne in the data: as if joined straight across
      if (dist[i] >= 1e9) dist[i] = dMain[i] * 1.3 + 40
      this.sDist.push(dist[i])
      this.sMain.push(src[i])
      this.sLife.push(0)
      this.sGain.push(0.35 + 0.65 * Math.exp(-dist[i] / 120))
      this.sRate.push(Math.max(0.1, Math.exp(-dist[i] / 80)))
    }
    // threads rise along every stream (every other node): tallest where it meets the Senne, shorter further
    // along, and low on the viewer's side of the curtain so they do not hide it
    this.nStreamNodes = n
    const maxThreads = Math.floor(65000 / 4)
    for (let i = 0; i < n && this.streamThreads.length < maxThreads; i++) {
      if (dMain[i] < 4 || i % 2 === 1) continue
      const count = 1
      for (let c = 0; c < count && this.streamThreads.length < maxThreads; c++) {
        const r1 = this.hash(i * 7.7 + c * 1.3)
        const r2 = this.hash(i * 5.3 + c * 2.9)
        const r3 = this.hash(i * 9.1 + c * 4.1)
        const x = this.sx[i] + (r1 - 0.5) * 1.8
        const z = this.sz[i] + (r2 - 0.5) * 1.8
        const zRiver = this.zs[jMain[i]]
        const t = Math.max(0, Math.min(1, (z - zRiver - 3) / 22))
        const front = t * t * (3 - 2 * t)
        const near = Math.exp(-this.sDist[i] / 150) // 1 at the Senne, 0.5 at 100 cm along the stream
        const jit = 0.9 + 0.2 * r3
        const tall = (25 + (this.streamHeight - 25) * near) * jit
        const low = (10 + 14 * near) * jit
        const t0 = 0.5 + this.riseTime * 0.7 + this.sDist[i] / 50 + r1 * 0.8
        this.streamThreads.push({
          node: i,
          w: this.threadWidth,
          x: x,
          z: z,
          h: tall + (low - tall) * front,
          lx: (r3 - 0.5) * 2.4,
          lz: (r1 - 0.5) * 2.4,
          T: Math.min(240, Math.round(t0 * 10)),
          d: 0,
          f: this.sFade[i] * this.streamBrightness * (0.65 + 0.35 * near),
        })
      }
    }
    // dashes of light along every stream line, one per node, lying along the line
    for (const ids of lineNodes) {
      for (let k = 0; k < ids.length; k++) {
        const i = ids[k]
        const a = ids[Math.max(0, k - 1)]
        const b = ids[Math.min(ids.length - 1, k + 1)]
        let tx = this.sx[b] - this.sx[a]
        let tz = this.sz[b] - this.sz[a]
        const tl = Math.max(1e-4, Math.sqrt(tx * tx + tz * tz))
        tx /= tl
        tz /= tl
        this.dashes.push({
          node: i,
          x: this.sx[i],
          z: this.sz[i],
          tx: tx,
          tz: tz,
          len: sp * 0.6,
          wid: 0.5,
          u2: 2 * Math.min(4000, Math.round(this.sDist[i])),
          kf: 18 + Math.min(0.999, this.sFade[i] * this.streamBrightness),
        })
      }
    }
    if (this.isEditor) print("[Fabric] stream nodes " + n + ", threads " + this.streamThreads.length + ", dashes " + this.dashes.length)
  }

  /**
   * Groundwater threads over the whole map, from GW_ROOTS (x, z, depth m, edge fade): a share of the points,
   * more of them, taller and brighter where the water table is shallow; low on the viewer's side of the curtain.
   * Each is fed from the nearest curtain thread.
   */
  private initGroundwater() {
    const recs: {x: number; z: number; depth: number; edge: number; j: number; dist: number; k: number}[] = []
    for (let k = 0; k + 3 < GW_ROOTS.length; k += 4) {
      const x = GW_ROOTS[k]
      const z = GW_ROOTS[k + 1]
      // (near-)nearest curtain thread: coarse pass over every 6th thread, then the 8 either side of the best.
      // The threads run in order along the river; with the depth stagger this can pick a thread a little
      // off the true nearest, which is fine: it only says which curtain thread feeds this one with life.
      let bj = 0
      let bd = 1e18
      for (let j = 0; j < this.threadCount; j += 6) {
        const dx = this.xs[j] - x
        const dz = this.zs[j] - z
        const d = dx * dx + dz * dz
        if (d < bd) {
          bd = d
          bj = j
        }
      }
      const c0 = Math.max(0, bj - 8)
      const c1 = Math.min(this.threadCount - 1, bj + 8)
      for (let j = c0; j <= c1; j++) {
        const dx = this.xs[j] - x
        const dz = this.zs[j] - z
        const d = dx * dx + dz * dz
        if (d < bd) {
          bd = d
          bj = j
        }
      }
      if (bd < 35 * 35) {
        // near the curtain: exact search (the coarse one is off by at most ~28 cm there)
        for (let j = 0; j < this.threadCount; j++) {
          const dx = this.xs[j] - x
          const dz = this.zs[j] - z
          const d = dx * dx + dz * dz
          if (d < bd) {
            bd = d
            bj = j
          }
        }
        if (bd < 16) continue // a curtain thread stands here (feet are staggered off the river line)
      }
      recs.push({x: x, z: z, depth: GW_ROOTS[k + 2], edge: GW_ROOTS[k + 3], j: bj, dist: Math.sqrt(bd) + 20, k: k})
    }
    recs.sort((a, b) => a.dist - b.dist)
    const maxThreads = Math.floor(65000 / 4)
    for (const r of recs) {
      if (this.gwThreads.length >= maxThreads) break
      const near = Math.exp(-Math.max(0, r.depth - 2) / 12) // 1 within 2 m, 0.6 at 8 m, 0.2 at 21 m, 0.08 at 32 m
      // depth shows as density, height and brightness: shallow water = more, taller, brighter threads
      if (this.hash(r.k * 0.731 + 3) >= Math.min(1, this.groundwaterShare * (0.55 + 0.9 * near))) continue
      const node = this.sx.length
      this.sx.push(r.x)
      this.sz.push(r.z)
      this.sFade.push(r.edge * this.groundwaterBrightness * (0.55 + 0.45 * near))
      this.sDist.push(r.dist)
      this.sMain.push(r.j)
      this.sLife.push(0)
      this.sGain.push((0.3 + 0.5 * Math.exp(-r.dist / 120)) * (0.4 + 0.6 * near))
      this.sRate.push(Math.max(0.1, Math.exp(-r.dist / 80)))
      const r1 = this.hash(r.k * 0.425 + 11)
      const r2 = this.hash(r.k * 0.575 + 5)
      // viewer's side of the curtain: lower, so the curtain and the picture stay clear
      const dz = Math.max(0, Math.min(1, (r.z - this.zs[r.j] - 10) / 50))
      const front = 1 - 0.65 * dz * dz * (3 - 2 * dz)
      const h = (8 + (this.groundwaterHeight - 8) * near * (0.88 + 0.24 * r2)) * front
      const t0 = 0.5 + this.riseTime * 0.7 + 1.5 + r.dist / 60 + r1 * 1.2 + Math.min(32, r.depth) * 0.06
      this.gwThreads.push({
        node: node,
        w: this.threadWidth * (0.7 + 0.3 * near),
        x: r.x,
        z: r.z,
        h: h,
        lx: (r1 - 0.5) * 1.6 * (h / 30),
        lz: (r2 - 0.5) * 1.6 * (h / 30),
        T: Math.min(240, Math.round(t0 * 10)),
        d: 0,
        f: this.sFade[node],
      })
    }
    if (this.isEditor) print("[Fabric] groundwater threads " + this.gwThreads.length + " of " + recs.length + " points")
  }

  /** One floor-material mesh whose items take their life from nodes [from, to), written in place on change. */
  private addGroup(name: string, items: {node: number}[], verts: number[], idx: number[], vpt: number, interval: number) {
    if (items.length === 0) return
    const obj = global.scene.createSceneObject(name)
    obj.setParent(this.getSceneObject())
    obj.getTransform().setLocalPosition(new vec3(0, -this.H + 0.5, 0))
    const vis = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    vis.mainMaterial = this.riverMaterial
    vis.setRenderOrder(-1) // floor layers draw before the curtain (see onAwake)
    const builder = this.newFloorBuilder()
    builder.appendVerticesInterleaved(verts)
    builder.appendIndices(idx)
    builder.updateMesh()
    vis.mesh = builder.getMesh()
    const built: number[] = []
    for (const it of items) built.push(this.sLife[it.node])
    // staggered phases so two groups never upload on the same frame
    // thread groups (items with a height) also follow the map lift: their top vertices move
    const hs: number[] | null = (items[0] as any).h !== undefined ? items.map((it) => (it as any).h as number) : null
    const lifts: number[] | null = hs ? items.map(() => 0) : null
    let nodeItems: number[][] | null = null
    if (hs) {
      nodeItems = new Array(this.sx.length)
      for (let t = 0; t < items.length; t++) {
        const nd = items[t].node
        if (!nodeItems[nd]) nodeItems[nd] = []
        nodeItems[nd].push(t)
      }
    }
    this.groups.push({
      items: items,
      built: built,
      builder: builder,
      verts: verts,
      vpt: vpt,
      interval: interval,
      t: -0.045 * this.groups.length,
      hs: hs,
      lifts: lifts,
      nodeItems: nodeItems,
      pend: false,
    })
  }

  /**
   * Threads over the map as single quads turned towards the start spot (4 vertices each, cheap on device):
   * texture0 = (s + 2 * rise start in 0.1 s, side), s = 0 at the foot .. 1 at the top; texture1 = (life, 6 + fade).
   */
  private buildBillboardGroup(name: string, threads: ThreadRec[], interval: number) {
    const out: number[] = []
    const idx: number[] = []
    for (let t = 0; t < threads.length; t++) {
      const th = threads[t]
      // side vector: across the line of sight from the start spot (floor space: spot at x = 0, z = distance)
      let ax = this.distance - th.z
      let az = th.x
      const al = Math.max(1e-4, Math.sqrt(ax * ax + az * az))
      ax = (ax / al) * th.w * 0.5
      az = (az / al) * th.w * 0.5
      const L = this.sLife[th.node]
      const f = 6 + Math.min(0.999, Math.max(0, th.f))
      for (let v = 0; v < 2; v++) {
        for (let u = 0; u < 2; u++) {
          const sd = u * 2 - 1
          out.push(th.x + th.lx * v + ax * sd, th.h * v, th.z + th.lz * v + az * sd)
          out.push(v + 2 * th.T, u)
          out.push(L, f)
        }
      }
      const a0 = t * 4
      idx.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3)
    }
    this.addGroup(name, threads, out, idx, 4, interval)
  }

  /**
   * Flat quads on the floor (stream dashes): 4 vertices each, (u, v) corners. texture0 = (u + u2, v),
   * texture1 = (life, kind * 2 + fade) with kf = that packed value.
   */
  private buildQuadGroup(name: string, quads: QuadRec[], interval: number) {
    const out: number[] = []
    const idx: number[] = []
    for (let q = 0; q < quads.length; q++) {
      const d = quads[q]
      const L = this.sLife[d.node]
      // where this stream meets the Senne, cm along the ribbon (the energy pulse's path = that gap + d.u2 / 2)
      const vJ = 2 * Math.round(this.alongOf(this.sMain[d.node]))
      for (let v = 0; v < 2; v++) {
        for (let u = 0; u < 2; u++) {
          const a = (u - 0.5) * d.len
          const c = (v - 0.5) * d.wid
          out.push(d.x + d.tx * a - d.tz * c, 0.1, d.z + d.tz * a + d.tx * c)
          out.push(u + d.u2, v + vJ)
          out.push(L, d.kf)
        }
      }
      const a0 = q * 4
      idx.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3)
    }
    this.addGroup(name, quads, out, idx, 4, interval)
  }

  /** Soft ring on the floor at the start spot (kind 7); its life slot = 1 while the head is inside. */
  private buildRing() {
    const obj = global.scene.createSceneObject("StartSpotRing")
    obj.setParent(this.getSceneObject())
    obj.getTransform().setLocalPosition(new vec3(0, -this.H + 0.5, 0))
    const vis = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    vis.mainMaterial = this.riverMaterial
    vis.setRenderOrder(-1)
    this.ringBuilder = this.newFloorBuilder()
    this.setRing(0)
    vis.mesh = this.ringBuilder.getMesh()
  }

  /**
   * The ring as an annulus (the shader's ring lives at 0.82..1.18 of the radius; a full quad shaded ~65% empty
   * pixels), keeping the old quad's uv. While the head is inside, a disc fills it for the inner glow.
   */
  private setRing(inside: number) {
    const R = Math.max(1, this.ringRadius)
    const h = R * 1.25
    const r0 = R * 0.82
    const r1 = R * 1.18
    const n = 48
    const v: number[] = []
    const idx: number[] = []
    const put = (x: number, z: number) => v.push(x, 0.2, this.distance + z, 0.5 + x / (2 * h), 0.5 + z / (2 * h), inside, 14.9)
    for (let k = 0; k <= n; k++) {
      const a = (2 * Math.PI * k) / n
      put(Math.cos(a) * r0, Math.sin(a) * r0)
      put(Math.cos(a) * r1, Math.sin(a) * r1)
      if (k < n) idx.push(2 * k, 2 * k + 2, 2 * k + 1, 2 * k + 1, 2 * k + 2, 2 * k + 3)
    }
    if (inside) {
      const c = v.length / this.STRIDE
      put(0, 0)
      for (let k = 0; k < n; k++) idx.push(c, 2 * k, 2 * k + 2)
    }
    const b = this.ringBuilder
    if (b.getVerticesCount() > 0) {
      b.eraseIndices(0, b.getIndicesCount())
      b.eraseVertices(0, b.getVerticesCount())
    }
    b.appendVerticesInterleaved(v)
    b.appendIndices(idx)
    b.updateMesh()
  }

  private newFloorBuilder(): MeshBuilder {
    const b = new MeshBuilder([
      {name: "position", components: 3},
      {name: "texture0", components: 2},
      {name: "texture1", components: 2},
    ])
    b.topology = MeshTopology.Triangles
    b.indexType = MeshIndexType.UInt16
    return b
  }

  /**
   * Two crossed quads per thread (one faces the viewer, one the sides), leaning a little at the top.
   * Per vertex: texture0 = (s + 2 * rise start, side + 2 * depth m), texture1 = (life, 6 + edge fade).
   */


  /** Depth to the water table: contour ribbons every 2 m (static). texture1 = (depth / 40, 8 + edge fade). */
  private buildWaterTable() {
    const out: number[] = []
    const idx: number[] = []
    const w = 0.22
    for (const line of GW_ISOBATHS) {
      const p = line.pts
      const n = Math.floor(p.length / 3)
      if (n < 2 || (out.length / this.STRIDE + n * 2) > 65000) continue
      const base = out.length / this.STRIDE
      let along = 0
      for (let k = 0; k < n; k++) {
        const x = p[k * 3]
        const z = p[k * 3 + 1]
        const k0 = Math.max(0, k - 1)
        const k1 = Math.min(n - 1, k + 1)
        let tx = p[k1 * 3] - p[k0 * 3]
        let tz = p[k1 * 3 + 1] - p[k0 * 3 + 1]
        const tl = Math.max(1e-4, Math.sqrt(tx * tx + tz * tz))
        tx /= tl
        tz /= tl
        if (k > 0) along += Math.sqrt(Math.pow(x - p[k * 3 - 3], 2) + Math.pow(z - p[k * 3 - 2], 2))
        const kf = 8 + Math.min(0.999, p[k * 3 + 2] * this.contourBrightness)
        for (let side = 0; side < 2; side++) {
          const o = side === 0 ? -w : w
          out.push(x - tz * o, -0.45, z + tx * o, along, side, line.d / 40, kf)
        }
        if (k + 1 < n) {
          const a0 = base + k * 2
          idx.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3)
        }
      }
    }
    if (out.length === 0) return
    const obj = global.scene.createSceneObject("WaterTableMap")
    obj.setParent(this.getSceneObject())
    obj.getTransform().setLocalPosition(new vec3(0, -this.H + 0.5, 0))
    const vis = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    vis.mainMaterial = this.riverMaterial
    vis.setRenderOrder(-1) // floor layers draw before the curtain (see onAwake)
    const builder = this.newFloorBuilder()
    builder.appendVerticesInterleaved(out)
    builder.appendIndices(idx)
    builder.updateMesh()
    vis.mesh = builder.getMesh()
  }

  /** Monitoring wells: a tube that fills to the measured water level, plus a bead at the level. */
  private buildWells() {
    if (GW_WELLS.length === 0) return
    for (const w of GW_WELLS) this.wellFirst.push(this.wellLevel(w, 0))
    this.wellObj = global.scene.createSceneObject("GroundwaterWells")
    this.wellObj.setParent(this.getSceneObject())
    this.wellObj.getTransform().setLocalPosition(new vec3(0, -this.H + 0.5, 0))
    const vis = this.wellObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    vis.mainMaterial = this.riverMaterial
    vis.setRenderOrder(-1) // floor layers draw before the curtain (see onAwake)
    this.wellBuilder = this.newFloorBuilder()
    this.wellBuilder.appendVerticesInterleaved(this.wellData(0))
    const idx: number[] = []
    // per well: 3 parts (tube, bead, first-level marker) x 2 crossed quads x 4 vertices
    for (let q = 0; q < GW_WELLS.length * 6; q++) {
      const a0 = q * 4
      idx.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3)
    }
    this.wellBuilder.appendIndices(idx)
    this.wellBuilder.updateMesh()
    vis.mesh = this.wellBuilder.getMesh()
    this.wellObj.enabled = false
  }

  /** Level 0..1 of a well (1 = water at the ground) at replay phase p (0 = first year, 1 = last). */
  private wellLevel(w: {years: number[]; depth: number[]}, p: number): number {
    const y = w.years[0] + p * (w.years[w.years.length - 1] - w.years[0])
    let d = w.depth[w.depth.length - 1]
    for (let k = 0; k + 1 < w.years.length; k++) {
      if (y <= w.years[k + 1]) {
        const f = (y - w.years[k]) / Math.max(1e-3, w.years[k + 1] - w.years[k])
        d = w.depth[k] + (w.depth[k + 1] - w.depth[k]) * Math.max(0, Math.min(1, f))
        break
      }
    }
    return Math.max(0.03, Math.min(1, 1 - d / 40))
  }

  /** Well tubes, beads and first-level markers, written in place into wellVerts (no new arrays). */
  private wellData(p: number): number[] {
    const out = this.wellVerts
    let o = 0
    const quad = (cx: number, cy: number, cz: number, hw: number, h0: number, h1: number, plane: number, lv: number, kf: number, bead: boolean) => {
      const px = plane === 0 ? hw : 0
      const pz = plane === 0 ? 0 : hw
      for (let r = 0; r < 2; r++) {
        for (let side = 0; side < 2; side++) {
          const sg = side === 0 ? -1 : 1
          out[o++] = cx + px * sg
          out[o++] = cy + (r === 0 ? h0 : h1)
          out[o++] = cz + pz * sg
          out[o++] = bead ? side : r
          out[o++] = bead ? r : side
          out[o++] = lv
          out[o++] = kf
        }
      }
    }
    for (let wi = 0; wi < GW_WELLS.length; wi++) {
      const w = GW_WELLS[wi]
      const lv = this.wellLevel(w, p)
      const first = this.wellFirst[wi]
      for (let plane = 0; plane < 2; plane++) quad(w.x, 0, w.z, 0.35, 0, this.WELL_H, plane, lv, 10.999, false)
      const by = lv * this.WELL_H
      for (let plane = 0; plane < 2; plane++) quad(w.x, by, w.z, 1.4, -1.4, 1.4, plane, 1, 12.999, true)
      const fy = first * this.WELL_H
      for (let plane = 0; plane < 2; plane++) quad(w.x, fy, w.z, 0.8, -0.8, 0.8, plane, 0.35, 12.999, true)
    }
    return out
  }

  /**
   * Thin invisible slab through the middle of the curtain + Interactable: the IK cursor lands among the
   * threads (a deep box put it 40-65 cm in front of them), and the band under it lights up before the pinch.
   */
  private createGrabZone() {
    let x0 = 1e9
    let x1 = -1e9
    let zSum = 0
    for (let i = 0; i < this.threadCount; i++) {
      x0 = Math.min(x0, this.xs[i])
      x1 = Math.max(x1, this.xs[i])
      zSum += this.zs[i]
    }
    this.zMid = zSum / Math.max(1, this.threadCount)
    const zone = global.scene.createSceneObject("GrabZone")
    zone.setParent(this.getSceneObject())
    zone.getTransform().setLocalPosition(new vec3((x0 + x1) / 2, -this.H / 2 + 5, this.zMid))
    const col = zone.createComponent("Physics.ColliderComponent") as ColliderComponent
    const box = Shape.createBoxShape()
    box.size = new vec3(x1 - x0 + 12, this.H + 10, 2)
    col.shape = box
    col.fitVisual = false
    this.grab = zone.createComponent(Interactable.getTypeName()) as Interactable
    this.grab.targetingMode = 2 // indirect (ray); close pinches are caught by tryDirectGrab
    this.grab.useFilteredPinch = true // steadier pinch while the hand moves fast
    this.grab.keepHoverOnTrigger = true
  }

  private place() {
    const cam = this.camera.getTransform()
    const p = cam.getWorldPosition()
    const back = cam.back // camera looks along -Z, so "back" is where it faces
    let f = new vec3(back.x, 0, back.z)
    if (f.length < 1e-3) f = new vec3(0, 0, -1)
    f = f.normalize()
    const pos = p.add(f.uniformScale(this.distance)).add(new vec3(0, this.topAboveEye, 0))
    this.tr.setWorldPosition(pos)
    // local +Z points back towards the user
    this.tr.setWorldRotation(quat.lookAt(f.uniformScale(-1), vec3.up()))
    this.inv = this.tr.getInvertedWorldTransform()
  }

  // ---------- interaction ----------

  /** The interactor in curtain space: a hand point for a direct pinch near the threads, else a ray. */
  private interactorRay(it: Interactor): {o: vec3; d: vec3 | null} | null {
    const sp = it.startPoint
    if (!sp) return null
    const o = this.inv.multiplyPoint(sp)
    const dir = it.direction
    if (!dir) return {o: o, d: null}
    const d = this.inv.multiplyDirection(dir)
    if (Math.abs(d.z) < 1e-4) return {o: o, d: null}
    return {o: o, d: d}
  }

  /** Last-resort pick: the thread the ray passes closest to at that thread's own depth (or nearest in x, z). */
  private nearestThread(r: {o: vec3; d: vec3 | null}): number {
    let best = -1
    let bd = 1e18
    for (let i = 0; i < this.threadCount; i++) {
      let d2: number
      if (!r.d) {
        const dx = this.xs[i] - r.o.x
        const dz = this.zs[i] - r.o.z
        d2 = dx * dx + dz * dz
      } else {
        const t = (this.zs[i] - r.o.z) / r.d.z
        if (t < 0) continue
        const dx = this.xs[i] - (r.o.x + r.d.x * t)
        d2 = dx * dx
      }
      if (d2 < bd) {
        bd = d2
        best = i
      }
    }
    return best
  }

  /** Where the interactor points, in curtain space: the IK hit on the slab, else its ray at the slab's depth. */
  private hitLocal(it: Interactor): vec3 | null {
    const hi = it.targetHitInfo
    if (hi && hi.interactable === this.grab) return this.inv.multiplyPoint(hi.hit.position)
    const sp = it.startPoint
    const dir = it.direction
    if (!sp || !dir) return null
    const o = this.inv.multiplyPoint(sp)
    const d = this.inv.multiplyDirection(dir)
    if (Math.abs(d.z) < 1e-4) return null
    const t = (this.zMid - o.z) / d.z
    return t > 0 ? o.add(d.uniformScale(t)) : null
  }

  /** The thread the eye sees behind point P (curtain space): what the user is looking at under the cursor. */
  private threadUnder(P: vec3, E: vec3): number {
    const dz = P.z - E.z
    if (Math.abs(dz) < 1) return -1
    let best = -1
    let bd = 1e9
    for (let i = 0; i < this.threadCount; i++) {
      const t = (this.zs[i] - E.z) / dz
      if (t <= 0.05) continue
      const d = Math.abs(this.xs[i] - (E.x + (P.x - E.x) * t)) / t // offset as seen at the hit depth
      if (d < bd) {
        bd = d
        best = i
      }
    }
    return best
  }

  /** Thread within directRadius of a hand's pinch point (and below its top), or -1. */
  private threadAtHand(h: TrackedHand): number {
    if (!h || !h.isTracked()) return -1
    const p = this.inv.multiplyPoint(h.thumbTip.position.add(h.indexTip.position).uniformScale(0.5))
    if (p.y < -this.H - 2 || p.y > 8 || p.z < this.zMid - 45 || p.z > this.zMid + 45) return -1
    let best = -1
    let bd = this.directRadius * this.directRadius
    for (let i = 0; i < this.threadCount; i++) {
      const dx = this.xs[i] - p.x
      const dz = this.zs[i] - p.z
      const d2 = dx * dx + dz * dz
      if (d2 < bd && p.y < -this.pull[i] + 4) {
        bd = d2
        best = i
      }
    }
    return best
  }

  private handOf(it: Interactor): TrackedHand | null {
    if (it.inputType === InteractorInputType.LeftHand) return this.hands[0] ?? null
    if (it.inputType === InteractorInputType.RightHand) return this.hands[1] ?? null
    return null // editor mouse: the pull follows its ray
  }

  /** Keep one hovering interactor until it leaves (no flicker between two hands). */
  private noteHover(e: InteractorEvent) {
    const t = getTime()
    if (this.hoverIt === null || this.hoverIt === e.interactor || t - this.hoverT > 0.1) {
      this.hoverIt = e.interactor
      this.hoverT = t
    }
  }

  /** True if this interactor or hand already holds (or is deciding) a grab. */
  private ownsGrab(it: Interactor, hand: TrackedHand | null): boolean {
    const same = (g: {it: Interactor | null; hand: TrackedHand | null}) => g.it === it || (hand !== null && g.hand === hand)
    return this.grabs.some(same) || this.mapGrabs.some(same) || this.pending.some(same)
  }

  /**
   * A direct pinch takes over a ray grab (or a pending pinch) the same hand started this very frame; any older
   * grab of the hand carries on (e.g. after a tracking blip). True if the hand is still busy.
   */
  private handBusy(h: TrackedHand): boolean {
    const now = getTime()
    let n = this.grabs.findIndex((g) => g.hand === h)
    if (n >= 0) {
      if (this.grabs[n].t0 !== now) return true
      this.release(n, false)
    }
    n = this.mapGrabs.findIndex((g) => g.hand === h)
    if (n >= 0) {
      if (this.mapGrabs[n].t0 !== now) return true
      this.releaseMap(n)
    }
    n = this.pending.findIndex((p) => p.hand === h)
    if (n >= 0) {
      if (this.pending[n].t0 !== now) return true
      this.pending.splice(n, 1)
    }
    return false
  }

  private beginGrab(it: Interactor) {
    const hand = this.handOf(it)
    if (this.ownsGrab(it, hand)) return
    // the band that was lit just before the pinch (the pinch itself jerks the ray by a few threads)
    let i = this.hoverIt === it && getTime() - this.hoverT < 0.25 ? this.hoverIdx : -1
    if (i < 0) {
      const P = this.hitLocal(it)
      if (P) i = this.threadUnder(P, this.head)
    }
    if (i < 0) {
      const r = this.interactorRay(it)
      if (r) i = this.nearestThread(r)
    }
    if (i < 0) return
    // the ray may be aimed at a map thread behind (or in front of) the curtain: the hand's first move decides
    const k = this.mapGrab ? this.rayMapNode(it) : -1
    if (this.isEditor) print("[Fabric] ray pinch on the curtain: thread " + i + ", map node " + k + (k >= 0 ? " at " + this.pickDist.toFixed(0) + " cm (waiting for the hand's move)" : ""))
    if (k >= 0) {
      const sp = it.startPoint
      const dir = it.direction
      let rayD = 0
      let rayY0 = 0
      if (!hand && sp && dir) {
        const hi = it.targetHitInfo
        rayD = hi ? hi.hit.position.distance(sp) : this.distance
        rayY0 = sp.add(dir.uniformScale(rayD)).y
      }
      const palm0 = hand ? hand.getPalmCenter() : null
      this.pending.push({it: it, hand: hand, i: i, k: k, dist: this.pickDist, palm0: palm0, rayD: rayD, rayY0: rayY0, t0: getTime()})
      return
    }
    this.startGrab(i, it, hand, false)
  }

  /** Ray pinches that could mean either: hand up 1.5 cm -> lift the map thread; down, 0.5 s still or a tap -> curtain. */
  private updatePending() {
    const now = getTime()
    for (let n = this.pending.length - 1; n >= 0; n--) {
      const p = this.pending[n]
      const held = p.hand ? p.hand.isTracked() && p.hand.isPinching() : p.it.isTriggering
      let dy = 0
      if (p.hand) {
        const palm = p.hand.getPalmCenter()
        if (palm && !p.palm0) p.palm0 = palm
        if (palm && p.palm0) dy = palm.y - p.palm0.y
      } else if (p.it.startPoint && p.it.direction) {
        dy = p.it.startPoint.add(p.it.direction.uniformScale(p.rayD)).y - p.rayY0
      }
      if (held && dy <= 1.5 && dy >= -1.5 && now - p.t0 < 0.5) continue
      this.pending.splice(n, 1)
      if (dy > 1.5) this.startMapGrab(p.k, this.sx[p.k], this.sz[p.k], p.it, p.hand, false, p.dist)
      else {
        this.startGrab(p.i, p.it, p.hand, false)
        if (!held) this.release(this.grabs.length - 1, true) // a quick tap: just pluck the curtain
      }
    }
  }

  private tryDirectGrab(h: TrackedHand) {
    const i = this.threadAtHand(h)
    if (i < 0) {
      this.tryDirectMapGrab(h)
      return
    }
    if (!this.handBusy(h)) this.startGrab(i, null, h, true)
  }

  // ---------- map threads: pinch and lift ----------

  private initLift() {
    const n = this.sx.length
    for (let k = 0; k < n; k++) {
      this.nodeLift.push(0)
      this.nodeLiftV.push(0)
      this.nodeLiftT.push(-1)
      this.liftIn.push(false)
      this.nodeTop.push(0)
    }
    for (const t of this.streamThreads) this.nodeTop[t.node] = Math.max(this.nodeTop[t.node], t.h)
    for (const t of this.gwThreads) this.nodeTop[t.node] = Math.max(this.nodeTop[t.node], t.h)
    for (let k = 0; k < n; k++) if (this.nodeTop[k] > 0) this.mapCand.push(k)
    if (this.isEditor && this.streamThreads.length > 0) {
      // a tall stream thread in front of the curtain, for testing the map pinch
      let best = this.streamThreads[0]
      for (const t of this.streamThreads) if (t.z > this.zMid + 15 && t.h > best.h) best = t
      const w = this.tr.getWorldTransform().multiplyPoint(new vec3(best.x, -this.H + best.h * 0.5, best.z))
      print("[Fabric] map test thread node " + best.node + " h=" + best.h.toFixed(0) + " world " + w.x.toFixed(1) + "," + w.y.toFixed(1) + "," + w.z.toFixed(1))
      // and a tall one behind the curtain, near its middle (local coordinates: x, top y, z)
      let back = this.streamThreads[0]
      for (const t of this.streamThreads) if (t.z < this.zMid - 20 && Math.abs(t.x) < 40 && t.h > back.h) back = t
      const ci = Math.floor(this.threadCount / 2)
      print("[Fabric] curtain test thread " + ci + " local " + this.xs[ci].toFixed(1) + ",0," + this.zs[ci].toFixed(1))
      print("[Fabric] map test thread behind node " + back.node + " local " + back.x.toFixed(1) + "," + (-this.H + back.h).toFixed(1) + "," + back.z.toFixed(1))
    }
  }

  /** A thin floor slab under the whole map, so the hand ray can pinch a stream from a distance. */
  private createMapZone() {
    if (!this.mapGrab || this.sx.length === 0) return
    let x0 = 1e9
    let x1 = -1e9
    let z0 = 1e9
    let z1 = -1e9
    for (let k = 0; k < this.sx.length; k++) {
      x0 = Math.min(x0, this.sx[k])
      x1 = Math.max(x1, this.sx[k])
      z0 = Math.min(z0, this.sz[k])
      z1 = Math.max(z1, this.sz[k])
    }
    const zone = global.scene.createSceneObject("MapZone")
    zone.setParent(this.getSceneObject())
    zone.getTransform().setLocalPosition(new vec3((x0 + x1) / 2, -this.H + 1, (z0 + z1) / 2))
    const col = zone.createComponent("Physics.ColliderComponent") as ColliderComponent
    const box = Shape.createBoxShape()
    box.size = new vec3(x1 - x0 + 20, 2, z1 - z0 + 20)
    col.shape = box
    col.fitVisual = false
    this.mapZone = zone.createComponent(Interactable.getTypeName()) as Interactable
    this.mapZone.targetingMode = 2 // ray; close pinches go through tryDirectMapGrab
    this.mapZone.useFilteredPinch = true
  }

  /** Nearest node (stream or groundwater) to (x, z) within r cm, preferring nodes that carry a thread. */
  private nodeNear(x: number, z: number, r: number): number {
    let best = -1
    let bd = r * r
    for (let k = 0; k < this.sx.length; k++) {
      const dx = this.sx[k] - x
      const dz = this.sz[k] - z
      const d2 = (dx * dx + dz * dz) * (this.nodeTop[k] > 0 ? 1 : 2.25)
      if (d2 < bd) {
        bd = d2
        best = k
      }
    }
    return best
  }

  /** A close pinch at a map thread (the hand at the thread, at most 10 cm above its top); else maybe its ray. */
  private tryDirectMapGrab(h: TrackedHand) {
    if (!this.mapGrab || !h || !h.isTracked()) return
    const p = this.inv.multiplyPoint(h.thumbTip.position.add(h.indexTip.position).uniformScale(0.5))
    const k = p.y < -this.H - 5 ? -1 : this.nodeNear(p.x, p.z, this.mapGrabRadius)
    if (k < 0 || p.y > -this.H + this.nodeTop[k] + Math.max(0, this.nodeLift[k]) + 10) {
      this.tryRayMapGrab(h)
      return
    }
    if (!this.handBusy(h)) this.startMapGrab(k, this.sx[k], this.sz[k], null, h, true, 0)
  }

  /**
   * Pinch-down while the hand ray points at a map thread but IK has no target for it (the floor behind the
   * thread is outside the display's view, or past the map): pick the thread from the ray ourselves.
   */
  private tryRayMapGrab(h: TrackedHand) {
    if (!h.isInTargetingPose()) return
    const type = h === this.hands[0] ? InteractorInputType.LeftHand : InteractorInputType.RightHand
    const its = InteractionManager.getInstance().getInteractorsByType(type)
    let it: Interactor | null = null
    for (const c of its) if (c.startPoint && c.direction) it = c
    if (!it || it.currentInteractable) return // IK's own trigger handles it (curtain slab or map floor)
    const k = this.rayMapNode(it)
    if (k >= 0 && !this.handBusy(h)) this.startMapGrab(k, this.sx[k], this.sz[k], it, h, false, this.pickDist)
  }

  /**
   * The map thread a ray (curtain space, d normalised) points at: the smallest angular miss to a node's
   * vertical thread segment (floor to its current top), below tol (radians); -1 if none. Sets pickS.
   * One pass over ~1,400 candidates, only at a pinch.
   */
  private pickMapNode(o: vec3, d: vec3, tol: number): number {
    const hh = d.x * d.x + d.z * d.z
    if (hh < 1e-6) return -1
    const y0 = -this.H
    let best = -1
    let be = tol
    this.pickErr = 1e9
    this.pickAny = -1
    for (let c = 0; c < this.mapCand.length; c++) {
      const k = this.mapCand[c]
      const wx = o.x - this.sx[k]
      const wz = o.z - this.sz[k]
      // closest approach in plan, then clamped to the thread's height
      let s = -(wx * d.x + wz * d.z) / hh
      const y1 = y0 + this.nodeTop[k] + Math.max(0, this.nodeLift[k])
      let y = o.y + d.y * s
      let ey = y
      if (y > y1 || y < y0) {
        ey = y > y1 ? y1 : y0
        s = -(wx * d.x + (o.y - ey) * d.y + wz * d.z) // ray point nearest that end of the thread
        y = o.y + d.y * s
      }
      if (s <= 5) continue
      const px = wx + d.x * s
      const py = y - ey
      const pz = wz + d.z * s
      const e = Math.sqrt(px * px + py * py + pz * pz) / s
      if (e < this.pickErr) {
        this.pickErr = e
        this.pickAny = k
      }
      if (e < be) {
        be = e
        best = k
        this.pickS = s
      }
    }
    return best
  }

  /** The map thread an interactor's ray points at (within ~2 deg), or -1; sets pickDist (world cm). */
  private rayMapNode(it: Interactor): number {
    const sp = it.startPoint
    const dir = it.direction
    if (!sp || !dir || this.mapCand.length === 0) return -1
    const o = this.inv.multiplyPoint(sp)
    const d = this.inv.multiplyDirection(dir).normalize()
    const k = this.pickMapNode(o, d, 0.035)
    if (this.isEditor)
      print("[Fabric] map ray from " + o.x.toFixed(0) + "," + o.y.toFixed(0) + "," + o.z.toFixed(0) + " dir " + d.x.toFixed(2) + "," + d.y.toFixed(2) + "," + d.z.toFixed(2) + " -> node " + k + " (closest " + this.pickAny + " at " + this.pickErr.toFixed(3) + " rad)")
    if (k >= 0) this.pickDist = this.tr.getWorldTransform().multiplyPoint(o.add(d.uniformScale(this.pickS))).distance(sp)
    return k
  }

  /** IK ray on the map floor: the thread the ray points at, else the node nearest the floor hit. */
  private beginMapGrab(it: Interactor) {
    if (!this.mapGrab) return
    const hand = this.handOf(it)
    if (this.ownsGrab(it, hand)) return
    let k = this.rayMapNode(it)
    let dist = this.pickDist
    if (k < 0) {
      const hi = it.targetHitInfo
      if (!hi || hi.interactable !== this.mapZone) return
      const P = this.inv.multiplyPoint(hi.hit.position)
      k = this.nodeNear(P.x, P.z, Math.max(20, this.mapGrabRadius))
      dist = 0
    }
    if (k >= 0) this.startMapGrab(k, this.sx[k], this.sz[k], it, hand, false, dist)
  }

  /** Lift centred on (x, z) (the pinched node), rayDist = world distance to the thread for the mouse (0 = hit). */
  private startMapGrab(k: number, x: number, z: number, it: Interactor | null, hand: TrackedHand | null, direct: boolean, rayDist: number) {
    const R = Math.max(2, this.liftRadius)
    const near: number[] = []
    const nw: number[] = []
    const off: number[] = []
    const base = Math.max(0, this.nodeLift[k])
    for (let j = 0; j < this.sx.length; j++) {
      const dx = this.sx[j] - x
      const dz = this.sz[j] - z
      const d2 = dx * dx + dz * dz
      if (d2 >= R * R) continue
      const f = 1 - Math.sqrt(d2) / R
      const w = f * f * (3 - 2 * f)
      near.push(j)
      nw.push(w)
      off.push(Math.max(0, this.nodeLift[j] - base * w))
      if (!this.liftIn[j]) {
        this.liftIn[j] = true
        this.liftActive.push(j)
      }
    }
    const palm0 = hand ? hand.getPalmCenter() : null
    let gain = Math.max(0.2, this.liftGain)
    if (palm0 && !direct) {
      const eye = this.camera.getTransform().getWorldPosition()
      const pW = this.tr.getWorldTransform().multiplyPoint(new vec3(x, -this.H, z))
      gain = Math.max(1, Math.min(this.maxPullGain, pW.distance(eye) / Math.max(25, palm0.distance(eye))))
    }
    let rayD = 0
    let rayY0 = 0
    if (!hand && it && it.startPoint && it.direction) {
      const hi = it.targetHitInfo
      rayD = rayDist > 0 ? rayDist : hi ? hi.hit.position.distance(it.startPoint) : this.distance
      rayY0 = it.startPoint.add(it.direction.uniformScale(rayD)).y
    }
    this.mapGrabs.push({
      it: it,
      hand: hand,
      node: k,
      x: x,
      z: z,
      near: near,
      nw: nw,
      palm0: palm0,
      gain: gain,
      base: base,
      rayD: rayD,
      rayY0: rayY0,
      lift: base,
      t0: getTime(),
      lost: 0,
      untracked: 0,
      paused: false,
      soft: false,
      off: off,
    })
    this.liftBusy = true
    // the stream meets the Senne at curtain thread sMain[k]: light runs from there, along the river and out
    this.launchEnergy()
    this.spreadBusy = true
    this.seepBusy = true
    print("[Fabric] map grab node " + k + (k < this.nStreamNodes ? " stream" : " groundwater") + " (" + near.length + " nodes)" + (direct ? " direct" : hand ? " ray" : " mouse") + " gain=" + gain.toFixed(1))
  }

  private releaseMap(n: number) {
    const g = this.mapGrabs[n]
    this.mapGrabs.splice(n, 1)
    print("[Fabric] map release node " + g.node + " lift=" + g.lift.toFixed(1))
  }

  /** IK end / cancel: ends mouse grabs only; hands are polled (IK cancels on tracking blips and when the ray leaves). */
  private endMapGrabOf(it: Interactor) {
    for (let n = this.mapGrabs.length - 1; n >= 0; n--) {
      const g = this.mapGrabs[n]
      if (g.it === it && !g.hand) this.releaseMap(n)
    }
  }

  /**
   * Poll a grab: false once it should end. A hand ends 0.08 s after it opens; a tracking blip pauses the grab
   * (up to 0.4 s) and it carries on from where the hand comes back (IK keeps its pinch state idle after a loss
   * until a new pinch, so meanwhile the finger gap decides). The mouse ends when it stops triggering.
   */
  private stillHeld(g: Grab | MapGrab, dt: number): boolean {
    const h = g.hand
    if (!h) return g.it !== null && g.it.isTriggering
    if (!h.isTracked()) {
      g.untracked += dt
      g.paused = true
      return g.untracked <= 0.4
    }
    if (g.paused) {
      g.paused = false
      g.untracked = 0
      g.soft = true
      g.palm0 = null // re-based on the next palm reading: no jump
    }
    let held = h.isPinching()
    if (held) g.soft = false
    else if (g.soft) {
      const ps = h.getPinchStrength()
      held = ps !== null && ps > 0.6
    }
    g.lost = held ? 0 : g.lost + dt
    return g.lost <= 0.08
  }

  /** Held map grabs: lift from the palm's rise (or the mouse ray), life into the lifted nodes. Returns max lift 0..1. */
  private updateMapGrabs(dt: number): number {
    let norm = 0
    for (let n = this.mapGrabs.length - 1; n >= 0; n--) {
      if (!this.stillHeld(this.mapGrabs[n], dt)) this.releaseMap(n)
    }
    const top = Math.max(1, this.maxLift)
    const now = getTime()
    for (const g of this.mapGrabs) {
      let target = g.lift
      if (g.hand) {
        const palm = g.hand.getPalmCenter()
        if (palm && !g.palm0) {
          g.palm0 = palm
          g.base = g.lift
        }
        if (palm && g.palm0) {
          const dy = palm.y - g.palm0.y
          target = g.base + (dy > 0.8 ? dy - 0.8 : dy < -0.8 ? dy + 0.8 : 0) * g.gain
        }
      } else if (g.it && g.it.startPoint && g.it.direction) {
        target = g.base + (g.it.startPoint.add(g.it.direction.uniformScale(g.rayD)).y - g.rayY0)
      }
      target = Math.max(0, Math.min(top, target))
      g.lift += (target - g.lift) * Math.min(1, dt * 18)
      const ln = g.lift / top
      norm = Math.max(norm, ln)
      const dec = Math.exp(-(now - g.t0) / 0.4)
      for (let q = 0; q < g.near.length; q++) {
        const j = g.near[q]
        const w = g.nw[q]
        this.nodeLiftT[j] = Math.max(this.nodeLiftT[j], g.lift * w + g.off[q] * dec)
        this.sLife[j] = Math.min(1, this.sLife[j] + dt * (0.3 + 2.2 * ln) * w)
      }
      // the stream feeds the Senne where it meets it
      const c = this.sMain[g.node]
      this.life[c] = Math.min(1, this.life[c] + dt * 0.8 * ln)
      this.spreadBusy = true
      this.seepBusy = true
    }
    if (this.isEditor && this.mapGrabs.length > 0) {
      this.mapDbg += dt
      if (this.mapDbg > 1) {
        this.mapDbg = 0
        const g = this.mapGrabs[this.mapGrabs.length - 1]
        print("[Fabric] map lift=" + g.lift.toFixed(1) + " node " + g.node + " life=" + this.sLife[g.node].toFixed(2) + " active=" + this.liftActive.length)
      }
    }
    return norm
  }

  /** Lifted nodes follow their held target, and spring back down (Inspector spring) once let go. */
  private updateLift(dt: number, k: number, c: number) {
    if (!this.liftBusy) return
    const act = this.liftActive
    for (let q = act.length - 1; q >= 0; q--) {
      const j = act[q]
      const t = this.nodeLiftT[j]
      this.nodeLiftT[j] = -1
      let y = this.nodeLift[j]
      let v = this.nodeLiftV[j]
      if (t >= 0) {
        const ny = y + (t - y) * Math.min(1, dt * 14)
        v = 0
        y = ny
      } else {
        v += (-k * y - c * v) * dt
        y = Math.max(-5, y + v * dt)
        if (Math.abs(y) < 0.05 && Math.abs(v) < 0.05) {
          y = 0
          v = 0
        }
      }
      if (Math.abs(y - this.nodeLift[j]) > 0.01) this.liftMoved = true
      this.nodeLift[j] = y
      this.nodeLiftV[j] = v
      if (y === 0 && v === 0 && t < 0) {
        this.liftIn[j] = false
        this.liftSettled.push(j)
        this.liftMoved = true
        act[q] = act[act.length - 1]
        act.pop()
      }
    }
    this.liftBusy = act.length > 0 || this.mapGrabs.length > 0
  }

  private startGrab(i: number, it: Interactor | null, hand: TrackedHand | null, direct: boolean) {
    const K = Math.max(0, Math.round(this.grabBand))
    const w: number[] = []
    for (let k = -K; k <= K; k++) w.push(0.5 + 0.5 * Math.cos((Math.PI * k) / (K + 1)))
    // the pulled top moves by the same visual angle as the hand: gain = eye-to-thread / eye-to-hand
    const palm0 = hand ? hand.getPalmCenter() : null
    let gain = 1
    if (palm0 && !direct) {
      const eye = this.camera.getTransform().getWorldPosition()
      const pW = this.tr.getWorldTransform().multiplyPoint(new vec3(this.xs[i], -this.topAboveEye, this.zs[i]))
      gain = Math.max(1, Math.min(this.maxPullGain, pW.distance(eye) / Math.max(25, palm0.distance(eye))))
    }
    let rayD = 0
    let rayY0 = 0
    if (!hand && it && it.startPoint && it.direction) {
      const hi = it.targetHitInfo
      rayD = hi ? hi.hit.position.distance(it.startPoint) : this.distance
      rayY0 = it.startPoint.add(it.direction.uniformScale(rayD)).y
    }
    const g: Grab = {
      it: it,
      hand: hand,
      centre: i,
      w: w,
      palm0: palm0,
      gain: gain,
      base: this.pull[i],
      rayD: rayD,
      rayY0: rayY0,
      pull: this.pull[i],
      t0: getTime(),
      lost: 0,
      untracked: 0,
      paused: false,
      soft: false,
    }
    this.grabs.push(g)
    // a small pluck across the band, so the catch shows at once
    for (let k = -K; k <= K; k++) {
      const j = i + k
      if (j < 0 || j >= this.threadCount) continue
      const wk = w[k + K]
      this.hold[j] = Math.max(this.hold[j], wk)
      this.vel[j] = 0
      this.wobV[j] += (j % 2 === 0 ? 6 : -6) * wk
    }
    this.spreadBusy = true
    this.seepBusy = true
    this.launchEnergy()
    print("[Fabric] grab " + i + (direct ? " direct" : hand ? " ray" : " mouse") + " gain=" + gain.toFixed(1))
  }

  /**
   * Curtain threads near the head lean away from it (horizontal push, strongest at head height), on the same
   * spring as the spring-back, so they part as you walk in and close softly behind you. Idle = one cheap pass.
   */
  private updateBend(dt: number, k: number, c: number) {
    const R = this.headBendRadius
    const A = this.headBendAmount
    const hx = this.head.x
    const hz = this.head.z
    const R2 = R * R
    // the head must be within the threads' height (+ the bend span) to touch them
    const top = this.headBendSpan // thread tops sit at y = 0
    const reach = R > 0 && A !== 0 && this.head.y < top && this.head.y > -this.H
    if (!reach && !this.bendBusy) return
    this.bendY = this.head.y
    let busy = false
    for (let i = 0; i < this.threadCount; i++) {
      let tx = 0
      let tz = 0
      if (reach) {
        const dx = this.xs[i] - hx
        const dz = this.zs[i] - hz
        const d2 = dx * dx + dz * dz
        if (d2 < R2) {
          const d = Math.sqrt(d2)
          const f = 1 - d / R
          const m = A * f * f * (3 - 2 * f)
          if (m < 0.15) {
            // too small to see: the outer threads rest straight (no endless rewrites)
          } else if (d > 0.5) {
            tx = (dx / d) * m
            tz = (dz / d) * m
          } else tx = (i % 2 === 0 ? 1 : -1) * m
        }
      }
      let x = this.bx[i]
      let z = this.bz[i]
      let vx = this.bvx[i]
      let vz = this.bvz[i]
      if (tx === 0 && tz === 0 && x === 0 && z === 0 && vx === 0 && vz === 0) continue
      vx += (k * (tx - x) - c * vx) * dt
      vz += (k * (tz - z) - c * vz) * dt
      x += vx * dt
      z += vz * dt
      if (tx === 0 && tz === 0 && Math.abs(x) < 0.02 && Math.abs(z) < 0.02 && Math.abs(vx) < 0.05 && Math.abs(vz) < 0.05) {
        x = z = vx = vz = 0
      } else busy = true
      this.bx[i] = x
      this.bz[i] = z
      this.bvx[i] = vx
      this.bvz[i] = vz
    }
    this.bendBusy = busy
    if (this.isEditor && busy) {
      this.bendDbg += dt
      if (this.bendDbg > 1) {
        this.bendDbg = 0
        let n = 0
        let mx = 0
        for (let i = 0; i < this.threadCount; i++) {
          const m = Math.sqrt(this.bx[i] * this.bx[i] + this.bz[i] * this.bz[i])
          if (m > 0.05) n++
          mx = Math.max(mx, m)
        }
        print("[Fabric] head bend: " + n + " threads, max " + mx.toFixed(1) + " cm, head y " + this.head.y.toFixed(0))
      }
    }
  }

  private release(n: number, kick: boolean) {
    const g = this.grabs[n]
    this.grabs.splice(n, 1)
    const K = (g.w.length - 1) / 2
    for (let k = -K; k <= K; k++) {
      const j = g.centre + k
      if (j < 0 || j >= this.threadCount) continue
      this.hold[j] = 0
      this.vel[j] = 0
      if (kick) this.wobV[j] += (j % 2 === 0 ? 1 : -1) * this.releaseWobble * g.w[k + K]
    }
    // threads another grab still holds
    for (const o of this.grabs) {
      const Ko = (o.w.length - 1) / 2
      for (let k = -Ko; k <= Ko; k++) {
        const j = o.centre + k
        if (j >= 0 && j < this.threadCount) this.hold[j] = Math.max(this.hold[j], o.w[k + Ko])
      }
    }
    print("[Fabric] release " + g.centre + " pull=" + g.pull.toFixed(1))
  }

  /** IK end / cancel: ends mouse grabs only; hands are polled in onUpdate (IK cancels on tracking blips too). */
  private endGrabOf(it: Interactor) {
    for (let n = this.grabs.length - 1; n >= 0; n--) {
      const g = this.grabs[n]
      if (g.it === it && !g.hand) this.release(n, true)
    }
  }

  // ---------- simulation ----------

  private onUpdate() {
    if (this.placedFrames < 20) {
      // keep placing for the first ~0.3 s, once tracking has given the camera its pose
      this.place()
      this.placedFrames++
    }
    const dt = Math.min(getDeltaTime(), 1 / 20)
    this.now = getTime()
    this.bulkUsed = false
    const N = this.threadCount
    this.head = this.inv.multiplyPoint(this.camera.getTransform().getWorldPosition())
    let m = 0
    for (let i = 0; i < N; i++) m += this.life[i]
    this.aliveNow = m / Math.max(1, N)

    // threads rise out of the river at start, upstream first
    this.age += dt
    if (!this.riseDone) {
      let done = true
      for (let i = 0; i < N; i++) {
        if (this.rise[i] < 1) {
          const start = 0.5 + (i / N) * this.riseTime * 0.6
          this.rise[i] = Math.max(0, Math.min(1, (this.age - start) / (this.riseTime * 0.4)))
          done = false
        }
      }
      this.riseDone = done
    }

    // ray pinches that could mean the curtain or a map thread: the hand's first move decides
    this.updatePending()
    // grabs end when the hand opens (a tracking blip only pauses them); the mouse when it stops triggering
    for (let n = this.grabs.length - 1; n >= 0; n--) {
      if (!this.stillHeld(this.grabs[n], dt)) this.release(n, true)
    }
    const mp = Math.max(1, this.maxPull)
    // a held thread takes the strongest pull of the grabs covering it (two hands on one spot never fight)
    for (const g of this.grabs) {
      const K = (g.w.length - 1) / 2
      for (let k = -K; k <= K; k++) {
        const j = g.centre + k
        if (j >= 0 && j < N) this.pull[j] = 0
      }
    }
    let pullNorm = 0
    for (const g of this.grabs) {
      // pull from the palm's vertical movement (steady while the fingers pinch), times the distance gain;
      // the mouse keeps the grabbed point on its ray at the grab distance (IK's far-field drag convention)
      let target = g.pull
      if (g.hand) {
        const palm = g.hand.getPalmCenter()
        if (palm && !g.palm0) {
          // first reading, or back after a tracking blip: carry on from here
          g.palm0 = palm
          g.base = g.pull
        }
        if (palm && g.palm0) {
          const dy = g.palm0.y - palm.y
          target = g.base + (dy > 0.8 ? dy - 0.8 : dy < -0.8 ? dy + 0.8 : 0) * g.gain
        }
      } else if (g.it && g.it.startPoint && g.it.direction) {
        target = g.base + (g.rayY0 - g.it.startPoint.add(g.it.direction.uniformScale(g.rayD)).y)
      }
      target = Math.max(0, Math.min(mp, target))
      g.pull += (target - g.pull) * Math.min(1, dt * 18)
      const pn = g.pull / mp
      pullNorm = Math.max(pullNorm, pn)
      const K = (g.w.length - 1) / 2
      for (let k = -K; k <= K; k++) {
        const j = g.centre + k
        if (j < 0 || j >= N) continue
        const wk = g.w[k + K]
        this.pull[j] = Math.max(this.pull[j], g.pull * wk)
        this.life[j] = Math.min(1, this.life[j] + dt * (0.5 + 2.5 * pn) * wk)
      }
      // a train of droplets runs down the pulled thread
      const i = g.centre
      if (pn > 0.15 && this.now >= this.nextDrop && this.dropT0[i] < 0) {
        this.dropT0[i] = this.now
        this.nextDrop = this.now + Math.max(0.3, this.dropTime) * 1.25
      }
      this.spreadBusy = true
      this.seepBusy = true
    }
    pullNorm = Math.max(pullNorm, this.updateMapGrabs(dt))
    // while pulled hard, a new pulse every energyInterval; the running one fades out first (0.25 s), no pop
    if (pullNorm > 0.3 && this.energyKill < 0 && this.now - this.energyT0 > Math.max(0.5, this.energyInterval)) {
      if (this.energyS > 0.05) this.energyKill = this.now
      else this.launchEnergy()
    }
    if (this.isEditor && this.grabs.length > 0) {
      this.dbgT += dt
      if (this.dbgT > 1) {
        this.dbgT = 0
        let sm = 0
        let sx = 0
        for (let k = 0; k < this.sLife.length; k++) {
          sm += this.sLife[k]
          sx = Math.max(sx, this.sLife[k])
        }
        sm /= Math.max(1, this.sLife.length)
        const g = this.grabs[this.grabs.length - 1]
        print("[Fabric] pull=" + g.pull.toFixed(1) + " energy r=" + this.energyR.toFixed(0) + " s=" + this.energyS.toFixed(2) + " sound=" + this.volume.toFixed(2) + "/" + this.pullVol.toFixed(2) + " flow=" + this.flow.toFixed(2) + " alive=" + this.aliveNow.toFixed(2) + " streams mean=" + sm.toFixed(2) + " max=" + sx.toFixed(2))
      }
    }
    this.flow = Math.min(1.5, this.flow * Math.exp(-dt / 3) + pullNorm * dt * 1.4)

    // life spreads along the river to neighbouring threads, only while there is flow from pulling
    if (this.flow > 0.01 && this.spreadBusy) {
      const next = this.lifeNext
      let any = false
      for (let i = 0; i < N; i++) {
        next[i] = this.life[i]
        const nb = Math.max(i > 0 ? this.life[i - 1] : 0, i < N - 1 ? this.life[i + 1] : 0)
        if (nb > 0.5 && this.life[i] < 1) {
          next[i] = Math.min(1, this.life[i] + dt * 5 * this.flow * nb)
          any = true
        }
      }
      this.lifeNext = this.life
      this.life = next
      this.spreadBusy = any
      if (any) this.seepBusy = true
    }

    // springs: released threads go back up and wobble (Inspector stiffness / damping)
    const kS = Math.max(1, this.springStiffness)
    const cS = Math.max(0, this.springDamping)
    const cW = Math.max(0, this.wobbleDamping)
    for (let i = 0; i < N; i++) {
      if (this.hold[i] === 0 && (this.pull[i] !== 0 || this.vel[i] !== 0)) {
        const a = -kS * this.pull[i] - cS * this.vel[i]
        this.vel[i] += a * dt
        this.pull[i] = Math.max(-4, this.pull[i] + this.vel[i] * dt)
        if (Math.abs(this.pull[i]) < 0.05 && Math.abs(this.vel[i]) < 0.05) {
          this.pull[i] = 0
          this.vel[i] = 0
        }
      }
      if (this.wob[i] !== 0 || this.wobV[i] !== 0) {
        this.wobV[i] += (-40 * this.wob[i] - cW * this.wobV[i]) * dt
        this.wob[i] += this.wobV[i] * dt
        if (Math.abs(this.wob[i]) < 0.02 && Math.abs(this.wobV[i]) < 0.1) {
          this.wob[i] = 0
          this.wobV[i] = 0
        }
      }
    }

    this.updateBend(dt, kS, cS)
    this.updateLift(dt, kS, cS)
    this.updateDrops()
    this.updateWaves()
    this.updateStartSpot()
    this.updateFlow(dt, pullNorm)
    this.updateHover(dt)

    // life seeps from the Senne into the underground streams and the groundwater, nearest first (15 Hz: the
    // floor syncs at 15 Hz and the groups at 3-8 Hz anyway)
    this.seepT += dt
    if (this.seepBusy && this.seepT >= 1 / 15) {
      const sdt = Math.min(0.2, this.seepT)
      this.seepT = 0
      const seep = 0.4 + 1.2 * Math.min(1, this.flow)
      let moved = false
      for (let k = 0; k < this.sx.length; k++) {
        const target = this.life[this.sMain[k]] * this.sGain[k]
        const gap = target - this.sLife[k]
        if (gap > 0.02) {
          this.sLife[k] += gap * Math.min(1, sdt * seep * this.sRate[k])
          moved = true
        } else if (gap > 0) {
          this.sLife[k] = target // snap the last bit so far nodes stop creeping
          moved = true
        }
      }
      this.seepBusy = moved
    }
    // thread groups: life at each group's interval (only the items whose life moved); the map lift on every
    // frame it moves (only the two top vertices of the lifted items). One bulk upload per frame among the
    // groups and the floor: another waits a frame (verts already holds it)
    for (const g of this.groups) {
      const vs = g.verts
      const S = this.STRIDE
      let n = 0
      let nl = 0
      g.t += dt
      if (g.t >= g.interval) {
        g.t = 0
        for (let t = 0; t < g.items.length; t++) {
          const L = this.sLife[g.items[t].node]
          if (Math.abs(L - g.built[t]) <= 0.03) continue
          g.built[t] = L
          let o = t * g.vpt * S + 5
          for (let v = 0; v < g.vpt; v++, o += S) vs[o] = L
          this.changed[n++] = t
        }
      }
      if (this.liftMoved && g.nodeItems) {
        const ni = g.nodeItems
        const lifts = g.lifts!
        const hs = g.hs!
        const nA = this.liftActive.length
        const nAll = nA + this.liftSettled.length
        for (let q = 0; q < nAll; q++) {
          const j = q < nA ? this.liftActive[q] : this.liftSettled[q - nA]
          const its = ni[j]
          if (!its) continue
          const lv = this.nodeLift[j]
          for (let c = 0; c < its.length; c++) {
            const t = its[c]
            if (Math.abs(lv - lifts[t]) <= 0.2 && (lv !== 0 || lifts[t] === 0)) continue
            lifts[t] = lv
            // billboard quads: vertices 2 and 3 are the top (v = 1)
            const y = Math.max(0.5, hs[t] + lv)
            const b = t * g.vpt
            vs[(b + 2) * S + 1] = y
            vs[(b + 3) * S + 1] = y
            this.changed2[nl++] = t
          }
        }
      }
      if (n === 0 && nl === 0 && !g.pend) continue
      if (g.pend || n * g.vpt > 300) {
        if (this.bulkUsed) {
          g.pend = true
          continue
        }
        this.bulkUsed = true
        g.pend = false
        g.builder.eraseVertices(0, g.builder.getVerticesCount())
        g.builder.appendVerticesInterleaved(vs)
      } else {
        const v7 = this.v7
        for (let c = 0; c < n; c++) {
          const v0 = this.changed[c] * g.vpt
          for (let v = 0; v < g.vpt; v++) {
            const o = (v0 + v) * S
            for (let k = 0; k < S; k++) v7[k] = vs[o + k]
            g.builder.setVertexInterleaved(v0 + v, v7)
          }
        }
        for (let c = 0; c < nl; c++) {
          const b = this.changed2[c] * g.vpt
          for (let v = 2; v < 4; v++) {
            const o = (b + v) * S
            for (let k = 0; k < S; k++) v7[k] = vs[o + k]
            g.builder.setVertexInterleaved(b + v, v7)
          }
        }
      }
      g.builder.updateMesh()
    }
    this.liftMoved = false
    this.liftSettled.length = 0

    // wells replay their measured record: 14 s from the first year to the last, then hold 4 s
    if (this.wellBuilder && this.age > this.riseTime + 1) {
      if (!this.wellObj.enabled) this.wellObj.enabled = true
      this.wellClock += dt
      this.wellTick += dt
      if (this.wellTick >= 0.1) {
        // 10 Hz is smooth enough for a level that moves a few cm per second; nothing to do while it holds
        this.wellTick = 0
        const ph = Math.min(1, (this.wellClock % 18) / 14)
        const e = ph * ph * (3 - 2 * ph)
        if (e !== this.wellPhase) {
          this.wellPhase = e
          this.wellBuilder.eraseVertices(0, this.wellBuilder.getVerticesCount())
          this.wellBuilder.appendVerticesInterleaved(this.wellData(e))
          this.wellBuilder.updateMesh()
        }
      }
    }

    this.syncCurtain()
    this.syncFloor(dt)

    this.updateSound(dt, pullNorm)
  }

  /**
   * Ambient river loop: a murmur while asleep, louder as you come close to the threads and as the river comes
   * alive. Pull loop: on the river at the pulled thread, rises with the pull, fades after the release.
   */
  private updateSound(dt: number, pullNorm: number) {
    const mute = this.isEditor && this.muteInEditor
    // head distance to the curtain line (x span of the threads, at their mean depth)
    const x0 = this.xs[0]
    const x1 = this.xs[this.threadCount - 1]
    const dx = Math.max(0, Math.abs(this.head.x - (x0 + x1) / 2) - Math.abs(x1 - x0) / 2)
    const dz = this.head.z - this.zMid
    const d = Math.sqrt(dx * dx + dz * dz)
    const near = Math.max(0, Math.min(1, 1 - (d - 30) / 150))
    const target = Math.min(1, this.waterBaseVolume + this.waterNearBoost * near * near + this.waterAliveVolume * this.aliveNow + 0.15 * Math.min(1, this.flow))
    this.volume += (target - this.volume) * Math.min(1, dt * 2)
    if (this.water) {
      const v = mute ? 0 : this.volume
      if (Math.abs(this.water.volume - v) > 0.004) this.water.volume = v
    }
    if (!this.pullAudio) return
    // the latest grab: a curtain thread (at its river point) or a lifted map thread (key -(node + 2))
    let g: Grab | undefined = this.grabs[this.grabs.length - 1]
    const m = this.mapGrabs[this.mapGrabs.length - 1]
    if (g && m && m.t0 > g.t0) g = undefined
    const key = g ? g.centre : m ? -(m.node + 2) : this.pullAt
    if (key !== this.pullAt) {
      this.pullAt = key
      if (g) this.pullAudioTr.setLocalPosition(new vec3(this.xs[g.centre], -this.H + 2, this.zRiver[g.centre]))
      else this.pullAudioTr.setLocalPosition(new vec3(this.sx[m.node], -this.H + 2, this.sz[m.node]))
    }
    const pt = this.pullWaterVolume * Math.min(1, (g || m ? 0.25 + Math.pow(pullNorm, 0.7) : 0) + 0.4 * this.energyS)
    this.pullVol += (pt - this.pullVol) * Math.min(1, dt * (pt > this.pullVol ? 6 : 1.5))
    if (this.pullVol < 0.003 && pt === 0) this.pullVol = 0
    const pv = mute ? 0 : this.pullVol
    if (Math.abs(this.pullAudio.volume - pv) > 0.004 || (pv === 0 && this.pullAudio.volume !== 0)) this.pullAudio.volume = pv
  }

  /** Floor map life, ~15 Hz: rewrite only the points whose life moved (2 vertices each). */
  private syncFloor(dt: number) {
    this.floorT += dt
    if (this.floorT < 1 / 15) return
    this.floorT = 0
    const vs = this.floorVerts
    const src = this.floorSrc
    const S = this.STRIDE
    let n = 0
    for (let p = 0; p < src.length; p++) {
      const sp = src[p]
      if (sp === -99) continue
      const L = sp >= 0 ? this.life[sp] : sp === -1 ? this.aliveNow : this.sLife[-sp - 2]
      const o = p * 2 * S + 5
      if (Math.abs(vs[o] - L) < 0.01) continue
      vs[o] = L
      vs[o + S] = L
      this.changed[n++] = p
    }
    if (n === 0 && !this.floorPend) return
    if (this.floorPend || n > 150) {
      if (this.bulkUsed) {
        // a thread group re-uploaded this frame: next frame (floorVerts holds it)
        this.floorPend = true
        this.floorT = 1
        return
      }
      this.bulkUsed = true
      this.floorPend = false
      this.floorBuilder.eraseVertices(0, this.floorBuilder.getVerticesCount())
      this.floorBuilder.appendVerticesInterleaved(vs)
    } else {
      const v7 = this.v7
      for (let c = 0; c < n; c++) {
        for (let side = 0; side < 2; side++) {
          const v = this.changed[c] * 2 + side
          const o = v * S
          for (let k = 0; k < S; k++) v7[k] = vs[o + k]
          this.floorBuilder.setVertexInterleaved(v, v7)
        }
      }
    }
    this.floorBuilder.updateMesh()
  }

  /**
   * Hover / grab glow on the curtain (a material value, no mesh rebuild): the band under the cursor lights up
   * before the pinch, brighter while held; a hand close to a thread lights it too.
   */
  private updateHover(dt: number) {
    let show = -1
    if (this.grabs.length > 0) show = this.grabs[this.grabs.length - 1].centre
    else {
      const t = getTime()
      if (this.hoverIt && t - this.hoverT < 0.12) {
        const P = this.hitLocal(this.hoverIt)
        const i = P ? this.threadUnder(P, this.head) : -1
        if (i >= 0 && (this.hoverIdx < 0 || Math.abs(i - this.hoverIdx) >= 2)) this.hoverIdx = i // hysteresis
        show = this.hoverIdx
      } else if (t - this.hoverT > 0.25) {
        this.hoverIdx = -1
        this.hoverIt = null
      }
      for (let h = 0; show < 0 && h < this.hands.length; h++) show = this.threadAtHand(this.hands[h])
    }
    if (show >= 0) {
      if (this.hoverAmt < 0.05 && this.grabAmt < 0.05) this.hoverX = this.xs[show]
      this.hoverX += (this.xs[show] - this.hoverX) * Math.min(1, dt * 20)
    }
    this.hoverAmt += ((show >= 0 ? 1 : 0) - this.hoverAmt) * Math.min(1, dt * 10)
    this.grabAmt += ((this.grabs.length > 0 ? 1 : 0) - this.grabAmt) * Math.min(1, dt * 14)
    if (this.hoverAmt < 0.003) this.hoverAmt = 0
    if (this.grabAmt < 0.003) this.grabAmt = 0
    const sig = this.hoverAmt + this.grabAmt
    if (sig === 0 && this.hoverSent === 0) return
    this.hoverSent = sig
    this.cpass.hover = new vec4(this.hoverX, (this.grabBand + 0.5) * this.spacing, this.hoverAmt, this.grabAmt)
  }

  /** Droplets run down their thread; one reaching the river starts a ring of light on the floor there. */
  private updateDrops() {
    const T = Math.max(0.3, this.dropTime)
    for (let i = 0; i < this.threadCount; i++) {
      if (this.dropT0[i] < 0) continue
      if (this.now - this.dropT0[i] >= T) {
        this.dropT0[i] = -1
        const k = this.waveSlot
        this.waveT[k] = this.now
        this.waveO[2 * k] = this.xs[i]
        this.waveO[2 * k + 1] = this.zs[i]
        this.waveSlot = 1 - k
        this.fpass.wave = new vec4(this.waveO[0], this.waveO[1], this.waveO[2], this.waveO[3])
      }
    }
  }

  /** Light rings: radius grows at waveSpeed, fades out over 5..9 s; nothing is sent once both are gone. */
  private updateWaves() {
    let rA = 0
    let rB = 0
    let fA = 0
    let fB = 0
    for (let k = 0; k < 2; k++) {
      const age = this.now - this.waveT[k]
      if (age < 0 || age > 9) continue
      const e = Math.max(0, Math.min(1, (age - 5) / 4))
      const f = 1 - e * e * (3 - 2 * e)
      if (k === 0) {
        rA = age * this.waveSpeed
        fA = f
      } else {
        rB = age * this.waveSpeed
        fB = f
      }
    }
    const on = fA + fB > 0
    if (on || this.waveOn) this.fpass.waveK = new vec4(rA, rB, fA, fB)
    this.waveOn = on
  }

  /** Head near the start spot: light the ring, and shimmer the curtain once per visit. */
  private updateStartSpot() {
    const h = this.head
    const d = Math.sqrt(h.x * h.x + (h.z - this.distance) * (h.z - this.distance))
    const R = Math.max(1, this.ringRadius)
    const inside = d < R ? 1 : 0
    if (inside === 1 && this.spotArmed && this.age > this.riseTime) {
      this.flashT0 = this.now
      this.spotArmed = false
    }
    if (d > R * 1.6) this.spotArmed = true
    if (inside !== this.ringInside && this.ringBuilder) {
      this.ringInside = inside
      this.setRing(inside)
    }
    // shimmer: quick rise, 1.4 s fall (a material value: no mesh rebuild)
    const age = this.now - this.flashT0
    const f = age >= 0 && age < 1.4 ? Math.min(1, age / 0.12) * (1 - age / 1.4) : 0
    const fq = Math.round(f * 30)
    if (fq !== this.flashQ) {
      this.flashQ = fq
      this.cpass.glow = new vec4(this.curtainBrightness, fq / 30, 0, 0)
    }
    // the map and the curtain light up around the head (the shaders take it in the floor/curtain object frame:
    // same x and z, the floor meshes only sit lower)
    this.cpass.near = new vec4(h.x, h.z, this.proximityRadius, this.curtainRest)
    this.fpass.near = new vec4(h.x, h.z, this.proximityRadius, this.mapRest)
  }

  /** While a thread is pulled, light runs along the river away from it (eases in and out). */
  private updateFlow(dt: number, pullNorm: number) {
    const target = this.grabs.length > 0 || this.mapGrabs.length > 0 ? Math.min(1, pullNorm * 1.6) : 0
    this.flowK += (target - this.flowK) * Math.min(1, dt * (target > this.flowK ? 4 : 1.2))
    if (this.flowK < 0.003 && target === 0) this.flowK = 0
    // energy pulse: front distance and strength (flow.z, flow.w); sent every frame only while it runs.
    // A re-launch first fades the running pulse out over 0.25 s, then starts the next from the latest grab.
    let kill = 1
    if (this.energyKill >= 0) {
      kill = 1 - (this.now - this.energyKill) / 0.25
      if (kill <= 0) {
        kill = 1
        if (this.grabs.length > 0 || this.mapGrabs.length > 0) this.launchEnergy()
        else {
          this.energyKill = -1
          this.energyT0 = -1000
        }
      }
    }
    const age = this.now - this.energyT0
    let eR = 0
    let eS = 0
    if (this.energyStrength > 0 && age >= 0 && age < 30) {
      eS = this.energyStrength * Math.exp(-age / Math.max(0.3, this.energyFade)) * Math.min(1, age / 0.15) * kill
      eR = age * Math.max(1, this.energySpeed)
      if (eS < 0.02 && age > 0.15) eS = 0
    }
    const eOn = eS > 0
    this.energyR = eR
    this.energyS = eS
    if (eOn || this.energyOn || Math.abs(this.flowK - this.flowSent) > 0.01 || (this.flowK === 0 && this.flowSent !== 0)) {
      this.flowSent = this.flowK
      this.fpass.flow = new vec4(this.flowAlong, this.flowK, eR, eS)
    }
    this.energyOn = eOn
  }

  /**
   * Start a light pulse from the latest grab: its curtain thread, or where the lifted stream meets the Senne.
   * The pulse and the river bands share this origin (flow.x), so it only moves when a pulse starts.
   */
  private launchEnergy() {
    const g = this.grabs[this.grabs.length - 1]
    const m = this.mapGrabs[this.mapGrabs.length - 1]
    if (g && (!m || g.t0 >= m.t0)) this.flowAlong = this.alongOf(g.centre)
    else if (m) this.flowAlong = this.alongOf(this.sMain[m.node])
    this.energyT0 = this.now
    this.energyKill = -1
  }

  /** Distance of curtain thread i along the Senne ribbon, cm (matches the ribbon's texture0.x). */
  private alongOf(i: number): number {
    return ((i + 0.5) / this.threadCount) * this.riverTotal
  }

  /** Foot of the thread being pulled, in the map frame (this object's local x, z), or null. Read by MapInfo. */
  get pulledFoot(): vec2 | null {
    const g = this.grabs[this.grabs.length - 1]
    if (g) return new vec2(this.xs[g.centre], this.zs[g.centre])
    const m = this.mapGrabs[this.mapGrabs.length - 1]
    return m ? new vec2(this.sx[m.node], this.sz[m.node]) : null
  }

  /** Mean life 0..1. */
  get alive(): number {
    let m = 0
    for (let i = 0; i < this.life.length; i++) m += this.life[i]
    return m / Math.max(1, this.life.length)
  }
}
