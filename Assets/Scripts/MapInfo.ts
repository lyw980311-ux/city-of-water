import {FabricCurtain} from "./FabricCurtain"
import {GW_ROOTS, GW_WELLS} from "./GroundwaterData"
import {PLACES, WATER_NAMES} from "./MapInfoData"
import {SENNE_MAIN, WATER_LINES} from "./SenneData"

/**
 * Data card for a spot on the floor map of Brussels: the place, the water under it, the depth of the
 * groundwater and the nearest monitoring well. A small ring marks the spot on the floor and the card floats
 * above it, turned towards the viewer.
 *
 * Which spot: the foot of the thread being pulled (and for a few seconds after), otherwise the floor point
 * ~70 cm ahead of the viewer, so walking over the map reads out what lies beneath. Hidden off the map.
 * Map frame = FabricCurtain's local frame (cm, 1:1500, 1 cm = 15 m), floor at y = -(eyeHeight + topAboveEye).
 */
@component
export class MapInfo extends BaseScriptComponent {
  @input @hint("The FabricCurtain component (map frame, camera, floor material)") fabric: FabricCurtain
  @input @hint("How far ahead of the viewer the card reads the floor, cm") lookAhead: number = 70
  @input @hint("Card height above the floor, cm") cardHeight: number = 95
  @input @hint("Card text size (shrinks to fit the card)") textSize: number = 48
  @input @hint("Seconds the card stays on a pulled thread after release") holdAfterPull: number = 4

  private readonly CROP_R = 160 // map radius around the Bourse, cm (see Tools/water_proc.py)
  private readonly BOURSE_X = -6.4
  private readonly BOURSE_Z = 43.2
  private card: SceneObject
  private cardTr: Transform
  private text: Text
  private pinObj: SceneObject
  private pin: MeshBuilder
  private pinVerts: number[] = []
  private curTr: Transform
  private camTr: Transform
  private px = 0
  private pz = 0
  private shown = false
  private alpha = 0
  private tick = 0
  private lastKey = ""
  private lastX = 1e9
  private lastZ = 1e9
  private pullX = 0
  private pullZ = 0
  private pullUntil = -1

  onAwake() {
    this.createEvent("OnStartEvent").bind(() => this.init())
    this.createEvent("UpdateEvent").bind(() => this.onUpdate())
  }

  private init() {
    const parent = this.fabric.getSceneObject()
    this.curTr = parent.getTransform()
    this.camTr = this.fabric.camera.getTransform()
    // the card: world-space text laid out in a 44 x 18 cm box, shrunk to fit
    this.card = global.scene.createSceneObject("MapInfoCard")
    this.card.setParent(parent)
    this.cardTr = this.card.getTransform()
    this.text = this.card.createComponent("Component.Text") as Text
    this.text.layoutRect = Rect.create(-22, 22, -9, 9)
    this.text.size = this.textSize
    this.text.sizeToFit = true
    this.text.horizontalOverflow = HorizontalOverflow.Shrink
    this.text.verticalOverflow = VerticalOverflow.Shrink
    this.text.horizontalAlignment = HorizontalAlignment.Left
    this.text.verticalAlignment = VerticalAlignment.Bottom
    this.text.textFill.color = new vec4(0.78, 0.95, 1.0, 0)
    this.text.text = ""
    // the pin: a small ring on the floor (floor material, kind 7) and a thin line of light up to the card (kind 3).
    // Its vertices are written in the floor meshes' space (like the other floor layers), so waves line up.
    this.pinObj = global.scene.createSceneObject("MapInfoPin")
    this.pinObj.setParent(parent)
    const floorY = -(this.fabric.eyeHeight + this.fabric.topAboveEye) + 0.5
    this.pinObj.getTransform().setLocalPosition(new vec3(0, floorY, 0))
    const vis = this.pinObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    vis.mainMaterial = this.fabric.riverMaterial
    vis.setRenderOrder(-1)
    const mb = new MeshBuilder([
      {name: "position", components: 3},
      {name: "texture0", components: 2},
      {name: "texture1", components: 2},
    ])
    mb.topology = MeshTopology.Triangles
    mb.indexType = MeshIndexType.UInt16
    this.pinVerts = this.pinData(0, 0, 0, 1)
    mb.appendVerticesInterleaved(this.pinVerts)
    mb.appendIndices([0, 2, 1, 1, 2, 3, 4, 6, 5, 5, 6, 7])
    mb.updateMesh()
    vis.mesh = mb.getMesh()
    this.pin = mb
    this.card.enabled = false
    this.pinObj.enabled = false
  }

