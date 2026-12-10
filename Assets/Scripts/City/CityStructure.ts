import {StructureDef} from "./CityData"
import {StructureGeo} from "./CityMeshes"

/** Structure states (brief section 8). */
export enum StructureState {
  Hidden, // nothing visible, the viewer is far
  Discoverable, // the viewer is near: a faint ring on the floor hints that something is here
  Receiving, // a stream is pouring into it
  PartiallyRevealed, // holds some water (kept between gestures)
  Complete, // just reached full: completion pulse, its animation starts (once)
  Active, // complete and running (wheel turning / water under the bridge)
}

export const STATE_NAMES = ["Hidden", "Discoverable", "Receiving", "PartiallyRevealed", "Complete", "Active"]

/** Look values shared by all structures (set centrally by CityWater from its Inspector inputs). */
export type StructureLook = {
  brightness: number
  edgeWidth: number
  wave: number
  flowSpeed: number
  ghost: number
  water: vec3
  stone: vec3 // the built form's light (warm), water stays `water`
  highlight: vec3
  revealSpeed: number // 1/s, how fast the visible level follows the stored water
  completionTime: number // s, completion pulse and spin-up
  spinSpeed: number // deg/s at full speed (watermill)
  discoverRadius: number // cm
  ringBase: number
  landmarkBrightness: number // landmarks: always drawn, this bright, no ring // 0..1, the ring's faint outline everywhere (the "near" glow takes over close by)
}

/**
 * One historical structure: its stored water (FillLevel, persists across gestures), state, light material
 * (its own clone of the CityWater material: one draw per part, values only sent when they change) and its
 * completion behaviour. Everything sits under the FabricCurtain object, in the map frame (cm, y up).
 */
export class CityStructure {
  readonly def: StructureDef
  readonly capacity: number
  state: StructureState = StructureState.Hidden
  fill = 0 // stored water / capacity, 0..1
  visual = 0 // shown level, follows fill smoothly
  completed = false
  receiving = 0 // 0..1, smoothed: a stream is pouring in
  near = 0 // 0..1, the viewer's head is close
  /** Set each frame by CityWater: 1 while the viewer holds water this structure could take. */
  callTarget = 0
  landmark = false // shown from the start for orientation; takes no water
  call = 0 // smoothed callTarget: brighter ring, ripples running in, the beacon
  // receiving zone, map frame: ring centre (x, z) and radius, floor height, structure height; mouth = where
  // the stream lands (the base: it fills from the bottom)
  rx = 0
  rz = 0
  rr = 10
  floorY = 0
  height = 10
  mouthX = 0
  mouthY = 0
  mouthZ = 0

  private obj: SceneObject
  private bodyObj: SceneObject
  private movingObj: SceneObject | null = null
  private movingTr: Transform | null = null
  private ringObj: SceneObject
  private pass: any
  private completeT0 = -1000
  private spin = 0 // current angular speed, deg/s
  private motion = "spin"
  private angle = 0
  private pourIn = 0 // receiving target this frame (set by pour)
  private forced = -1
  // last values sent to the material
  private sFill = -1
  private sEdge = -1
  private sDone = -1
  private sRec = -1
  private sNear = -1 // last packed ring value sent (presence + call)
  private sPulse = -1
  private lookDirty = true

