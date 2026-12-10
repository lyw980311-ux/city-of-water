import {Interactor} from "InteractionKit.lspkg/Core/Interactor/Interactor"
import TrackedHand from "InteractionKit.lspkg/Providers/HandInputData/TrackedHand"
import {FabricCurtain} from "../FabricCurtain"
import {CITY_STRUCTURES, StructureDef} from "./CityData"
import {CityGuide} from "./CityGuide"
import {buildStructure, KIND_RIBBON, makeRing, STRIDE} from "./CityMeshes"
import {CityStructure, STATE_NAMES, StructureLook} from "./CityStructure"

/** Water-source states (brief section 8). Available = FabricCurtain's own hover / proximity glow. */
export enum SourceState {
  Idle,
  Available,
  Selected, // pinched, the water has not come up yet
  Extracting, // the stream rises from the source to the hand
  Transferring, // the stream runs on from the hand into a structure
  Releasing, // let go: the stream drains back into its source
}
const SOURCE_NAMES = ["Idle", "Available", "Selected", "Extracting", "Transferring", "Releasing"]
const SOURCE_KINDS = ["Senne", "stream", "groundwater"]

/** One pinch that draws water: on a curtain thread (the Senne) or a map thread (underground stream / groundwater). */
class WaterSource {
  ref: any = null // FabricCurtain's grab record (identity only)
  state = SourceState.Idle
  kind = 0 // 0 Senne, 1 underground stream, 2 groundwater
  index = -1 // curtain thread / network node in FabricCurtain
  footX = 0 // where the water comes from, on the floor (map frame)
  footZ = 0
  hand: TrackedHand | null = null
  it: Interactor | null = null
  t0 = 0
  strength = 0 // pull (curtain) or lift (map) share, 0..1
  extracting = false // latched: pulled hard enough, or held long enough
  grow = 0 // 0..1, how far along its path the stream reaches
  target: CityStructure | null = null
  link = 0 // 0..1, smoothed connection to the target
  rayD = -1
  cx = 0 // carry point (the hand), map frame
  cy = 0
  cz = 0
  mx = 0 // end of the stream: the target's mouth, or a short spill under the hand
  my = 0
  mz = 0
  dirty = false // ribbon vertices need a rewrite
  seen = false
  rx = 0 // kept connection: the resting top of its arc (map frame)
  ry = 0
  rz = 0
}

/**
 * A City Made of Water — central controller. Pull water out of the existing FabricCurtain threads (the same
 * pinches: curtain pull or map lift), carry it as a luminous ribbon from its source on the map to the hand,
 * and pour it into invisible historical structures that fill and appear from the bottom up. Water kept in a
 * structure persists across gestures; any source can feed any structure. A full watermill starts turning, a
 * full bridge gets water flowing under it.
 *
 * Reads FabricCurtain's grab state (grabs / mapGrabs records, thread and node positions) without changing it:
 * all of that coupling is in readFabric(). Structures and ribbons live under the FabricCurtain object, in its
 * map frame (cm, 1:1500, floor at y = -(eyeHeight + topAboveEye)). Per frame: a handful of distance checks,
 * material values only when they move, and ribbon vertices only while a stream is visible.
 */
@component
export class CityWater extends BaseScriptComponent {
  @input @hint("FabricCurtain (map frame, threads, grabs, camera)") fabric: FabricCurtain
  @input @hint("CityWater material (Assets/Shaders/CityWater.graphShader); cloned per structure and for the streams") structureMaterial: Material
  @input @allowUndefined @hint("Loop played at the structure while water pours in (optional, spatial; muted in the editor)") pourSound: AudioTrackAsset

  @ui.separator
  @ui.label("Water interaction")
  @input @hint("Pull / lift share (0..1) at which water starts to come up") extractThreshold: number = 0.1
  @input @hint("A held pinch starts the water after this many seconds even without pulling") extractDelay: number = 0.5
  @input @hint("Hand within this horizontal distance of a structure (any height up to pourHeight) pours into it (the nearest structure wins), cm") pourRadius: number = 8
  @input @hint("Height above the floor up to which the hand still pours, cm") pourHeight: number = 160
  @input @hint("From a distance: the hand's ray (or the eye-to-hand line) passing this close to a structure pours into it, cm") aimRadius: number = 8
  @input @hint("...or within this angle, deg (forgiving at long range)") aimAngle: number = 6
  @input @hint("Once a stream reaches a building, keep it after release: it settles into an arc and goes on pouring") keepConnections: boolean = true
  @input @hint("Pour rate of a kept connection, share of flowRate (x the source's flow factor)") connectionFlow: number = 0.7
  @input @hint("Water units per second while pouring (a structure holds its capacity in units)") flowRate: number = 1
  @input @hint("Flow factor of a Senne (curtain) thread") senneFlow: number = 1
  @input @hint("Flow factor of an underground stream thread") streamFlow: number = 0.85
  @input @hint("Flow factor of a groundwater thread") groundwaterFlow: number = 0.7
  @input @hint("No pouring when the structure is further than this from the source, cm") maxTransferDistance: number = 500
  @input @hint("Width of each strand of the stream, cm") streamWidth: number = 0.8
  @input @hint("Strands in the stream (1..4)") streamStrands: number = 3
  @input @hint("Seconds for the stream to reach the hand") growTime: number = 0.5
  @input @hint("Seconds for the stream to drain back after release") releaseTime: number = 0.9