  /** Ring (kind 7) at (x, z) and a line of light (kind 3) up to the card, its face turned along (fx, fz). */
  private pinData(x: number, z: number, fx: number, fz: number): number[] {
    const v: number[] = []
    const r = 7
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) v.push(x + (i - 0.5) * 2 * r, 0.25, z + (j - 0.5) * 2 * r, i, j, 1, 14.95)
    const top = this.cardHeight - 12
    const sx = fz * 0.25
    const sz = -fx * 0.25
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) v.push(x + sx * (i * 2 - 1), j * top, z + sz * (i * 2 - 1), j, i, 1, 6.9)
    return v
  }


  private onUpdate() {
    if (!this.cardTr) return
    const dt = Math.min(getDeltaTime(), 1 / 20)
    const floorY = -(this.fabric.eyeHeight + this.fabric.topAboveEye) + 0.5
    const inv = this.curTr.getInvertedWorldTransform()
    const head = inv.multiplyPoint(this.camTr.getWorldPosition())
    // target spot: the pulled thread's foot (held a few seconds after release), else the floor ahead of the viewer
    const foot = this.fabric.pulledFoot
    if (foot) {
      this.pullX = foot.x
      this.pullZ = foot.y
      this.pullUntil = getTime() + this.holdAfterPull
    }
    let tx: number
    let tz: number
    if (getTime() < this.pullUntil) {
      tx = this.pullX
      tz = this.pullZ
    } else {
      const fwd = inv.multiplyDirection(this.camTr.back) // camera looks along its -Z
      const fl = Math.sqrt(fwd.x * fwd.x + fwd.z * fwd.z)
      const ax = fl > 1e-3 ? fwd.x / fl : 0
      const az = fl > 1e-3 ? fwd.z / fl : -1
      tx = head.x + ax * this.lookAhead
      tz = head.z + az * this.lookAhead
    }
    const onMap = Math.sqrt((tx - this.BOURSE_X) * (tx - this.BOURSE_X) + (tz - this.BOURSE_Z) * (tz - this.BOURSE_Z)) < this.CROP_R - 10
    // follow the spot smoothly
    const k = Math.min(1, dt * 6)
    if (!this.shown && onMap) {
      this.px = tx
      this.pz = tz
    } else {
      this.px += (tx - this.px) * k
      this.pz += (tz - this.pz) * k
    }
    this.shown = onMap
    this.alpha += ((onMap ? 1 : 0) - this.alpha) * Math.min(1, dt * 4)
    const visible = this.alpha > 0.02
    if (this.card.enabled !== visible) {
      this.card.enabled = visible
      this.pinObj.enabled = visible
    }
    if (!visible) return
    this.text.textFill.color = new vec4(0.78, 0.95, 1.0, this.alpha)
    // the line of light faces the viewer
    const yaw = Math.atan2(head.x - this.px, head.z - this.pz)
    this.pinVerts = this.pinData(this.px, this.pz, Math.sin(yaw), Math.cos(yaw))
    this.pin.eraseVertices(0, this.pin.getVerticesCount())
    this.pin.appendVerticesInterleaved(this.pinVerts)
    this.pin.updateMesh()
    this.cardTr.setLocalPosition(new vec3(this.px, floorY + this.cardHeight, this.pz))
    this.cardTr.setLocalRotation(quat.angleAxis(yaw, vec3.up()))
    // read out the data at 5 Hz, only when the spot moved
    this.tick += dt
    if (this.tick < 0.2) return
    this.tick = 0
    if (Math.abs(this.px - this.lastX) < 0.6 && Math.abs(this.pz - this.lastZ) < 0.6) return
    this.lastX = this.px
    this.lastZ = this.pz
    const s = this.describe(this.px, this.pz)
    if (s !== this.lastKey) {
      this.lastKey = s
      this.text.text = s
    }
  }

  /** The card text for map point (x, z). */
  private describe(x: number, z: number): string {
    const lines: string[] = []
    // place: nearest landmark within 180 m
    let pn = ""
    let pd = 1e9
    for (const p of PLACES) {
      const d = Math.sqrt((p.x - x) * (p.x - x) + (p.z - z) * (p.z - z))
      if (d < pd) {
        pd = d
        pn = p.name
      }
    }
    const fromBourse = Math.round((Math.sqrt((x - this.BOURSE_X) * (x - this.BOURSE_X) + (z - this.BOURSE_Z) * (z - this.BOURSE_Z)) * 15) / 10) * 10
    if (pd < 12) lines.push((pd < 3 ? pn : "near " + pn) + "  ·  " + fromBourse + " m from the Bourse")
    else lines.push(fromBourse + " m from the Bourse")
    // water beneath: nearest waterway within 45 m (3 cm), the Senne under the threads included
    let wn = ""
    let wd = 1e9
    let wk = 0
    const sd = this.lineDist(SENNE_MAIN, 2, x, z)
    if (sd < wd) {
      wd = sd
      wn = "Senne"
      wk = 1
    }
    for (let i = 0; i < WATER_LINES.length; i++) {
      const d = this.lineDist(WATER_LINES[i].pts, 3, x, z)
      if (d < wd) {
        wd = d
        wn = WATER_NAMES[i] || "stream"
        wk = WATER_LINES[i].kind
      }
    }
    if (wd < 3) {
      if (wk === 1) lines.push("Under you: " + wn + (wn === "Senne" ? ", vaulted 1867-71" : ", covered stream"))
      else lines.push("Beside you: " + wn + " (open water)")
    } else if (wd < 8) {
      lines.push(wn + " " + Math.round((wd * 15) / 10) * 10 + " m away" + (wk === 1 ? ", underground" : ""))
    }
    // groundwater depth: inverse-distance mean of the 3 nearest model points
    const best = [1e9, 1e9, 1e9]
    const bestD = [0, 0, 0]
    for (let k = 0; k + 3 < GW_ROOTS.length; k += 4) {
      const dx = GW_ROOTS[k] - x
      const dz = GW_ROOTS[k + 1] - z
      const d2 = dx * dx + dz * dz
      if (d2 < best[2]) {
        let j = 2
        while (j > 0 && d2 < best[j - 1]) {
          best[j] = best[j - 1]
          bestD[j] = bestD[j - 1]
          j--
        }
        best[j] = d2
        bestD[j] = GW_ROOTS[k + 2]
      }
    }
    if (best[0] < 15 * 15) {
      let wsum = 0
      let dsum = 0
      for (let j = 0; j < 3; j++) {
        const w = 1 / (0.5 + Math.sqrt(best[j]))
        wsum += w
        dsum += w * bestD[j]
      }
      const depth = dsum / wsum
      lines.push("Groundwater: " + (depth < 10 ? depth.toFixed(1) : Math.round(depth)) + " m below the street")
    }
    // nearest monitoring well within 300 m: its latest reading and the first one
    let wi = -1
    let wdd = 20
    for (let i = 0; i < GW_WELLS.length; i++) {
      const w = GW_WELLS[i]
      const d = Math.sqrt((w.x - x) * (w.x - x) + (w.z - z) * (w.z - z))
      if (d < wdd) {
        wdd = d
        wi = i
      }
    }
    if (wi >= 0) {
      const w = GW_WELLS[wi]
      const n = w.years.length - 1
      lines.push("Well " + w.name + ": " + w.depth[n].toFixed(1) + " m (" + w.years[n] + "), " + w.depth[0].toFixed(1) + " m (" + w.years[0] + ")")
    }
    return lines.join("\n")
  }

  /** Distance from (x, z) to a polyline stored flat with `stride` numbers per point (x, z first). */
  private lineDist(p: number[], stride: number, x: number, z: number): number {
    let best = 1e9
    for (let k = 0; k + stride * 2 - 1 < p.length; k += stride) {
      const ax = p[k]
      const az = p[k + 1]
      const bx = p[k + stride]
      const bz = p[k + stride + 1]
      const ex = bx - ax
      const ez = bz - az
      const l2 = ex * ex + ez * ez
      let t = l2 > 0 ? ((x - ax) * ex + (z - az) * ez) / l2 : 0
      t = Math.max(0, Math.min(1, t))
      const dx = ax + ex * t - x
      const dz = az + ez * t - z
      const d = dx * dx + dz * dz
      if (d < best) best = d
    }
    return Math.sqrt(best)
  }
}