  constructor(def: StructureDef, capacity: number, parent: SceneObject, geo: StructureGeo, mat: Material, floorY: number, renderOrder: number) {
    this.def = def
    this.capacity = Math.max(0.1, capacity)
    this.floorY = floorY
    this.height = geo.top
    // root on the floor at the anchor, local +X along the structure's axis
    this.obj = global.scene.createSceneObject("City_" + def.id)
    this.obj.setParent(parent)
    const tr = this.obj.getTransform()
    tr.setLocalPosition(new vec3(def.x, floorY, def.z))
    const yaw = Math.atan2(-def.az, def.ax)
    tr.setLocalRotation(quat.angleAxis(yaw, vec3.up()))
    const c = Math.cos(yaw)
    const sn = Math.sin(yaw)
    // ring centre in the map frame (rotate the local offset by yaw about +Y)
    this.rx = def.x + geo.ringX * c + geo.ringZ * sn
    this.rz = def.z - geo.ringX * sn + geo.ringZ * c
    this.rr = geo.ringR
    this.mouthX = this.rx
    this.mouthZ = this.rz
    this.mouthY = floorY + 0.6
    this.pass = mat.mainPass
    // light material: see-through lines, no depth writes (they would cut holes in each other)
    this.pass.depthWrite = false
    this.pass.twoSided = false
    this.pass.cullMode = CullMode.Back
    this.bodyObj = this.part("Body", geo.body.toMesh(), mat, renderOrder)
    this.motion = geo.motion || "spin"
    if (geo.moving) {
      this.movingObj = this.part("Wheel", geo.moving.toMesh(), mat, renderOrder)
      this.movingTr = this.movingObj.getTransform()
      this.movingTr.setLocalPosition(new vec3(0, geo.pivotY, 0))
    }
    this.ringObj = this.part("Ring", geo.ring.toMesh(), mat, renderOrder)
    this.bodyObj.enabled = false
    if (this.movingObj) this.movingObj.enabled = false
    this.ringObj.enabled = false
  }

  private part(name: string, mesh: RenderMesh, mat: Material, order: number): SceneObject {
    const o = global.scene.createSceneObject(name)
    o.setParent(this.obj)
    const v = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    v.mesh = mesh
    v.mainMaterial = mat
    v.setRenderOrder(order)
    return o
  }

  setEnabled(on: boolean) {
    this.obj.enabled = on
  }

  get enabled(): boolean {
    return this.obj.enabled
  }

  /** Colours or look values changed: resend everything on the next update. */
  markLookDirty() {
    this.lookDirty = true
  }

  /**
   * Undo a horizontal map scale (k, 1, k) of the parent so the form keeps its proportions; the anchor still
   * moves with the map. Ring radius is kept in map units for targeting.
   */
  setPlanarScale(k: number) {
    this.obj.getTransform().setLocalScale(new vec3(1 / k, 1, 1 / k))
    this.rr = this.rr / k
  }

  /** Pour water in (units). Returns true the moment it completes (once). */
  pour(units: number): boolean {
    this.pourIn = 1
    if (this.completed) return false
    this.fill = Math.min(1, this.fill + units / this.capacity)
    if (this.fill >= 1) {
      this.fill = 1
      this.completed = true
      this.completeT0 = getTime()
      this.state = StructureState.Complete
      return true
    }
    return false
  }

  /** Visual fill override for checking the look (-1 = off). */
  /** Orientation landmark: always fully drawn (dimmer), no ring, never a target. */
  setLandmark() {
    this.landmark = true
    this.forced = 1
    this.lookDirty = true
  }

  force(v: number) {
    if (this.landmark) return
    this.forced = v
  }

  reset(fill: number) {
    this.fill = Math.max(0, Math.min(0.999, fill))
    this.visual = this.fill
    this.completed = false
    this.completeT0 = -1000
    this.spin = 0
    this.angle = 0
    if (this.movingTr) this.movingTr.setLocalRotation(quat.quatIdentity())
    this.state = StructureState.Hidden
    this.sFill = -1
  }