  @ui.separator
  @ui.label("Architecture")
  @input @hint("Landmarks (cathedral, town hall, Manneken Pis, Bourse) take water too; off = shown dimly from the start for orientation, only the places where the river worked take water") landmarksTakeWater: boolean = false
  @input @hint("Brightness of the landmarks, 0..1") landmarkBrightness: number = 0.45
  @input @hint("Floor map (and curtain width) this many times larger, horizontally only; heights stay. 1 = 1:1500") mapScale: number = 1.5
  @input @hint("Size of every structure on the map (each has its own size in CityData.ts; above ~1.3 neighbours in the centre overlap)") structureScale: number = 1.4
  @input @hint("Water needed to fill each structure (x its capacity in CityData.ts)") capacityScale: number = 1
  @input @hint("Pour spot (floor ring) radius at most this share of the distance to the nearest other structure") ringSpacing: number = 0.45
  @input @hint("Show the structures outside the floor map instead (left and right in rows, facing the viewer)") placeOutsideMap: boolean = false
  @input @hint("Outside: distance from the centre line, cm (the map's edges are at about -166 / +153)") outsideX: number = 215
  @input @hint("Outside: distance in front of the river line, cm (the viewer starts at 320)") outsideZ: number = 60
  @input @hint("Outside: distance between rows, cm") outsideSpacing: number = 80
  @input @hint("Outside: extra size factor") outsideScale: number = 2.5
  @input @hint("Outside: a small disc on the structure's real spot on the map, linked to it by a line of light") showOrigin: boolean = true
  @input @hint("Small mill house beside the wheel") millHouse: boolean = true
  @input @hint("Fill level at start, 0..0.99") initialFill: number = 0
  @input @hint("How fast the visible level follows the water, 1/s") revealSpeed: number = 2.5
  @input @hint("Seconds of the completion pulse and the wheel's spin-up") completionTime: number = 3
  @input @hint("Luminous water line at the level, share of the height") revealEdgeWidth: number = 0.05
  @input @hint("Waves on the water line, share of the height") waveAmplitude: number = 0.025
  @input @hint("Structure brightness") structureBrightness: number = 1.3
  @input @hint("Faint silhouette above the water level, 0..0.2 (0 = hidden until filled)") ghostHint: number = 0
  @input @hint("Floor ring glows brighter when the head is within this distance, cm") discoverRadius: number = 120
  @input @hint("Faint floor ring visible from anywhere, 0..1 (0 = only when the head is near)") ringVisibility: number = 1
  @input @hint("While the viewer holds water: unfinished structures call (brighter ring, ripples, beacon)") callWhenHolding: boolean = true
  @input @hint("Height of the beacon line of light over each ring while calling, cm (0 = none)") beaconHeight: number = 120
  @input @hint("Wheel speed once complete, deg/s") wheelSpeed: number = 30
  @input @hint("Line thickness (tube radius at scale 1), cm") lineWidth: number = 0.3

  @ui.separator
  @ui.label("Visual direction")
  @input("vec3", "{0.30, 0.74, 0.88}") @widget(new ColorWidget()) @hint("Water colour (flowing cyan)") waterColour: vec3
  @input("vec3", "{1.0, 0.95, 0.85}") @widget(new ColorWidget()) @hint("Highlight colour (water line, pulses)") highlightColour: vec3
  @input("vec3", "{1.0, 0.74, 0.42}") @widget(new ColorWidget()) @hint("Building colour (warm, so the forms stand apart from the blue water)") structureColour: vec3
  @input @hint("Stream brightness") streamBrightness: number = 1.1
  @input @hint("Speed of the light running along lines and streams") pulseSpeed: number = 1

  @ui.separator
  @ui.label("Guidance")
  @input @hint("Name and one line over each building") showLabels: boolean = true
  @input @hint("Label size factor") labelSize: number = 1
  @input @hint("Label brightness before anything happens there, 0..1 (full when near, called, filling or complete)") labelRest: number = 0.45
  @input @hint("Step-by-step guide that follows the view until the first connection, then a line per restored place") showGuide: boolean = true
  @input @hint("Guide distance in front of the eyes, cm") guideDistance: number = 85
  @input @hint("Guide height below eye level, cm") guideDrop: number = 18
  @input @hint("Guide text size factor") guideSize: number = 1
  @input @hint("Seconds of the opening lines before the first instruction") introTime: number = 8
  @input @hint("Seconds a restored-place line stays") toastTime: number = 5
  @input @hint("Line breaks: |") guideIntro: string = "A City Made of Water|The Senne shaped Brussels: mills, quays, bridges.|In 1867-1871 it was buried. Bring it back."
  @input @hint("Line breaks: |") guidePinch: string = "Look at the curtain of light ahead.|Pinch a thread (thumb + index) and hold."
  @input @hint("Line breaks: |") guideHold: string = "Keep holding:|the river's water is coming out."
  @input @hint("Line breaks: |") guideCarry: string = "Carry it to a glowing ring on the map|and hold your hand above it."
  @input @hint("Line breaks: |") guideRelease: string = "Now let go.|The water stays and goes back to work."
  @input @hint("Line breaks: |") guideRetry: string = "Almost: hold your hand above a ring|until the water reaches it, then let go."
  @input @hint("Line breaks: |") guideDone: string = "The water flows there again.|Find the other glowing rings."

  @ui.separator
  @ui.label("Audio")
  @input @hint("Pour loop volume, 0..1") pourVolume: number = 0.35
  @input @hint("Pour loop audible up to this distance, cm") audioRange: number = 400

  @ui.separator
  @ui.label("Experience")
  @input @hint("Build the bridges") enableBridge: boolean = true
  @input @hint("Final reveal once all structures are complete (Phase 5: not built yet, logs only)") enableFinalReveal: boolean = true
  @input @hint("Check the look: force every structure's visible level, 0..1 (-1 = off)") debugFill: number = -1
  @input @hint("Editor only: pour into the structures in turn without hands (tests fill, completion, wheel)") debugAutoPour: boolean = false
  @input @hint("Print states to the log (editor)") debugLog: boolean = true

  // ribbon layout
  private readonly LIVE = 3 // streams held by hands
  private SLOTS = 3 // LIVE + one kept connection per structure
  private readonly SEG = 28
  private NS = 3
  private VPS = 0 // vertices per slot

  private structures: CityStructure[] = []
  private sources: WaterSource[] = []
  private links: WaterSource[] = [] // kept connections, one per structure (same index)
  private connected = 0
  private mapK = 1
  private camTr: Transform
  private labels: {st: CityStructure; obj: SceneObject; tr: Transform; text: Text; a: number; p: vec3}[] = []
  private guide: CityGuide | null = null
  private guideT = 0
  private everHeld = false
  private tried = false
  private toast = ""
  private gt: string[] = [] // guide lines with "|" turned into line breaks: intro, pinch, hold, carry, release, retry, done
  private toastT = 0
  private lastCam = new vec3(0, 1e6, 0)
  private look: StructureLook
  private fabTr: Transform
  private inv: mat4
  private frames = 0
  private floorY = -175
  private head = new vec3(0, 0, 0)
  private isEditor = false
  private ok = false
  private warned = false
  private now = 0
  private dbgT = 0
  private lastDebugFill = -2
  private finalDone = false
  private autoT = 0
  // ribbons: one mesh, SLOTS x strands x (SEG + 1) x 2 vertices
  private ribbonObj: SceneObject
  private ribbonBuilder: MeshBuilder
  private ribbonPass: any
  private rv: number[] = []
  private v7: number[] = [0, 0, 0, 0, 0, 0, 0]
  private cxs: number[] = [] // curve samples (reused)
  private cys: number[] = []
  private czs: number[] = []
  private cus: number[] = [] // strength per sample
  private cal: number[] = [] // cm along
  private ribbonOn = false
  private recSent = 0
  private chg: number[] = []
  // sound
  private pourAudio: AudioComponent | null = null
  private pourTr: Transform | null = null
  private pourVol = 0

