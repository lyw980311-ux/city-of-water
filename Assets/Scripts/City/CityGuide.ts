// First-time guidance for "A City Made of Water": one text panel that floats a little below the line of sight
// and follows the head lazily (it stays put while the head moves a little, and glides back into view after a
// larger turn). CityWater tells it what to say each frame; the text is only rewritten when it changes.
// Warm white on SPECS (additive: no background panel, the light is the text).

export class CityGuide {
  private obj: SceneObject
  private tr: Transform
  private text: Text
  private cam: Transform
  private dist: number
  private drop: number
  private msg = ""
  private alpha = 0
  private sent = -1
  private px = 0
  private py = 0
  private pz = 0
  private placed = false
  private gliding = false

  constructor(parent: SceneObject, cam: Transform, dist: number, drop: number, size: number) {
    this.cam = cam
    this.dist = Math.max(40, dist)
    this.drop = drop
    this.obj = global.scene.createSceneObject("CityGuide")
    this.obj.setParent(parent)
    this.tr = this.obj.getTransform()
    this.text = this.obj.createComponent("Component.Text") as Text
    const w = 34 * Math.max(0.3, size)
    const h = 13 * Math.max(0.3, size)
    this.text.layoutRect = Rect.create(-w / 2, w / 2, -h / 2, h / 2)
    this.text.size = 48
    this.text.sizeToFit = true
    this.text.horizontalOverflow = HorizontalOverflow.Shrink
    this.text.verticalOverflow = VerticalOverflow.Shrink
    this.text.horizontalAlignment = HorizontalAlignment.Center
    this.text.verticalAlignment = VerticalAlignment.Center
    this.text.textFill.color = new vec4(1, 0.93, 0.8, 0)
    this.text.setRenderOrder(6)
    this.text.text = ""
    this.obj.enabled = false
  }

  /** What to say now ("" = fade out). Cheap to call every frame. */
  say(msg: string) {
    if (msg === this.msg) return
    this.msg = msg
    if (msg !== "") this.text.text = msg
  }

  get showing(): string {
    return this.msg
  }

  update(dt: number) {
    const goal = this.msg !== "" ? 1 : 0
    this.alpha += (goal - this.alpha) * Math.min(1, dt * (goal > this.alpha ? 3 : 2))
    if (Math.abs(this.alpha - this.sent) > 0.02 || (goal === 0 && this.alpha < 0.01 && this.sent !== 0)) {
      this.sent = this.alpha < 0.01 ? 0 : this.alpha
      this.text.textFill.color = new vec4(1, 0.93, 0.8, this.sent)
      const on = this.sent > 0
      if (this.obj.enabled !== on) this.obj.enabled = on
    }
    if (!this.obj.enabled) {
      this.placed = false
      return
    }
    // where it wants to be: ahead along the horizontal view direction, below eye level
    const p = this.cam.getWorldPosition()
    const b = this.cam.back
    let fx = b.x
    let fz = b.z
    const fl = Math.sqrt(fx * fx + fz * fz)
    if (fl < 1e-3) {
      fx = 0
      fz = -1
    } else {
      fx /= fl
      fz /= fl
    }
    const wx = p.x + fx * this.dist
    const wy = p.y - this.drop
    const wz = p.z + fz * this.dist
    if (!this.placed) {
      this.px = wx
      this.py = wy
      this.pz = wz
      this.placed = true
    } else {
      // glide back once it is more than ~22 deg off the view direction (or too near / far)
      const dx = this.px - p.x
      const dz = this.pz - p.z
      const dl = Math.sqrt(dx * dx + dz * dz) || 1
      const cosA = (dx * fx + dz * fz) / dl
      if (cosA < 0.93 || Math.abs(dl - this.dist) > 25) this.gliding = true
      if (this.gliding) {
        const k = Math.min(1, dt * 3)
        this.px += (wx - this.px) * k
        this.pz += (wz - this.pz) * k
        if ((wx - this.px) * (wx - this.px) + (wz - this.pz) * (wz - this.pz) < 4) this.gliding = false
      }
      this.py += (wy - this.py) * Math.min(1, dt * 2)
    }
    this.tr.setWorldPosition(new vec3(this.px, this.py, this.pz))
    // face the eye, upright (yaw only)
    const yaw = Math.atan2(p.x - this.px, p.z - this.pz)
    this.tr.setWorldRotation(quat.angleAxis(yaw, vec3.up()))
  }
}