  /** Per frame: smoothing, state, material values (only when they moved), wheel. headX/Z in the map frame. */
  update(dt: number, now: number, headX: number, headZ: number, look: StructureLook) {
    // receiving eases in fast, out slower; pour() sets it for this frame
    const rt = this.pourIn
    this.pourIn = 0
    this.receiving += (rt - this.receiving) * Math.min(1, dt * (rt > this.receiving ? 6 : 1.5))
    if (this.receiving < 0.002 && rt === 0) this.receiving = 0
    const dx = headX - this.rx
    const dz = headZ - this.rz
    const d = Math.sqrt(dx * dx + dz * dz)
    const R = Math.max(10, look.discoverRadius)
    const nt = d < R * 0.5 ? 1 : d > R ? 0 : 1 - (d - R * 0.5) / (R * 0.5)
    this.near += (nt - this.near) * Math.min(1, dt * 3)
    if (this.near < 0.002 && nt === 0) this.near = 0
    // the level follows the stored water (an exponential ease: rises like water, never jumps)
    const goal = this.forced >= 0 ? Math.min(1, this.forced) : this.fill
    this.visual += (goal - this.visual) * (1 - Math.exp(-dt * Math.max(0.1, look.revealSpeed)))
    if (Math.abs(goal - this.visual) < 0.0005) this.visual = goal
    // completion: pulse climbs, then the structure runs
    const age = now - this.completeT0
    const T = Math.max(0.5, look.completionTime)
    const pulse = this.completed && age < T * 1.5 ? Math.min(1, age / 0.3) * (1 - Math.max(0, age - T * 0.5) / T) : 0
    const done = this.completed ? Math.min(1, age / T) : 0
    if (this.completed && this.state === StructureState.Complete && age > T) this.state = StructureState.Active
    if (!this.completed) {
      if (this.receiving > 0.05) this.state = StructureState.Receiving
      else if (this.fill > 0.001) this.state = StructureState.PartiallyRevealed
      else this.state = this.near > 0.02 ? StructureState.Discoverable : StructureState.Hidden
    }
    this.call += (this.callTarget - this.call) * Math.min(1, dt * 3)
    if (this.call < 0.01 && this.callTarget === 0) this.call = 0
    const presence = Math.min(0.999, Math.max(this.near, look.ringBase))
    // hidden parts are switched off; the ring shows while visible from afar, near, called, receiving or complete
    const showBody = this.visual > 0.001 || look.ghost > 0 || this.forced >= 0
    if (this.bodyObj.enabled !== showBody) {
      this.bodyObj.enabled = showBody
      if (this.movingObj) this.movingObj.enabled = showBody
    }
    const showRing = !this.landmark && (presence > 0.005 || this.call > 0.005 || this.receiving > 0.005 || this.completed)
    if (this.ringObj.enabled !== showRing) this.ringObj.enabled = showRing
    // the wheel turns only once complete (the reveal height is a vertex attribute, so turning is safe)
    if (this.movingTr && (this.completed || this.spin > 0)) {
      const target = this.completed ? look.spinSpeed : 0
      this.spin += (target - this.spin) * Math.min(1, dt / T)
      this.angle = (this.angle + this.spin * dt) % 360
      if (this.motion === "turn") {
        // fish circling: about +Y
        this.movingTr.setLocalRotation(quat.angleAxis((-this.angle * Math.PI) / 180, vec3.up()))
      } else if (this.motion === "rock") {
        // a boat's roll about its length (local X): 3 swings per 360 deg of angle, up to 4 deg
        const amp = (4 * Math.PI) / 180 * Math.min(1, this.spin / Math.max(1, look.spinSpeed))
        this.movingTr.setLocalRotation(quat.angleAxis(amp * Math.sin((this.angle * 3 * Math.PI) / 180), vec3.right()))
      } else {
        // positive about +Z: the bottom of the wheel moves along +X, with the water in the channel
        this.movingTr.setLocalRotation(quat.angleAxis((this.angle * Math.PI) / 180, vec3.forward()))
      }
    }
    // material values, only when they moved
    const f = this.visual
    if (this.lookDirty || Math.abs(f - this.sFill) > 0.0005 || Math.abs(done - this.sDone) > 0.002) {
      this.sFill = f
      this.sDone = done
      const E = look.edgeWidth
      this.pass.fill = new vec4(f, E, look.wave, done)
    }
    // ring value: presence 0..1 plus 2 x call in 32 steps (decoded in the shader)
    const ringW = Math.round(this.call * 32) * 2 + presence
    if (this.lookDirty || Math.abs(this.receiving - this.sRec) > 0.005 || Math.abs(ringW - this.sNear) > 0.005) {
      this.sRec = this.receiving
      this.sNear = ringW
      this.pass.look = new vec4(look.brightness * (this.landmark ? look.landmarkBrightness : 1), look.flowSpeed, this.receiving, ringW)
    }
    if (this.lookDirty || Math.abs(pulse - this.sPulse) > 0.005) {
      this.sPulse = pulse
      this.pass.colH = new vec4(look.highlight.x, look.highlight.y, look.highlight.z, pulse)
    }
    if (this.lookDirty) {
      this.pass.colW = new vec4(look.water.x, look.water.y, look.water.z, look.ghost)
      this.pass.colS = new vec4(look.stone.x, look.stone.y, look.stone.z, 0)
    }
    this.lookDirty = false
  }
}