  onAwake() {
    this.isEditor = global.deviceInfoSystem.isEditor()
    this.createEvent("OnStartEvent").bind(() => this.init())
    this.createEvent("UpdateEvent").bind(() => this.onUpdate())
  }

  /** Public: total restoration progress 0..1 (mean fill of the enabled structures). */
  get progress(): number {
    let m = 0
    let n = 0
    for (const s of this.structures) {
      if (!s.enabled || s.landmark) continue
      m += s.fill
      n++
    }
    return n > 0 ? m / n : 0
  }

  /** Public: empty every structure (back to initialFill) and stop the streams. */
  resetExperience() {
    for (const s of this.structures) s.reset(this.initialFill)
    for (const L of this.links) {
      L.state = SourceState.Idle
      L.grow = 0
      L.target = null
      L.dirty = true
    }
    this.connected = 0
    this.finalDone = false
    print("[City] reset")
  }

  private init() {
    if (!this.fabric || !this.structureMaterial) {
      print("[City] needs the FabricCurtain and the CityWater material: nothing built")
      return
    }
    const fab: any = this.fabric
    this.fabTr = this.fabric.getSceneObject().getTransform()
    this.camTr = this.fabric.camera.getTransform()
    // a larger map: scale the curtain's frame horizontally (heights, and so the floor, stay); FabricCurtain only
    // sets its position and rotation, and works in this frame through its inverse transform
    this.mapK = Math.max(0.5, Math.min(3, this.mapScale || 1))
    if (this.mapK !== 1) {
      this.fabTr.setLocalScale(new vec3(this.mapK, 1, this.mapK))
      // MapInfo's card is a child: keep its text undistorted
      const fo = this.fabric.getSceneObject()
      for (let i = 0; i < fo.getChildrenCount(); i++) {
        const c = fo.getChild(i)
        if (c.name === "MapInfoCard") c.getTransform().setLocalScale(new vec3(1 / this.mapK, 1, 1 / this.mapK))
      }
    }
    this.inv = this.fabTr.getInvertedWorldTransform()
    this.floorY = -(fab.eyeHeight + fab.topAboveEye) + 0.6
    this.NS = Math.max(1, Math.min(4, Math.round(this.streamStrands)))
    this.look = {
      brightness: this.structureBrightness,
      edgeWidth: this.revealEdgeWidth,
      wave: this.waveAmplitude,
      flowSpeed: this.pulseSpeed,
      ghost: Math.max(0, Math.min(0.2, this.ghostHint)),
      water: this.waterColour || new vec3(0.3, 0.74, 0.88),
      highlight: this.highlightColour || new vec3(1.0, 0.95, 0.85),
      stone: this.structureColour || new vec3(1.0, 0.74, 0.42),
      revealSpeed: this.revealSpeed,
      completionTime: this.completionTime,
      spinSpeed: this.wheelSpeed,
      discoverRadius: this.discoverRadius,
      ringBase: Math.max(0, Math.min(1, this.ringVisibility)),
      landmarkBrightness: Math.max(0, Math.min(1, this.landmarkBrightness)),
    }
    const parent = this.fabric.getSceneObject()
    const startZ = (typeof fab.distance === "number" ? fab.distance : 320) / this.mapK
    const list = CITY_STRUCTURES.filter((d) => this.enableBridge || d.kind !== "bridge")
    const rows = Math.ceil(list.length / 2)
    let idx = 0
    for (const real of list) {
      const k = Math.max(0.1, this.placeOutsideMap ? this.outsideScale : this.structureScale)
      const sc = real.scale * k
      const geo = buildStructure(real.kind, sc, this.lineWidth, this.millHouse)
      let def = real
      let ringMax = 1e9
      if (this.placeOutsideMap) {
        // beside the map, alternately left and right in rows, local +Z (the front) to the viewer
        const x = (idx % 2 === 0 ? -1 : 1) * this.outsideX
        const z = this.outsideZ + (Math.floor(idx / 2) - (rows - 1) / 2) * this.outsideSpacing
        const th = Math.atan2(-x, startZ - z)
        def = {...real, x: x, z: z, ax: Math.cos(th), az: -Math.sin(th)}
        if (this.showOrigin) geo.ring.origin((real.x - x) * this.mapK, (real.z - z) * this.mapK, def.ax, def.az, geo.ringR, 0.3)
      } else {
        // on its real spot: the front turned to the viewer unless it keeps a real axis (bridges: their street)
        if (real.face) {
          const th = Math.atan2(-real.x, startZ - real.z)
          def = {...real, ax: Math.cos(th), az: -Math.sin(th)}
        }
        // the pour spot must not reach into a neighbour's
        for (const o of list) {
          if (o === real || this.isLandmark(o)) continue
          const dx = o.x - real.x
          const dz = o.z - real.z
          ringMax = Math.min(ringMax, Math.max(0.1, this.ringSpacing) * Math.sqrt(dx * dx + dz * dz) * this.mapK)
        }
      }
      idx++
      if (geo.ringR > ringMax) {
        geo.ring = makeRing(ringMax, 0.3 * sc)
        geo.ringR = ringMax
      }
      geo.ring.beam(0, 0, 0.3, this.beaconHeight, 3)
      const st = new CityStructure(def, Math.max(0.5, real.capacity * this.capacityScale), parent, geo, this.structureMaterial.clone(), this.floorY, 2)
      if (this.mapK !== 1) st.setPlanarScale(this.mapK)
      st.reset(this.initialFill)
      if (this.isLandmark(real)) st.setLandmark()
      this.structures.push(st)
      if (this.isEditor) {
        const w = this.fabTr.getWorldTransform().multiplyPoint(new vec3(st.rx, this.floorY + geo.top * 0.5, st.rz))
        print("[City] " + def.id + " at map " + st.rx.toFixed(1) + "," + st.rz.toFixed(1) + " (real " + real.x + "," + real.z + ") h=" + geo.top.toFixed(1) + " ring " + st.rr.toFixed(1) + " world " + w.x.toFixed(1) + "," + w.y.toFixed(1) + "," + w.z.toFixed(1))
      }
    }
    for (let k = 0; k < this.LIVE; k++) this.sources.push(new WaterSource())
    for (let k = 0; k < this.structures.length; k++) this.links.push(new WaterSource())
    this.SLOTS = this.LIVE + this.links.length
    this.chg = new Array(this.SLOTS).fill(0)
    this.buildRibbons(parent)
    if (this.showLabels) this.makeLabels()
    this.gt = [this.guideIntro, this.guidePinch, this.guideHold, this.guideCarry, this.guideRelease, this.guideRetry, this.guideDone].map((t) => (t || "").split("|").join("\n"))
    if (this.showGuide) this.guide = new CityGuide(this.getSceneObject(), this.camTr, this.guideDistance, this.guideDrop, this.guideSize)
    if (this.pourSound) this.makePourAudio(parent)
    this.ok = true
  }

  // ---------- FabricCurtain link (read only) ----------

  /**
   * Match FabricCurtain's live grabs to sources: a new grab takes a free slot, a vanished one starts to
   * release. Curtain grab = {it, hand, centre, pull}; map grab = {it, hand, node, lift}.
   */
  private readFabric() {
    const fab: any = this.fabric
    const grabs: any[] = fab.grabs
    const mapGrabs: any[] = fab.mapGrabs
    if (!grabs || !fab.xs) {
      if (!this.warned) print("[City] FabricCurtain has no 'grabs' / 'xs': update readFabric() for this version")
      this.warned = true
      return
    }
    for (const s of this.sources) s.seen = false
    const maxPull = Math.max(1, fab.maxPull)
    for (const g of grabs) {
      const s = this.sourceFor(g)
      if (!s) continue
      if (s.state === SourceState.Idle || s.ref !== g) this.begin(s, g, 0, g.centre, fab.xs[g.centre], fab.zs[g.centre])
      s.strength = Math.max(0, Math.min(1, g.pull / maxPull))
      s.seen = true
    }
    if (mapGrabs && fab.sx) {
      const maxLift = Math.max(1, fab.maxLift)
      const nStream = fab.nStreamNodes || 0
      for (const g of mapGrabs) {
        const s = this.sourceFor(g)
        if (!s) continue
        if (s.state === SourceState.Idle || s.ref !== g) this.begin(s, g, g.node < nStream ? 1 : 2, g.node, fab.sx[g.node], fab.sz[g.node])
        s.strength = Math.max(0, Math.min(1, g.lift / maxLift))
        s.seen = true
      }
    }
    for (const s of this.sources) {
      if (s.ref !== null && !s.seen) {
        s.ref = null
        if (this.keepConnections && s.target && s.link > 0.5) this.keep(s)
        else if (s.extracting) this.tried = true
        s.state = SourceState.Releasing
        s.target = null
        this.log("source " + SOURCE_KINDS[s.kind] + " " + s.index + " released")
      }
    }
  }

  /** The slot already following this grab, else a free one (or the most drained releasing one). */
  private sourceFor(g: any): WaterSource | null {
    let free: WaterSource | null = null
    for (const s of this.sources) {
      if (s.ref === g) return s
      if (s.ref === null && (free === null || (free.state !== SourceState.Idle && (s.state === SourceState.Idle || s.grow < free.grow)))) free = s
    }
    return free
  }

  private begin(s: WaterSource, g: any, kind: number, index: number, x: number, z: number) {
    s.ref = g
    s.kind = kind
    s.index = index
    s.footX = x
    s.footZ = z
    s.hand = g.hand || null
    s.it = g.it || null
    s.t0 = this.now
    s.strength = 0
    s.extracting = false
    s.grow = 0
    s.target = null
    s.link = 0
    s.rayD = -1
    s.state = SourceState.Selected
    s.dirty = true
    // start the carry point at the source, so the first frames draw nothing odd
    s.cx = x
    s.cy = this.floorY + 20
    s.cz = z
    this.log("source " + SOURCE_KINDS[kind] + " " + index + " selected (" + (s.hand ? (s.it ? "ray" : "direct") : "mouse") + ")")
  }

  // ---------- per frame ----------

  private onUpdate() {
    if (!this.ok) return
    const dt = Math.min(getDeltaTime(), 1 / 20)
    this.now = getTime()
    // FabricCurtain places itself in front of the camera during its first frames: follow, then keep
    if (this.frames < 40) {
      this.frames++
      this.inv = this.fabTr.getInvertedWorldTransform()
    }
    this.head = this.inv.multiplyPoint(this.fabric.camera.getTransform().getWorldPosition())
    this.readFabric()
    for (const s of this.sources) if (s.state !== SourceState.Idle) this.updateSource(s, dt)
    for (const L of this.links) if (L.state !== SourceState.Idle) this.updateLink(L, dt)
    if (this.isEditor && this.debugAutoPour) this.autoPour(dt)
    if (this.debugFill !== this.lastDebugFill) {
      this.lastDebugFill = this.debugFill
      for (const st of this.structures) st.force(this.debugFill)
    }
    // holding water (a stream has reached the hand): the unfinished structures call
    let holding = false
    if (this.callWhenHolding) for (const s of this.sources) if (s.extracting && s.grow > 0.6) holding = true
    for (const st of this.structures) {
      st.callTarget = holding && !st.completed && !st.landmark ? 1 : 0
      st.update(dt, this.now, this.head.x, this.head.z, this.look)
    }
    this.updateRibbons()
    this.updateLabels(dt)
    this.updateGuide(dt)
    this.updateSound(dt)
    if (this.isEditor && this.debugLog) {
      this.dbgT += dt
      if (this.dbgT > 1) {
        this.dbgT = 0
        let busy = false
        for (const s of this.sources) busy = busy || s.state !== SourceState.Idle
        if (busy) {
          let line = "[City]"
          for (const s of this.sources) if (s.state !== SourceState.Idle) line += " " + SOURCE_KINDS[s.kind] + ":" + SOURCE_NAMES[s.state] + " str=" + s.strength.toFixed(2) + " grow=" + s.grow.toFixed(2) + " link=" + s.link.toFixed(2)
          for (const st of this.structures) line += " | " + st.def.id + " " + STATE_NAMES[st.state] + " fill=" + st.fill.toFixed(2)
          print(line)
        }
      }
    }
  }

  private updateSource(s: WaterSource, dt: number) {
    const held = s.ref !== null
    if (held) {
      this.carryPoint(s)
      if (!s.extracting && (s.strength >= this.extractThreshold || this.now - s.t0 >= this.extractDelay)) {
        s.extracting = true
        this.log("source " + SOURCE_KINDS[s.kind] + " " + s.index + " extracting")
      }
      // the stream rises out of its source (a hint of it as soon as it is pinched)
      const goal = s.extracting ? 1 : 0.12
      s.grow = Math.min(goal, s.grow + dt / Math.max(0.05, this.growTime))
      if (s.grow > goal) s.grow = goal
      // where does it go: a structure near the hand or along its aim
      const prev = s.target
      s.target = s.extracting && s.grow > 0.6 ? this.pickTarget(s) : null
      if (s.target !== prev) {
        if (s.target && prev) s.link = 0
        if (s.target) this.log("stream -> " + s.target.def.id)
      }
      s.link += ((s.target ? 1 : 0) - s.link) * Math.min(1, dt * (s.target ? 3.5 : 2))
      if (!s.target && s.link < 0.01) s.link = 0
      if (s.target && s.link > 0.5) {
        s.state = SourceState.Transferring
        const rate = s.kind === 0 ? this.senneFlow : s.kind === 1 ? this.streamFlow : this.groundwaterFlow
        const units = dt * this.flowRate * rate * (0.6 + 0.4 * s.strength) * s.link
        if (s.target.pour(units)) this.onComplete(s.target)
      } else s.state = s.extracting ? SourceState.Extracting : SourceState.Selected
    } else {
      // released: keep the accumulated water, let the stream drain back into its source
      s.link += (0 - s.link) * Math.min(1, dt * 2)
      s.grow = Math.max(0, s.grow - dt / Math.max(0.05, this.releaseTime))
      if (s.grow <= 0) {
        s.grow = 0
        s.link = 0
        s.state = SourceState.Idle
        s.hand = null
        s.it = null
      }
    }
    // end of the stream: the target's mouth (water falls into the base and fills upwards), else a spill
    if (s.target) {
      s.mx = s.target.mouthX
      s.my = s.target.mouthY
      s.mz = s.target.mouthZ
    } else if (s.link <= 0.001) {
      s.mx = s.cx
      s.my = s.cy - 14
      s.mz = s.cz
    }
    s.dirty = true
  }

  /** The hand's pinch point, or (editor mouse) the point on its ray at the grab distance. Map frame. */
  private carryPoint(s: WaterSource) {
    let w: vec3 | null = null
    if (s.hand && s.hand.isTracked()) {
      w = s.hand.thumbTip.position.add(s.hand.indexTip.position).uniformScale(0.5)
    } else if (!s.hand && s.it && s.it.startPoint && s.it.direction) {
      const sp = s.it.startPoint
      if (s.rayD < 0) {
        const hi = s.it.targetHitInfo
        const src = this.fabTr.getWorldTransform().multiplyPoint(new vec3(s.footX, this.floorY + 40, s.footZ))
        s.rayD = hi ? hi.hit.position.distance(sp) : src.distance(sp)
      }
      w = sp.add(s.it.direction.uniformScale(s.rayD))
      // the mouse drags a point over the map: never below 25 cm above the floor (ray meets that plane)
      const p = this.inv.multiplyPoint(w)
      const lo = this.floorY + 25
      if (p.y < lo) {
        const o = this.inv.multiplyPoint(sp)
        const d = this.inv.multiplyDirection(s.it.direction)
        if (d.y < -1e-4 && o.y > lo) {
          const t = (lo - o.y) / d.y
          s.cx = o.x + d.x * t
          s.cy = lo
          s.cz = o.z + d.z * t
          return
        }
      }
      s.cx = p.x
      s.cy = Math.max(lo, p.y)
      s.cz = p.z
      return
    }
    if (!w) return
    const p = this.inv.multiplyPoint(w)
    s.cx = p.x
    s.cy = p.y
    s.cz = p.z
  }

  /**
   * The structure this stream pours into: the hand inside a structure's column (forgiving radius, any height
   * up to pourHeight), or the hand's ray / the eye-to-hand line passing close to it. Keeps its target until
   * clearly off it.
   */
  private pickTarget(s: WaterSource): CityStructure | null {
    // aim line in the map frame: the interactor's ray if it has one, else from the eye through the hand
    let ox = this.head.x
    let oy = this.head.y
    let oz = this.head.z
    let dx = s.cx - ox
    let dy = s.cy - oy
    let dz = s.cz - oz
    if (s.it && s.it.startPoint && s.it.direction) {
      const o = this.inv.multiplyPoint(s.it.startPoint)
      const d = this.inv.multiplyDirection(s.it.direction)
      ox = o.x
      oy = o.y
      oz = o.z
      dx = d.x
      dy = d.y
      dz = d.z
    }
    const dl = Math.sqrt(dx * dx + dy * dy + dz * dz)
    const aim = dl > 1e-4
    if (aim) {
      dx /= dl
      dy /= dl
      dz /= dl
    }
    const tanA = Math.tan((Math.max(0, this.aimAngle) * Math.PI) / 180)
    // the hand directly above a structure decides alone (dense centre); else the aim line picks one
    let best: CityStructure | null = null
    let bestScore = 1
    let keep = 1e9
    let bestCol: CityStructure | null = null
    let bestColScore = 1
    let keepCol = 1e9
    for (const st of this.structures) {
      if (!st.enabled || st.landmark) continue
      const fx = st.mouthX - s.footX
      const fz = st.mouthZ - s.footZ
      if (fx * fx + fz * fz > this.maxTransferDistance * this.maxTransferDistance) continue
      // 1) the hand in the column above the structure
      let score = 1e9
      const hx = s.cx - st.rx
      const hz = s.cz - st.rz
      if (s.cy >= this.floorY - 5 && s.cy <= this.floorY + this.pourHeight) score = Math.sqrt(hx * hx + hz * hz) / Math.max(this.pourRadius, st.rr)
      if (st === s.target) keepCol = score
      if (score < bestColScore) {
        bestColScore = score
        bestCol = st
      }
      // 2) the aim line passing the structure's vertical axis (base .. top + 20 cm)
      if (aim) {
        const mx = st.rx - ox
        const mz = st.rz - oz
        const hh = dx * dx + dz * dz
        let t = hh > 1e-6 ? (mx * dx + mz * dz) / hh : (this.floorY - oy) / (Math.abs(dy) > 1e-6 ? dy : -1e-6)
        if (t > 0) {
          const ex = ox + dx * t - st.rx
          const ez = oz + dz * t - st.rz
          const yr = oy + dy * t
          const y0 = this.floorY
          const y1 = this.floorY + st.height + 20
          const vo = yr < y0 ? y0 - yr : yr > y1 ? yr - y1 : 0
          const miss = Math.sqrt(ex * ex + ez * ez + vo * vo)
          const allowed = Math.max(this.aimRadius, st.rr * 0.8, tanA * t)
          score = Math.min(score, miss / allowed)
        }
      }
      if (st === s.target) keep = score
      if (score < bestScore) {
        bestScore = score
        best = st
      }
    }
    if (bestCol) {
      best = bestCol
      bestScore = bestColScore
      keep = keepCol
    }
    if (s.target && keep <= 1.35 && (best === null || best === s.target || bestScore > keep * 0.6)) return s.target
    return best
  }

  /** Keep the stream that reached a structure: it settles into an arc from its source and goes on pouring. */
  private keep(s: WaterSource) {
    const st = s.target
    const i = st ? this.structures.indexOf(st) : -1
    if (!st || i < 0) return
    const L = this.links[i]
    if (L.state === SourceState.Idle) {
      this.connected++
      if (this.connected === 1) this.showToast(this.gt[6])
    }
    L.state = SourceState.Transferring
    L.kind = s.kind
    L.index = s.index
    L.footX = s.footX
    L.footZ = s.footZ
    L.target = st
    L.link = 1
    L.grow = 1
    L.strength = 1
    L.extracting = true
    L.mx = st.mouthX
    L.my = st.mouthY
    L.mz = st.mouthZ
    L.cx = s.cx
    L.cy = s.cy
    L.cz = s.cz
    const dx = (st.mouthX - s.footX) * this.mapK
    const dz = (st.mouthZ - s.footZ) * this.mapK
    L.rx = (s.footX + st.mouthX) / 2
    L.rz = (s.footZ + st.mouthZ) / 2
    L.ry = this.floorY + st.height + Math.min(70, 15 + 0.2 * Math.sqrt(dx * dx + dz * dz))
    L.dirty = true
    this.log("connection kept: " + SOURCE_KINDS[s.kind] + " " + s.index + " -> " + st.def.id + " (" + this.connected + ")")
  }

  /** A kept connection: ease its arc into place (rewritten only while it moves), pour until the structure is full. */
  private updateLink(L: WaterSource, dt: number) {
    const e = Math.min(1, dt * 2.5)
    const ex = L.rx - L.cx
    const ey = L.ry - L.cy
    const ez = L.rz - L.cz
    if (ex * ex + ey * ey + ez * ez > 0.04) {
      L.cx += ex * e
      L.cy += ey * e
      L.cz += ez * e
      L.dirty = true
    }
    const st = L.target
    if (st && !st.completed) {
      const rate = L.kind === 0 ? this.senneFlow : L.kind === 1 ? this.streamFlow : this.groundwaterFlow
      if (st.pour(dt * this.flowRate * Math.max(0, this.connectionFlow) * rate)) this.onComplete(st)
    }
  }

  private makeText(name: string, w: number, h: number): {obj: SceneObject; tr: Transform; text: Text} {
    const obj = global.scene.createSceneObject(name)
    obj.setParent(this.getSceneObject())
    const text = obj.createComponent("Component.Text") as Text
    text.layoutRect = Rect.create(-w / 2, w / 2, -h / 2, h / 2)
    text.size = 48
    text.sizeToFit = true
    text.horizontalOverflow = HorizontalOverflow.Shrink
    text.verticalOverflow = VerticalOverflow.Shrink
    text.horizontalAlignment = HorizontalAlignment.Center
    text.verticalAlignment = VerticalAlignment.Center
    text.textFill.color = new vec4(1, 0.93, 0.8, 0)
    text.setRenderOrder(5)
    return {obj: obj, tr: obj.getTransform(), text: text}
  }

  private makeLabels() {
    const k = Math.max(0.3, this.labelSize)
    for (const st of this.structures) {
      const t = this.makeText("CityLabel_" + st.def.id, 30 * k, 7 * k)
      t.text.text = st.def.label + "\n" + st.def.note
      this.labels.push({st: st, obj: t.obj, tr: t.tr, text: t.text, a: -1, p: new vec3(0, 0, 0)})
    }
  }

  /** Labels over the buildings: follow the map while it settles, face the viewer, fade by state. */
  private updateLabels(dt: number) {
    if (this.labels.length === 0) return
    const settling = this.frames < 40
    const W = settling ? this.fabTr.getWorldTransform() : null
    const cam = this.camTr.getWorldPosition()
    const moved = cam.distance(this.lastCam) > 5 // labels re-aim only after a real head move
    if (moved) this.lastCam = cam
    const ls = Math.max(0.3, this.labelSize)
    for (const l of this.labels) {
      const st = l.st
      if (W) l.p = W.multiplyPoint(new vec3(st.rx, this.floorY + st.height + 5 * ls, st.rz))
      const goal = st.landmark ? Math.max(this.labelRest, st.near * 0.8) : st.completed ? 1 : Math.max(this.labelRest, st.near, st.call, Math.min(1, st.receiving * 2), st.fill > 0.001 ? 0.85 : 0)
      const a = Math.max(0, Math.min(1, goal))
      if (Math.abs(a - l.a) > 0.03) {
        l.a = a
        l.text.textFill.color = new vec4(1, 0.93, 0.8, a)
      }
      if (W || moved) {
        l.tr.setWorldPosition(l.p)
        l.tr.setWorldRotation(quat.lookAt(cam.sub(l.p).normalize(), vec3.up()))
      }
    }
  }

  private isLandmark(d: StructureDef): boolean {
    return !this.landmarksTakeWater && d.role === "landmark"
  }

  private showToast(msg: string) {
    this.toast = msg
    this.toastT = Math.max(1, this.toastTime)
  }

  /** The guide: opening lines, then what to do next from the live state, then a line per restored place. */
  private updateGuide(dt: number) {
    const g = this.guide
    if (!g) return
    this.guideT += dt
    let msg = ""
    if (this.toastT > 0) {
      this.toastT -= dt
      msg = this.toast
    } else if (this.connected === 0) {
      let held = false
      let ext = false
      let lnk = false
      for (const s of this.sources) {
        if (s.ref === null) continue
        held = true
        if (s.extracting) ext = true
        if (s.link > 0.5) lnk = true
      }
      if (held) this.everHeld = true
      const gt = this.gt
      if (lnk) msg = gt[4]
      else if (ext) msg = gt[3]
      else if (held) msg = gt[2]
      else if (this.guideT < this.introTime && !this.everHeld) msg = gt[0]
      else msg = this.tried ? gt[5] : gt[1]
    }
    if (msg !== g.showing) this.log("guide: " + (msg === "" ? "(off)" : msg.split("\n")[0]))
    g.say(msg)
    g.update(dt)
  }

  private onComplete(st: CityStructure) {
    print("[City] " + st.def.id + " complete (" + st.def.label + ")")
    let n = 0
    let total = 0
    for (const o of this.structures) {
      if (!o.enabled || o.landmark) continue
      total++
      if (o.completed) n++
    }
    this.showToast(st.def.label + ": " + (st.def.restored || "restored") + "\n" + n + " of " + total + " places where the river worked")
    // Phase 5 (not built yet): pass energy on to st.def.connects through the water network
    let all = this.structures.length > 0
    for (const o of this.structures) all = all && (!o.enabled || o.landmark || o.completed)
    if (all && this.enableFinalReveal && !this.finalDone) {
      this.finalDone = true
      print("[City] all structures restored: final reveal (Phase 5, not built yet)")
    }
  }

  /** Editor test: pour into the first unfinished structure at flowRate, no hands needed. */
  private autoPour(dt: number) {
    this.autoT += dt
    if (this.autoT < 1) return
    for (const st of this.structures) {
      if (!st.enabled || st.completed || st.landmark) continue
      if (st.pour(dt * this.flowRate)) this.onComplete(st)
      return
    }
  }

  // ---------- the stream (ribbons) ----------

  private buildRibbons(parent: SceneObject) {
    this.VPS = this.NS * (this.SEG + 1) * 2
    const total = this.SLOTS * this.VPS
    this.rv = new Array(total * STRIDE).fill(0)
    for (let v = 0; v < total; v++) this.rv[v * STRIDE + 6] = KIND_RIBBON
    for (let k = 0; k <= this.SEG; k++) {
      this.cxs.push(0)
      this.cys.push(0)
      this.czs.push(0)
      this.cus.push(0)
      this.cal.push(0)
    }
    this.ribbonBuilder = new MeshBuilder([
      {name: "position", components: 3},
      {name: "texture0", components: 2},
      {name: "texture1", components: 2},
    ])
    this.ribbonBuilder.topology = MeshTopology.Triangles
    this.ribbonBuilder.indexType = MeshIndexType.UInt16
    this.ribbonBuilder.appendVerticesInterleaved(this.rv)
    const idx: number[] = []
    for (let q = 0; q < this.SLOTS * this.NS; q++) {
      const b = q * (this.SEG + 1) * 2
      for (let k = 0; k < this.SEG; k++) {
        const a = b + k * 2
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
    }
    this.ribbonBuilder.appendIndices(idx)
    this.ribbonBuilder.updateMesh()
    this.ribbonObj = global.scene.createSceneObject("CityStreams")
    this.ribbonObj.setParent(parent)
    const vis = this.ribbonObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    vis.mesh = this.ribbonBuilder.getMesh()
    const mat = this.structureMaterial.clone()
    vis.mainMaterial = mat
    vis.setRenderOrder(3)
    const p = mat.mainPass as any
    p.depthWrite = false
    p.twoSided = true // camera-facing strips: either winding
    p.fill = new vec4(1, 0.05, 0, 0)
    p.look = new vec4(this.streamBrightness, this.pulseSpeed, 0, 0)
    p.colW = new vec4(this.waterColour.x, this.waterColour.y, this.waterColour.z, 0)
    p.colH = new vec4(this.highlightColour.x, this.highlightColour.y, this.highlightColour.z, 0)
    this.ribbonPass = p
    this.ribbonObj.enabled = false
  }

  /** Rewrite the strands of every visible stream; upload once (per vertex for one stream, bulk for more). */
  private updateRibbons() {
    let any = false
    let n = 0
    let rec = 0
    for (let k = 0; k < this.SLOTS; k++) {
      const kept = k >= this.LIVE
      const s = kept ? this.links[k - this.LIVE] : this.sources[k]
      if (s.state !== SourceState.Idle) any = true
      if (!kept) rec = Math.max(rec, s.link)
      if (!s.dirty) continue
      s.dirty = false
      this.writeSlot(k, s, kept)
      this.chg[n++] = k
    }
    if (n > 0) {
      if (n * this.VPS > 300) {
        this.ribbonBuilder.eraseVertices(0, this.ribbonBuilder.getVerticesCount())
        this.ribbonBuilder.appendVerticesInterleaved(this.rv)
      } else {
        const v7 = this.v7
        for (let c = 0; c < n; c++) {
          const v0 = this.chg[c] * this.VPS
          for (let v = 0; v < this.VPS; v++) {
            const o = (v0 + v) * STRIDE
            for (let q = 0; q < STRIDE; q++) v7[q] = this.rv[o + q]
            this.ribbonBuilder.setVertexInterleaved(v0 + v, v7)
          }
        }
      }
      this.ribbonBuilder.updateMesh()
    }
    if (Math.abs(rec - this.recSent) > 0.01 || (rec === 0 && this.recSent !== 0)) {
      this.recSent = rec
      this.ribbonPass.look = new vec4(this.streamBrightness, this.pulseSpeed, rec, 0)
    }
    if (any !== this.ribbonOn) {
      this.ribbonOn = any
      this.ribbonObj.enabled = any
    }
  }

  /**
   * One stream: source (floor) -> rises -> hand -> falls into the target's base (or a short spill under the
   * hand). Two cubic curves, sampled SEG times; strands braid around the centre and meet at the source, the
   * hand and the mouth; each strand is a strip facing the eye. Drawn only up to `grow` along the path.
   */
  private writeSlot(k: number, s: WaterSource, fixed: boolean) {
    const S = this.SEG
    const rv = this.rv
    const base = k * this.VPS
    if (s.state === SourceState.Idle || s.grow <= 0) {
      for (let v = 0; v < this.VPS; v++) rv[(base + v) * STRIDE + 5] = 0
      return
    }
    const sx = s.footX
    const sy = this.floorY + 0.3
    const sz = s.footZ
    const cx = s.cx
    const cy = s.cy
    const cz = s.cz
    // end: the mouth when linked, else a short spill under the hand
    const L = s.link
    const tmx = cx + (s.mx - cx) * L
    const tmy = cy - 14 + (s.my - (cy - 14)) * L
    const tmz = cz + (s.mz - cz) * L
    // direction through the hand: from the source towards the end
    let tx = tmx - sx
    let tz = tmz - sz
    const tl = Math.sqrt(tx * tx + tz * tz)
    if (tl > 1e-3) {
      tx /= tl
      tz /= tl
    } else {
      tx = 0
      tz = 1
    }
    const d1 = Math.sqrt((cx - sx) * (cx - sx) + (cy - sy) * (cy - sy) + (cz - sz) * (cz - sz))
    const d2 = Math.sqrt((tmx - cx) * (tmx - cx) + (tmy - cy) * (tmy - cy) + (tmz - cz) * (tmz - cz))
    const k1 = Math.max(8, Math.min(80, 0.5 * (cy - sy)))
    const k2 = 0.3 * d1
    const k3 = 0.3 * d2
    const k4 = Math.max(4, Math.min(80, 0.6 * (cy - tmy)))
    const cxs = this.cxs
    const cys = this.cys
    const czs = this.czs
    const cus = this.cus
    const cal = this.cal
    const g = s.grow
    const tail = 0.3 + 0.7 * L // the spill is faint, the pour full
    for (let i = 0; i <= S; i++) {
      const u = Math.min(i / S, g)
      let x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, x3: number, y3: number, z3: number, b: number
      if (u <= 0.5) {
        b = u * 2
        x0 = sx
        y0 = sy
        z0 = sz
        x1 = sx
        y1 = sy + k1
        z1 = sz
        x2 = cx - tx * k2
        y2 = cy
        z2 = cz - tz * k2
        x3 = cx
        y3 = cy
        z3 = cz
      } else {
        b = (u - 0.5) * 2
        x0 = cx
        y0 = cy
        z0 = cz
        x1 = cx + tx * k3
        y1 = cy
        z1 = cz + tz * k3
        x2 = tmx
        y2 = tmy + k4
        z2 = tmz
        x3 = tmx
        y3 = tmy
        z3 = tmz
      }
      const ib = 1 - b
      const w0 = ib * ib * ib
      const w1 = 3 * ib * ib * b
      const w2 = 3 * ib * b * b
      const w3 = b * b * b
      cxs[i] = w0 * x0 + w1 * x1 + w2 * x2 + w3 * x3
      cys[i] = w0 * y0 + w1 * y1 + w2 * y2 + w3 * y3
      czs[i] = w0 * z0 + w1 * z1 + w2 * z2 + w3 * z3
      // strength: fades in at the source, out at the growing tip; the part past the hand is the spill / pour
      const ut = i / S
      const fadeIn = Math.min(1, ut / 0.05)
      const tip = ut > g ? 0 : Math.min(1, (g - ut) / 0.06 + (g >= 1 ? 1 : 0))
      cus[i] = fadeIn * tip * (ut > 0.5 ? tail : 1)
      cal[i] = i === 0 ? 0 : cal[i - 1] + Math.sqrt((cxs[i] - cxs[i - 1]) * (cxs[i] - cxs[i - 1]) + (cys[i] - cys[i - 1]) * (cys[i] - cys[i - 1]) + (czs[i] - czs[i - 1]) * (czs[i] - czs[i - 1]))
    }
    const hx = this.head.x
    const hy = this.head.y
    const hz = this.head.z
    const half = Math.max(0.1, this.streamWidth) * 0.5
    const spread = 1.1
    const tw = this.now * 1.3
    for (let q = 0; q < this.NS; q++) {
      const ph = (q / this.NS) * Math.PI * 2
      let o = (base + q * (S + 1) * 2) * STRIDE
      for (let i = 0; i <= S; i++) {
        const a = Math.max(0, i - 1)
        const c = Math.min(S, i + 1)
        let gx = cxs[c] - cxs[a]
        let gy = cys[c] - cys[a]
        let gz = czs[c] - czs[a]
        const gl = Math.sqrt(gx * gx + gy * gy + gz * gz)
        let px = cxs[i]
        let py = cys[i]
        let pz = czs[i]
        if (gl > 1e-4) {
          gx /= gl
          gy /= gl
          gz /= gl
        } else {
          gx = 0
          gy = 1
          gz = 0
        }
        // braid: strands meet at the source, the hand and the mouth (envelope per half)
        const ut = i / S
        const hu = ut <= 0.5 ? ut * 2 : (ut - 0.5) * 2
        const env = 4 * hu * (1 - hu)
        if (this.NS > 1 && env > 0) {
          let n1x = -gz
          let n1y = 0
          let n1z = gx
          if (Math.abs(n1x) + Math.abs(n1z) < 1e-3) {
            n1x = 1
            n1z = 0
          }
          const nl = Math.sqrt(n1x * n1x + n1z * n1z)
          n1x /= nl
          n1z /= nl
          const n2x = gy * n1z - gz * n1y
          const n2y = gz * n1x - gx * n1z
          const n2z = gx * n1y - gy * n1x
          const an = ph + cal[i] * 0.12 - tw
          const r = spread * env
          px += (n1x * Math.cos(an) + n2x * Math.sin(an)) * r
          py += (n1y * Math.cos(an) + n2y * Math.sin(an)) * r
          pz += (n1z * Math.cos(an) + n2z * Math.sin(an)) * r
        }
        // strip across = tangent x (eye - point); a kept connection is written once, facing up and to the viewer
        const vx = fixed ? 0 : hx - px
        const vy = fixed ? 0.8 : hy - py
        const vz = fixed ? 0.6 : hz - pz
        let ax = gy * vz - gz * vy
        let ay = gz * vx - gx * vz
        let az = gx * vy - gy * vx
        const al = Math.sqrt(ax * ax + ay * ay + az * az) || 1
        ax = (ax / al) * half
        ay = (ay / al) * half
        az = (az / al) * half
        const st = cus[i]
        rv[o] = px - ax
        rv[o + 1] = py - ay
        rv[o + 2] = pz - az
        rv[o + 3] = cal[i]
        rv[o + 4] = 0
        rv[o + 5] = st
        rv[o + 6] = KIND_RIBBON
        o += STRIDE
        rv[o] = px + ax
        rv[o + 1] = py + ay
        rv[o + 2] = pz + az
        rv[o + 3] = cal[i]
        rv[o + 4] = 1
        rv[o + 5] = st
        rv[o + 6] = KIND_RIBBON
        o += STRIDE
      }
    }
  }

  // ---------- sound ----------

  private makePourAudio(parent: SceneObject) {
    const obj = global.scene.createSceneObject("CityPour")
    obj.setParent(parent)
    const a = obj.createComponent("Component.AudioComponent") as AudioComponent
    a.audioTrack = this.pourSound
    a.playbackMode = Audio.PlaybackMode.LowPower
    const sp = a.spatialAudio
    sp.enabled = true
    sp.distanceEffect.enabled = true
    sp.distanceEffect.minDistance = 30
    sp.distanceEffect.maxDistance = Math.max(60, this.audioRange)
    sp.positionEffect.enabled = true
    a.volume = 0
    a.play(-1)
    this.pourAudio = a
    this.pourTr = obj.getTransform()
  }

  /** One pour loop at the structure being filled; louder while the stream is linked. Muted in the editor. */
  private updateSound(dt: number) {
    if (!this.pourAudio) return
    let best: WaterSource | null = null
    for (const s of this.sources) if (s.link > 0.01 && (best === null || s.link > best.link)) best = s
    const target = best ? this.pourVolume * best.link : 0
    if (best && best.target) this.pourTr.setLocalPosition(new vec3(best.target.mouthX, best.target.mouthY + 5, best.target.mouthZ))
    this.pourVol += (target - this.pourVol) * Math.min(1, dt * (target > this.pourVol ? 4 : 1.5))
    if (this.pourVol < 0.003 && target === 0) this.pourVol = 0
    const mute = this.isEditor && (this.fabric as any).muteInEditor !== false
    const v = mute ? 0 : this.pourVol
    if (Math.abs(this.pourAudio.volume - v) > 0.004 || (v === 0 && this.pourAudio.volume !== 0)) this.pourAudio.volume = v
  }

  private log(msg: string) {
    if (this.isEditor && this.debugLog) print("[City] " + msg)
  }
}
