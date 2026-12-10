// Procedural low-poly geometry for the historical structures: fine lines of light (thin 4-sided tubes, the
// thread language of FabricCurtain), a few faint membranes for the silhouette, the receiving ring on the
// floor and the water that flows under a completed structure. Built once; nothing here runs per frame.
//
// Vertex layout (same as FabricCurtain): position(3) texture0(2) texture1(2), see CityWater.codenode.glsl:
//   texture0 = (cm along the line | ring angle 0..1, tube shade | ring radius 0..1 | across 0..1)
//   texture1 = (height in the structure 0 floor .. 1 top, kind + 0.9 * weight)
// Structure frame: origin on the floor at the anchor, +Y up, local +X = the structure's main axis
// (the wheel's plane / the bridge's span), local +Z across it (the axle / the water's flow under the bridge).
// Lengths are in cm and authored at scale 1; every builder takes a scale.

export const STRIDE = 7
export const KIND_LINE = 0
export const KIND_MEMBRANE = 1
export const KIND_RING = 2
export const KIND_FLOW = 3
export const KIND_RIBBON = 4

// soft light from upper left front, as the thread tubes
const LX = -0.45
const LY = 0.55
const LZ = 0.7

export class Geo {
  v: number[] = []
  i: number[] = []

  get count(): number {
    return this.v.length / STRIDE
  }

  /** Append one vertex; returns its index. h is filled in later by normaliseHeight. */
  vert(x: number, y: number, z: number, u: number, s: number, kind: number, w: number): number {
    this.v.push(x, y, z, u, s, 0, kind + 0.9 * Math.max(0, Math.min(1, w)))
    return this.count - 1
  }

  /**
   * A thin tube through flat xyz points (closed = loop). Rings of `sides` vertices, wound counter-clockwise
   * seen from outside (back faces culled). u = cm along the tube, so light runs along it at a steady pace.
   */
  tube(p: number[], closed: boolean, r: number, w: number, sides: number = 4) {
    const n = p.length / 3
    if (n < 2) return
    const cnt = closed ? n + 1 : n
    const base = this.count
    let along = 0
    for (let k = 0; k < cnt; k++) {
      const a = k % n
      const prev = closed ? (a - 1 + n) % n : Math.max(0, a - 1)
      const next = closed ? (a + 1) % n : Math.min(n - 1, a + 1)
      if (k > 0) {
        const b = (k - 1) % n
        along += Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2])
      }
      let tx = p[next * 3] - p[prev * 3]
      let ty = p[next * 3 + 1] - p[prev * 3 + 1]
      let tz = p[next * 3 + 2] - p[prev * 3 + 2]
      const tl = Math.hypot(tx, ty, tz) || 1
      tx /= tl
      ty /= tl
      tz /= tl
      // n1 = t x up (or t x X when the tube is vertical), n2 = t x n1: (n1, n2, t) right-handed
      let n1x = -tz
      let n1y = 0
      let n1z = tx
      if (Math.abs(n1x) + Math.abs(n1z) < 1e-3) {
        n1x = 0
        n1y = tz
        n1z = -ty
      }
      const nl = Math.hypot(n1x, n1y, n1z) || 1
      n1x /= nl
      n1y /= nl
      n1z /= nl
      const n2x = ty * n1z - tz * n1y
      const n2y = tz * n1x - tx * n1z
      const n2z = tx * n1y - ty * n1x
      for (let j = 0; j < sides; j++) {
        const ang = Math.PI / 4 + (2 * Math.PI * j) / sides
        const c = Math.cos(ang)
        const s = Math.sin(ang)
        const ox = n1x * c + n2x * s
        const oy = n1y * c + n2y * s
        const oz = n1z * c + n2z * s
        const shade = Math.max(0, Math.min(1, 0.5 + 0.5 * (ox * LX + oy * LY + oz * LZ)))
        this.vert(p[a * 3] + ox * r, p[a * 3 + 1] + oy * r, p[a * 3 + 2] + oz * r, along, shade, KIND_LINE, w)
      }
    }
    for (let k = 0; k + 1 < cnt; k++) {
      for (let j = 0; j < sides; j++) {
        const a0 = base + k * sides + j
        const a1 = base + k * sides + ((j + 1) % sides)
        this.i.push(a0, a1, a0 + sides, a1, a1 + sides, a0 + sides)
      }
    }
  }

  /** Straight line (tube of one segment). */
  line(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, w: number) {
    this.tube([ax, ay, az, bx, by, bz], false, r, w)
  }

  /**
   * Faint planar membrane through 3 or 4 corner points (flat xyz), facing (nx, ny, nz); both = also its back.
   */
  membrane(p: number[], nx: number, ny: number, nz: number, w: number, both: boolean) {
    const n = p.length / 3
    const base = this.count
    for (let k = 0; k < n; k++) this.vert(p[k * 3], p[k * 3 + 1], p[k * 3 + 2], p[k * 3] + p[k * 3 + 2], 0.5, KIND_MEMBRANE, w)
    // winding: flip if the first triangle's normal points away from the wanted side
    const ux = p[3] - p[0]
    const uy = p[4] - p[1]
    const uz = p[5] - p[2]
    const vx = p[6] - p[0]
    const vy = p[7] - p[1]
    const vz = p[8] - p[2]
    const cx = uy * vz - uz * vy
    const cy = uz * vx - ux * vz
    const cz = ux * vy - uy * vx
    const flip = cx * nx + cy * ny + cz * nz < 0
    for (let k = 1; k + 1 < n; k++) {
      if (!flip || both) this.i.push(base, base + k, base + k + 1)
      if (flip || both) this.i.push(base, base + k + 1, base + k)
    }
  }

  /** Flat strip on the floor along local +X from x0 to x1, across z0..z1 (up-facing). kind = ring/flow. */
  floorStrip(x0: number, x1: number, z0: number, z1: number, y: number, segs: number, kind: number, alongZ: boolean) {
    const base = this.count
    for (let k = 0; k <= segs; k++) {
      const f = k / segs
      if (!alongZ) {
        const x = x0 + (x1 - x0) * f
        this.vert(x, y, z0, x - x0, 0, kind, 0)
        this.vert(x, y, z1, x - x0, 1, kind, 0)
      } else {
        const z = z0 + (z1 - z0) * f
        this.vert(x0, y, z, z - z0, 0, kind, 0)
        this.vert(x1, y, z, z - z0, 1, kind, 0)
      }
    }
    for (let k = 0; k < segs; k++) {
      const a = base + k * 2
      // up-facing for both orientations
      if (!alongZ) this.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      else this.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  }

  /** Receiving ring: annulus on the floor around (cx, cz), radial uv 0 inner .. 1 outer, up-facing. */
  ring(cx: number, cz: number, r0: number, r1: number, y: number, segs: number) {
    const base = this.count
    for (let k = 0; k <= segs; k++) {
      const f = k / segs
      const a = f * Math.PI * 2
      const c = Math.cos(a)
      const s = Math.sin(a)
      this.vert(cx + c * r1, y, cz + s * r1, f, 1, KIND_RING, 0)
      this.vert(cx + c * r0, y, cz + s * r0, f, 0, KIND_RING, 0)
    }
    for (let k = 0; k < segs; k++) {
      const o = base + k * 2
      // (outer k, inner k, outer k+1) faces up for an angle growing from +X towards +Z
      this.i.push(o, o + 1, o + 2, o + 1, o + 3, o + 2)
    }
  }

  /**
   * The beacon over a receiving ring: two crossed vertical quads, seen from both sides (kind ring,
   * texture0 = (height 0..1, 2 + across 0..1); the shader draws it only while the viewer holds water).
   */
  beam(cx: number, cz: number, y0: number, h: number, w: number) {
    if (h <= 0) return
    for (let q = 0; q < 2; q++) {
      const ax = q === 0 ? w * 0.5 : 0
      const az = q === 0 ? 0 : w * 0.5
      const b = this.count
      this.vert(cx - ax, y0, cz - az, 0, 2, KIND_RING, 0)
      this.vert(cx + ax, y0, cz + az, 0, 3, KIND_RING, 0)
      this.vert(cx + ax, y0 + h, cz + az, 1, 3, KIND_RING, 0)
      this.vert(cx - ax, y0 + h, cz - az, 1, 2, KIND_RING, 0)
      this.i.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 2, b + 1, b, b + 3, b + 2)
    }
  }

  /**
   * The structure's real place on the map when it is shown elsewhere: a small glowing disc there and a thin
   * line of light from it to this ring's edge (kind ring, so both light up with the ring).
   * (wx, wz) = real place minus shown place in map cm; (ax, az) = the structure's local +X in the map.
   */
  origin(wx: number, wz: number, ax: number, az: number, ringR: number, y: number) {
    const lx = wx * ax + wz * az
    const lz = -wx * az + wz * ax
    const r = 7
    this.ring(lx, lz, 0.3, r, y, 24)
    const d = Math.sqrt(lx * lx + lz * lz)
    if (d < ringR + r + 1) return
    const ux = lx / d
    const uz = lz / d
    const px = -uz * 0.6
    const pz = ux * 0.6
    const x0 = ux * ringR
    const z0 = uz * ringR
    const x1 = lx - ux * r
    const z1 = lz - uz * r
    const b = this.count
    this.vert(x0 + px, y, z0 + pz, 0, 0.95, KIND_RING, 0)
    this.vert(x0 - px, y, z0 - pz, 0, 0.95, KIND_RING, 0)
    this.vert(x1 - px, y, z1 - pz, 1, 0.95, KIND_RING, 0)
    this.vert(x1 + px, y, z1 + pz, 1, 0.95, KIND_RING, 0)
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 2, b + 1, b, b + 3, b + 2)
  }

  /** texture1.x = y / top (clamped) for structure parts; rings and ribbons keep theirs. */
  normaliseHeight(top: number) {
    const inv = 1 / Math.max(0.01, top)
    for (let o = 0; o < this.v.length; o += STRIDE) {
      const kind = Math.floor(this.v[o + 6] + 0.02)
      if (kind === KIND_RING || kind === KIND_RIBBON) continue
      this.v[o + 5] = Math.max(0, Math.min(1, this.v[o + 1] * inv))
    }
  }

  maxY(): number {
    let m = 0
    for (let o = 0; o < this.v.length; o += STRIDE) m = Math.max(m, this.v[o + 1])
    return m
  }

  /** Move every vertex (after the heights are fixed: used to pivot the wheel on its axle). */
  shift(dx: number, dy: number, dz: number) {
    for (let o = 0; o < this.v.length; o += STRIDE) {
      this.v[o] += dx
      this.v[o + 1] += dy
      this.v[o + 2] += dz
    }
  }

  /** Upload into a new MeshBuilder (static mesh). */
  toMesh(): RenderMesh {
    const b = new MeshBuilder([
      {name: "position", components: 3},
      {name: "texture0", components: 2},
      {name: "texture1", components: 2},
    ])
    b.topology = MeshTopology.Triangles
    b.indexType = MeshIndexType.UInt16
    b.appendVerticesInterleaved(this.v)
    b.appendIndices(this.i)
    b.updateMesh()
    return b.getMesh()
  }
}

/** Points on a circle in the x-y plane at depth z, from angle a0 to a1 (radians), flat xyz. */
function arc(cx: number, cy: number, z: number, r: number, a0: number, a1: number, segs: number): number[] {
  const p: number[] = []
  for (let k = 0; k <= segs; k++) {
    const a = a0 + ((a1 - a0) * k) / segs
    p.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r, z)
  }
  return p
}

export type StructureGeo = {
  body: Geo // static parts
  moving: Geo | null // the wheel (pivot at its own origin), or null
  pivotY: number // where the moving part's origin sits in the structure frame
  ring: Geo
  top: number // structure height, cm (the reveal runs 0..top)
  ringX: number // receiving ring centre and radius, structure frame
  ringZ: number
  ringR: number
  // how the moving part moves once complete: spin about local Z (wheel), turn about Y (fish), rock (boat roll)
  motion?: "spin" | "turn" | "rock"
}

/**
 * Waterwheel (illustrative reconstruction: a vertical wheel with floats, on two A-frame trestles over a
 * channel, with a small gabled mill house). Wheel radius 9 cm at scale 1, wheel plane = local X-Y.
 */
export function buildWatermill(s: number, lw: number, withHouse: boolean, extra?: (b: Geo, R: number, axleY: number, r: number) => void): StructureGeo {
  const R = 9 * s
  const W = 0.5 * R // wheel width along the axle (local z)
  const tip = 1.22 * R // float tips
  const axleY = tip + 0.4 * s
  const r = lw * s
  const body = new Geo()
  const wheel = new Geo()
  // --- the wheel, built in place (heights normalised with the body), pivoted afterwards ---
  for (const z of [-W / 2, W / 2]) {
    wheel.tube(arc(0, axleY, z, R, 0, Math.PI * 2, 32).slice(0, -3), true, r, 1)
    wheel.tube(arc(0, axleY, z, 0.14 * R, 0, Math.PI * 2, 8).slice(0, -3), true, r * 0.8, 0.6)
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2
      wheel.line(Math.cos(a) * 0.14 * R, axleY + Math.sin(a) * 0.14 * R, z, Math.cos(a) * R, axleY + Math.sin(a) * R, z, r * 0.8, 0.7)
    }
  }
  for (let k = 0; k < 12; k++) {
    const a = ((k + 0.5) / 12) * Math.PI * 2
    const c = Math.cos(a)
    const sn = Math.sin(a)
    for (const z of [-W / 2, W / 2]) wheel.line(c * 0.92 * R, axleY + sn * 0.92 * R, z, c * tip, axleY + sn * tip, z, r * 0.7, 0.5)
    wheel.line(c * tip, axleY + sn * tip, -W / 2, c * tip, axleY + sn * tip, W / 2, r * 0.7, 0.8)
    // the float itself: a faint blade between the two rims, seen from both sides
    wheel.membrane(
      [c * 0.92 * R, axleY + sn * 0.92 * R, -W / 2, c * tip, axleY + sn * tip, -W / 2, c * tip, axleY + sn * tip, W / 2, c * 0.92 * R, axleY + sn * 0.92 * R, W / 2],
      -sn,
      c,
      0,
      0.5,
      true,
    )
  }
  const axleZ = W / 2 + 3.2 * s
  wheel.line(0, axleY, -axleZ, 0, axleY, axleZ, r * 1.3, 0.9)
  // --- trestles on both sides, sill on the floor ---
  const zs = W / 2 + 2.2 * s
  const leg = 0.62 * R
  for (const z of [-zs, zs]) {
    body.line(-leg, 0, z, 0, axleY, z, r, 0.8)
    body.line(leg, 0, z, 0, axleY, z, r, 0.8)
    const cy = axleY * 0.4
    body.line(-leg * 0.6, cy, z, leg * 0.6, cy, z, r * 0.8, 0.5)
    body.line(-0.85 * R, 0.15 * s, z, 0.85 * R, 0.15 * s, z, r * 0.8, 0.4)
    body.line(-0.8 * s, axleY + 0.9 * s, z, 0.8 * s, axleY + 0.9 * s, z, r, 0.6) // bearing
  }
  for (const x of [-leg, leg]) body.line(x, 0.15 * s, -zs, x, 0.15 * s, zs, r * 0.8, 0.4)
  // --- channel under the wheel: banks as lines, water as a flow strip (shown once complete) ---
  const cz = W / 2 + 1.1 * s
  const x0 = -1.35 * R
  const x1 = 1.9 * R
  for (const z of [-cz, cz]) body.line(x0, 0.2 * s, z, x1, 0.2 * s, z, r * 0.7, 0.3)
  body.floorStrip(x0, x1, -cz + 0.3 * s, cz - 0.3 * s, 0.35 * s, 24, KIND_FLOW, false)
  // --- small mill house beside the wheel (local -X), gable facing +Z ---
  if (withHouse) {
    const hx1 = -1.3 * R
    const hx0 = hx1 - 1.05 * R
    const hz = zs + 0.6 * s
    const hh = 1.0 * R
    const ridge = hh + 0.6 * R
    const xm = (hx0 + hx1) / 2
    const c = [
      [hx0, -hz],
      [hx1, -hz],
      [hx1, hz],
      [hx0, hz],
    ]
    for (let k = 0; k < 4; k++) {
      const [ax, az] = c[k]
      const [bx, bz] = c[(k + 1) % 4]
      body.line(ax, 0, az, ax, hh, az, r, 0.7) // corner posts
      body.line(ax, 0.1 * s, az, bx, 0.1 * s, bz, r * 0.8, 0.4) // footing
      body.line(ax, hh, az, bx, hh, bz, r * 0.9, 0.6) // eaves
    }
    for (const z of [-hz, hz]) {
      body.line(hx0, hh, z, xm, ridge, z, r, 0.8)
      body.line(hx1, hh, z, xm, ridge, z, r, 0.8)
    }
    body.line(xm, ridge, -hz, xm, ridge, hz, r, 0.9)
    // door and window on the gable facing the start spot
    const dw = 0.16 * R
    body.tube([xm - dw, 0, hz, xm - dw, 0.42 * R, hz, xm + dw, 0.42 * R, hz, xm + dw, 0, hz], false, r * 0.6, 0.5)
    body.tube([xm - dw, 0.62 * R, hz, xm - dw, 0.82 * R, hz, xm + dw, 0.82 * R, hz, xm + dw, 0.62 * R, hz], true, r * 0.6, 0.5)
    // faint walls and roof: the silhouette that fills with water
    body.membrane([hx0, 0, hz, hx1, 0, hz, hx1, hh, hz, xm, ridge, hz, hx0, hh, hz], 0, 0, 1, 0.6, false)
    body.membrane([hx0, 0, -hz, hx1, 0, -hz, hx1, hh, -hz, xm, ridge, -hz, hx0, hh, -hz], 0, 0, -1, 0.3, false)
    body.membrane([hx0, 0, -hz, hx0, 0, hz, hx0, hh, hz, hx0, hh, -hz], -1, 0, 0, 0.3, false)
    body.membrane([hx1, 0, -hz, hx1, 0, hz, hx1, hh, hz, hx1, hh, -hz], 1, 0, 0, 0.3, false)
    body.membrane([hx0, hh, -hz, hx0, hh, hz, xm, ridge, hz, xm, ridge, -hz], -0.6, 1, 0, 0.4, false)
    body.membrane([hx1, hh, -hz, hx1, hh, hz, xm, ridge, hz, xm, ridge, -hz], 0.6, 1, 0, 0.4, false)
  }
  if (extra) extra(body, R, axleY, r)
  const top = Math.max(body.maxY(), wheel.maxY())
  body.normaliseHeight(top)
  wheel.normaliseHeight(top)
  wheel.shift(0, -axleY, 0)
  const ringR = 1.45 * R
  const ring = new Geo()
  ring.ring(0, 0, ringR * 0.5, ringR, 0.3 * s, 48)
  return {body: body, moving: wheel, pivotY: axleY, ring: ring, top: top, ringX: 0, ringZ: 0, ringR: ringR}
}

/**
 * Stone bridge (illustrative reconstruction: one semicircular arch with voussoirs, spandrel walls, a road
 * with low parapets and ramps down to the street). Span 20 cm at scale 1 along local X; the water flows
 * along local Z under the arch.
 */
export function buildBridge(s: number, lw: number): StructureGeo {
  const L = 20 * s
  const a = 5.2 * s // arch radius
  const spring = 0.6 * s // springline
  const ext = a + 1.1 * s // extrados
  const pier = a + 1.6 * s // outer face of the abutments
  const deck = 7.4 * s
  const par = 1.6 * s // parapet height
  const end = 1.2 * s // road height at the ends
  const D = 6 * s // width across (local z)
  const r = lw * s
  const body = new Geo()
  for (const z of [-D / 2, D / 2]) {
    const nz = z > 0 ? 1 : -1
    body.tube(arc(0, spring, z, a, Math.PI, 0, 18), false, r * 1.1, 1) // intrados
    body.tube(arc(0, spring, z, ext, Math.PI, 0, 18), false, r * 0.9, 0.8) // extrados
    for (let k = 1; k < 10; k++) {
      const an = Math.PI - (k / 10) * Math.PI
      const c = Math.cos(an)
      const sn = Math.sin(an)
      body.line(c * a, spring + sn * a, z, c * ext, spring + sn * ext, z, r * 0.55, 0.3) // voussoir joints
    }
    // road and parapet
    body.tube([-L / 2, end, z, -pier, deck, z, pier, deck, z, L / 2, end, z], false, r, 0.8)
    body.tube([-L / 2 + 0.4 * s, end + par, z, -pier, deck + par, z, pier, deck + par, z, L / 2 - 0.4 * s, end + par, z], false, r * 0.8, 0.6)
    for (const x of [-L / 2 + 0.4 * s, -pier, pier, L / 2 - 0.4 * s]) {
      const y0 = Math.abs(x) >= pier + 0.01 ? end : deck
      body.line(x, y0, z, x, y0 + par, z, r * 0.7, 0.4)
    }
    // abutments: the arch springs from them at the water
    for (const sx of [-1, 1]) {
      body.line(sx * a, 0, z, sx * a, spring, z, r, 0.9)
      body.line(sx * pier, 0, z, sx * pier, deck, z, r, 0.7)
    }
    // spandrel wall: faint, between the extrados and the road, plus the abutment faces
    for (let k = 0; k < 18; k++) {
      const a0 = Math.PI - (k / 18) * Math.PI
      const a1 = Math.PI - ((k + 1) / 18) * Math.PI
      const xa = Math.cos(a0) * ext
      const xb = Math.cos(a1) * ext
      body.membrane([xa, spring + Math.sin(a0) * ext, z, xb, spring + Math.sin(a1) * ext, z, xb, deck, z, xa, deck, z], 0, 0, nz, 0.45, false)
    }
    for (const sx of [-1, 1]) {
      body.membrane([sx * ext, 0, z, sx * pier, 0, z, sx * pier, deck, z, sx * ext, deck, z], 0, 0, nz, 0.45, false)
      body.membrane([sx * a, 0, z, sx * ext, 0, z, sx * ext, spring, z, sx * a, spring, z], 0, 0, nz, 0.45, false)
    }
    body.membrane([-pier, deck, z, pier, deck, z, pier, deck + par, z, -pier, deck + par, z], 0, 0, nz, 0.25, false)
  }
  // across the width: where the two faces meet
  for (const sx of [-1, 1]) {
    body.line(sx * a, spring, -D / 2, sx * a, spring, D / 2, r * 0.8, 0.6)
    body.line(sx * pier, deck, -D / 2, sx * pier, deck, D / 2, r * 0.8, 0.5)
    body.line(sx * (L / 2), end, -D / 2, sx * (L / 2), end, D / 2, r * 0.8, 0.5)
    // foundations: a footing around each abutment, first to appear
    const f0 = sx * (a - 0.5 * s)
    const f1 = sx * (pier + 0.9 * s)
    const fz = D / 2 + 0.9 * s
    body.tube([f0, 0.15 * s, -fz, f1, 0.15 * s, -fz, f1, 0.15 * s, fz, f0, 0.15 * s, fz], true, r * 0.9, 0.7)
  }
  body.line(0, spring + a, -D / 2, 0, spring + a, D / 2, r * 0.9, 1) // keystone line: the two sides connect here
  // soffit of the arch, faint, facing the water under it
  for (let k = 0; k < 18; k++) {
    const a0 = Math.PI - (k / 18) * Math.PI
    const a1 = Math.PI - ((k + 1) / 18) * Math.PI
    const am = (a0 + a1) / 2
    body.membrane(
      [Math.cos(a0) * a, spring + Math.sin(a0) * a, -D / 2, Math.cos(a1) * a, spring + Math.sin(a1) * a, -D / 2, Math.cos(a1) * a, spring + Math.sin(a1) * a, D / 2, Math.cos(a0) * a, spring + Math.sin(a0) * a, D / 2],
      -Math.cos(am),
      -Math.sin(am),
      0,
      0.3,
      false,
    )
  }
  // the water under the arch, flowing along local Z (shown once complete)
  body.floorStrip(-a + 0.4 * s, a - 0.4 * s, -D / 2 - 7 * s, D / 2 + 7 * s, 0.3 * s, 20, KIND_FLOW, true)
  const top = body.maxY()
  body.normaliseHeight(top)
  const ringR = 0.62 * L
  const ring = new Geo()
  ring.ring(0, 0, ringR * 0.5, ringR, 0.3 * s, 48)
  return {body: body, moving: null, pivotY: 0, ring: ring, top: top, ringX: 0, ringZ: 0, ringR: ringR}
}

// ---------- landmarks: illustrative line drawings, local +Z = the front (turned to the viewer) ----------

/** Receiving ring of radius r on the floor (the pour spot). */
export function makeRing(r: number, y: number): Geo {
  const g = new Geo()
  g.ring(0, 0, r * 0.5, r, y, 40)
  return g
}

function finish(body: Geo, ringR: number, s: number): StructureGeo {
  const top = body.maxY()
  body.normaliseHeight(top)
  return {body: body, moving: null, pivotY: 0, ring: makeRing(ringR, 0.3 * s), top: top, ringX: 0, ringZ: 0, ringR: ringR}
}

/** Box edges (front face brightest) and, if skin > 0, faint walls. */
function box(g: Geo, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, r: number, w: number, skin: number) {
  g.tube([x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], true, r, w)
  g.tube([x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0], true, r * 0.8, w * 0.6)
  for (const x of [x0, x1]) {
    g.line(x, y0, z0, x, y0, z1, r * 0.8, w * 0.6)
    g.line(x, y1, z0, x, y1, z1, r * 0.8, w * 0.6)
  }
  if (skin > 0) {
    g.membrane([x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], 0, 0, 1, skin, false)
    g.membrane([x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0], -1, 0, 0, skin * 0.6, false)
    g.membrane([x1, y0, z0, x1, y0, z1, x1, y1, z1, x1, y1, z0], 1, 0, 0, skin * 0.6, false)
    g.membrane([x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0], 0, 0, -1, skin * 0.5, false)
  }
}

/** Pointed (equilateral) arch on the plane z: jambs from y0, springing at ys, width w. Flat xyz. */
function pointed(cx: number, y0: number, ys: number, z: number, w: number, segs: number): number[] {
  const h = w / 2
  const p: number[] = [cx - h, y0, z]
  const l = arc(cx + h, ys, z, w, Math.PI, (2 * Math.PI) / 3, segs)
  const r = arc(cx - h, ys, z, w, Math.PI / 3, 0, segs)
  for (let k = 0; k < l.length; k++) p.push(l[k])
  for (let k = 3; k < r.length; k++) p.push(r[k])
  p.push(cx + h, y0, z)
  return p
}

/** Round arch on the plane z: jambs from y0, springing at ys, width w. Flat xyz. */
function round(cx: number, y0: number, ys: number, z: number, w: number, segs: number): number[] {
  const p: number[] = [cx - w / 2, y0, z]
  const a = arc(cx, ys, z, w / 2, Math.PI, 0, segs)
  for (let k = 0; k < a.length; k++) p.push(a[k])
  p.push(cx + w / 2, y0, z)
  return p
}

/** Closed loop of n points around (cx, cy, cz): in the x-y plane (vertical) or the x-z plane (flat). */
function loop(cx: number, cy: number, cz: number, rx: number, ry: number, n: number, flat: boolean): number[] {
  const p: number[] = []
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2
    if (flat) p.push(cx + Math.cos(a) * rx, cy, cz + Math.sin(a) * ry)
    else p.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, cz)
  }
  return p
}

/**
 * Manneken Pis (illustrative): the small bronze boy on a pedestal in a round-topped niche, above a half-round
 * basin, with the arc of water he is known for. About 12 cm tall at scale 1 (sizes far above map scale).
 */
export function buildFountain(s: number, lw: number): StructureGeo {
  const r = lw * s
  const b = new Geo()
  const R = 4 * s
  const hB = 1.6 * s
  const rim = (y: number): number[] => {
    const p: number[] = []
    for (let k = 0; k <= 16; k++) {
      const a = (Math.PI * k) / 16
      p.push(Math.cos(a) * R, y, Math.sin(a) * R * 0.8)
    }
    return p
  }
  b.tube(rim(hB), false, r, 0.9)
  b.tube(rim(0.15 * s), false, r * 0.8, 0.6)
  b.line(-R, hB, 0, R, hB, 0, r * 0.7, 0.5)
  for (let k = 0; k <= 4; k++) {
    const a = (Math.PI * k) / 4
    b.line(Math.cos(a) * R, 0, Math.sin(a) * R * 0.8, Math.cos(a) * R, hB, Math.sin(a) * R * 0.8, r * 0.7, 0.5)
  }
  // the niche behind: a wall with a round top
  const nw = 3 * s
  const ns = 9 * s
  const zw = -0.8 * s
  b.tube(round(0, 0, ns, zw, nw * 2, 12), false, r * 0.8, 0.7)
  b.membrane([-nw, 0, zw, nw, 0, zw].concat(arc(0, ns, zw, nw, 0, Math.PI, 8)), 0, 0, 1, 0.35, false)
  // pedestal with a cap
  const y0 = 7.2 * s
  box(b, -0.9 * s, 0.9 * s, hB, y0, -0.9 * s, 0.9 * s, r * 0.8, 0.8, 0.4)
  b.tube(loop(0, y0, 0, 1.25 * s, 1.25 * s, 8, true), true, r * 0.7, 0.7)
  // the boy
  const f = r * 0.6
  b.line(-0.4 * s, y0, 0.1 * s, -0.12 * s, y0 + 1.7 * s, 0, f, 0.8)
  b.line(0.4 * s, y0, 0.1 * s, 0.12 * s, y0 + 1.7 * s, 0, f, 0.8)
  b.line(0, y0 + 1.7 * s, 0, -0.1 * s, y0 + 3.2 * s, -0.1 * s, f, 0.9)
  b.line(-0.05 * s, y0 + 2.9 * s, 0, -0.8 * s, y0 + 2.2 * s, 0.2 * s, f, 0.7)
  b.line(-0.05 * s, y0 + 2.9 * s, 0, 0.75 * s, y0 + 2.3 * s, 0.15 * s, f, 0.7)
  b.tube(loop(-0.12 * s, y0 + 3.75 * s, -0.1 * s, 0.5 * s, 0.55 * s, 10, false), true, f, 0.9)
  // the stream of water, from the boy down into the basin
  const w: number[] = []
  for (let k = 0; k <= 12; k++) {
    const t = k / 12
    w.push(0, y0 + 1.5 * s + (1.2 * s * t - (y0 + 1.5 * s - hB - 0.1 * s + 1.2 * s) * t * t), 0.3 * s + 2.6 * s * t)
  }
  b.tube(w, false, r * 0.7, 1)
  return finish(b, 5.5 * s, s)
}

/**
 * Cathedral of St Michael and St Gudula (illustrative): the west front with its two flat-topped towers,
 * portals, the great window and gable, and the nave behind. About 23 cm tall at scale 1.
 */
export function buildCathedral(s: number, lw: number): StructureGeo {
  const r = lw * s
  const b = new Geo()
  const T = 3.6 * s
  const W = 6 * s
  const Ht = 22 * s
  const Hc = 14 * s
  const zf = 1.5 * s
  const zb = -2 * s
  for (const sx of [-1, 1]) {
    const x0 = sx < 0 ? -W : W - T
    const x1 = x0 + T
    const cx = (x0 + x1) / 2
    box(b, x0, x1, 0, Ht, zb, zf, r, 0.9, 0.45)
    for (const y of [7 * s, 14 * s]) b.line(x0, y, zf, x1, y, zf, r * 0.7, 0.5)
    b.tube(pointed(cx - 0.7 * s, 15 * s, 18.5 * s, zf, 1 * s, 5), false, r * 0.6, 0.6)
    b.tube(pointed(cx + 0.7 * s, 15 * s, 18.5 * s, zf, 1 * s, 5), false, r * 0.6, 0.6)
    b.tube(pointed(cx, 8 * s, 11 * s, zf, 1.2 * s, 5), false, r * 0.6, 0.5)
    b.tube(pointed(cx, 0, 2.6 * s, zf, 1.6 * s, 6), false, r * 0.7, 0.7)
    // flat top and its parapet
    const e = 0.2 * s
    const yp = Ht + 0.8 * s
    b.tube([x0 - e, yp, zb - e, x1 + e, yp, zb - e, x1 + e, yp, zf + e, x0 - e, yp, zf + e], true, r * 0.7, 0.7)
    for (const x of [x0, x1]) for (const z of [zb, zf]) b.line(x, Ht, z, x, yp, z, r * 0.6, 0.6)
  }
  // centre: wall, gable, great west window, main portal
  const c0 = -W + T
  const c1 = W - T
  const zc = 1 * s
  const ga = Hc + 3.5 * s
  b.tube([c0, Hc, zc, 0, ga, zc, c1, Hc, zc], false, r, 0.9)
  b.line(c0, Hc, zc, c1, Hc, zc, r * 0.8, 0.6)
  b.membrane([c0, 0, zc, c1, 0, zc, c1, Hc, zc, 0, ga, zc, c0, Hc, zc], 0, 0, 1, 0.5, false)
  b.tube(pointed(0, 6.5 * s, 9.5 * s, zc + 0.05 * s, 2.8 * s, 7), false, r * 0.8, 0.8)
  b.tube(loop(0, 11.3 * s, zc + 0.05 * s, 0.6 * s, 0.6 * s, 10, false), true, r * 0.6, 0.7)
  b.tube(pointed(0, 0, 3 * s, zc + 0.05 * s, 2.2 * s, 7), false, r * 0.9, 0.9)
  // the nave behind: walls with buttresses, the roof
  const nx = 3 * s
  const z0 = -14 * s
  const Hn = 10 * s
  const Hr = 14 * s
  b.tube([-nx, 0, z0, -nx, Hn, z0, nx, Hn, z0, nx, 0, z0], false, r * 0.8, 0.5)
  for (const x of [-nx, nx]) {
    b.line(x, Hn, z0, x, Hn, zb, r * 0.8, 0.6)
    b.line(x, 0, z0, x, 0, zb, r * 0.6, 0.4)
    for (let k = 1; k < 4; k++) {
      const z = z0 + ((zb - z0) * k) / 4
      b.line(x, 0, z, x, Hn, z, r * 0.6, 0.5)
    }
    b.membrane([x, 0, z0, x, 0, zb, x, Hn, zb, x, Hn, z0], x < 0 ? -1 : 1, 0, 0, 0.3, false)
    b.membrane([x, Hn, z0, x, Hn, zb, 0, Hr, zb, 0, Hr, z0], x < 0 ? -1 : 1, 1, 0, 0.3, false)
  }
  b.line(0, Hr, z0, 0, Hr, zb, r * 0.8, 0.7)
  b.line(-nx, Hn, z0, 0, Hr, z0, r * 0.7, 0.6)
  b.line(nx, Hn, z0, 0, Hr, z0, r * 0.7, 0.6)
  return finish(b, 8 * s, s)
}

/**
 * Brussels Town Hall on the Grand-Place (illustrative): a long Gothic front over an arcade, two rows of
 * windows, the steep roof and the tall tower with its spire. About 28 cm tall at scale 1.
 */
export function buildTownHall(s: number, lw: number): StructureGeo {
  const r = lw * s
  const b = new Geo()
  const W = 8 * s
  const zf = 1.5 * s
  const zb = -2.5 * s
  const Hw = 9 * s
  const Hr = 13 * s
  const zr = -0.5 * s
  box(b, -W, W, 0, Hw, zb, zf, r, 0.8, 0.4)
  const n = 7
  for (let i = 0; i < n; i++) {
    if (i === 3) continue
    const x = -W + ((i + 0.5) * 2 * W) / n
    b.tube(pointed(x, 0, 1.6 * s, zf, 1.6 * s, 5), false, r * 0.7, 0.7)
    for (const y of [4 * s, 6.4 * s]) {
      const h = 0.4 * s
      b.tube([x - h, y, zf, x + h, y, zf, x + h, y + 1.6 * s, zf, x - h, y + 1.6 * s, zf], true, r * 0.5, 0.5)
    }
  }
  // steep roof, gable ends
  b.line(-W, Hr, zr, W, Hr, zr, r * 0.8, 0.7)
  for (const x of [-W, W]) b.tube([x, Hw, zf, x, Hr, zr, x, Hw, zb], false, r * 0.7, 0.6)
  b.membrane([-W, Hw, zf, W, Hw, zf, W, Hr, zr, -W, Hr, zr], 0, 1, 1, 0.3, false)
  // tower and spire
  const t = 1.3 * s
  const tz0 = -1.2 * s
  const tz1 = zf + 0.4 * s
  const Ht = 17 * s
  const tc = (tz0 + tz1) / 2
  box(b, -t, t, 0, Ht, tz0, tz1, r, 1, 0.45)
  b.tube(pointed(0, 0, 2 * s, tz1, 1.6 * s, 6), false, r * 0.8, 0.8)
  b.tube(pointed(0, 10 * s, 12.5 * s, tz1, 1.2 * s, 5), false, r * 0.6, 0.6)
  b.tube(pointed(0, 13.5 * s, 15.5 * s, tz1, 1 * s, 5), false, r * 0.6, 0.6)
  const apex = 28 * s
  for (const x of [-t, t]) for (const z of [tz0, tz1]) b.line(x, Ht, z, 0, apex, tc, r * 0.7, 0.8)
  for (const [y, k] of [
    [Ht + 3.5 * s, 0.7],
    [Ht + 7 * s, 0.4],
  ]) {
    const h = t * k
    b.tube([-h, y, tc - h, h, y, tc - h, h, y, tc + h, -h, y, tc + h], true, r * 0.5, 0.6)
  }
  return finish(b, 9 * s, s)
}

/**
 * The Bourse (illustrative): the stock exchange built in 1873 over the vaulted Senne. Steps, a portico of
 * six columns, entablature and pediment, the hall behind and its dome. About 11 cm tall at scale 1.
 */
export function buildBourse(s: number, lw: number): StructureGeo {
  const r = lw * s
  const b = new Geo()
  for (let k = 0; k < 3; k++) {
    const y = (k + 1) * 0.4 * s
    const z = 3 * s - k * 0.4 * s
    b.line(-4.4 * s, y, z, 4.4 * s, y, z, r * 0.7, 0.6)
  }
  box(b, -5 * s, 5 * s, 1.2 * s, 8 * s, -4 * s, 1.2 * s, r * 0.8, 0.6, 0.35)
  for (let i = 0; i < 6; i++) {
    const x = (-3.75 + 1.5 * i) * s
    b.line(x, 1.2 * s, 2 * s, x, 7 * s, 2 * s, r, 0.9)
    b.line(x - 0.35 * s, 7 * s, 2 * s, x + 0.35 * s, 7 * s, 2 * s, r * 0.6, 0.6)
  }
  const ze = 2.2 * s
  b.tube([-4.6 * s, 7 * s, ze, 4.6 * s, 7 * s, ze, 4.6 * s, 8 * s, ze, -4.6 * s, 8 * s, ze], true, r * 0.8, 0.8)
  b.tube([-4.8 * s, 8 * s, ze, 0, 10.4 * s, ze, 4.8 * s, 8 * s, ze], false, r * 0.9, 0.9)
  b.membrane([-4.8 * s, 8 * s, ze, 4.8 * s, 8 * s, ze, 0, 10.4 * s, ze], 0, 0, 1, 0.45, false)
  b.line(0, 10.4 * s, ze, 0, 10.4 * s, -1 * s, r * 0.7, 0.6)
  // dome over the hall
  const dz = -1.6 * s
  const dr = 2.6 * s
  b.tube(loop(0, 8.4 * s, dz, dr, dr, 16, true), true, r * 0.7, 0.6)
  b.tube(arc(0, 8.4 * s, dz, dr, 0, Math.PI, 10), false, r * 0.7, 0.7)
  const m: number[] = []
  for (let k = 0; k <= 10; k++) {
    const a = (Math.PI * k) / 10
    m.push(0, 8.4 * s + Math.sin(a) * dr, dz + Math.cos(a) * dr)
  }
  b.tube(m, false, r * 0.7, 0.6)
  b.line(0, 8.4 * s + dr, dz, 0, 8.4 * s + dr + 0.8 * s, dz, r * 0.6, 0.7)
  return finish(b, 6 * s, s)
}

/**
 * The Grande Ecluse (illustrative): the sluice house where the main arm of the Senne entered the town
 * through the second wall; water passes along local Z under two arches, each closed by a gate that a hand
 * wheel raises. About 10 cm tall at scale 1.
 */
export function buildSluice(s: number, lw: number): StructureGeo {
  const r = lw * s
  const b = new Geo()
  const W = 4 * s
  const D = 2 * s
  const Hw = 7 * s
  const Hr = 10 * s
  box(b, -W, W, 0, Hw, -D, D, r, 0.8, 0.4)
  b.tube([-W, Hw, D, 0, Hr, D, W, Hw, D], false, r * 0.9, 0.8)
  b.tube([-W, Hw, -D, 0, Hr, -D, W, Hw, -D], false, r * 0.7, 0.5)
  b.line(0, Hr, -D, 0, Hr, D, r * 0.8, 0.7)
  b.membrane([-W, Hw, D, W, Hw, D, 0, Hr, D], 0, 0, 1, 0.4, false)
  for (const cx of [-2 * s, 2 * s]) {
    for (const z of [D + 0.05 * s, -D - 0.05 * s]) b.tube(round(cx, 0, 1.4 * s, z, 2.6 * s, 10), false, r * 0.8, z > 0 ? 0.9 : 0.5)
    // the gate in its rails, half raised, and the hand wheel that lifts it
    const zg = D + 0.25 * s
    for (const x of [cx - 1.3 * s, cx + 1.3 * s]) b.line(x, 0, zg, x, 4.6 * s, zg, r * 0.6, 0.6)
    b.tube([cx - 1.2 * s, 1 * s, zg, cx + 1.2 * s, 1 * s, zg, cx + 1.2 * s, 2.4 * s, zg, cx - 1.2 * s, 2.4 * s, zg], true, r * 0.6, 0.8)
    b.membrane([cx - 1.2 * s, 1 * s, zg, cx + 1.2 * s, 1 * s, zg, cx + 1.2 * s, 2.4 * s, zg, cx - 1.2 * s, 2.4 * s, zg], 0, 0, 1, 0.5, false)
    b.line(cx - 1.5 * s, 4.6 * s, zg, cx + 1.5 * s, 4.6 * s, zg, r * 0.6, 0.6)
    b.line(cx, 2.4 * s, zg, cx, 5.3 * s, zg, r * 0.5, 0.6)
    b.tube(loop(cx, 5.3 * s, zg + 0.1 * s, 0.6 * s, 0.6 * s, 10, false), true, r * 0.5, 0.8)
  }
  for (const x of [-2 * s, 2 * s]) {
    const h = 0.5 * s
    b.tube([x - h, 5.6 * s, D, x + h, 5.6 * s, D, x + h, 6.6 * s, D, x - h, 6.6 * s, D], true, r * 0.5, 0.5)
  }
  b.floorStrip(-3.3 * s, 3.3 * s, -D - 6 * s, D + 6 * s, 0.3 * s, 20, KIND_FLOW, true)
  return finish(b, 6 * s, s)
}

/**
 * The old port (illustrative): a stretch of stone quay with bollards and a moored river barge with a square
 * sail. The barge is the moving part: it rolls gently on the water once complete. About 12 cm tall at scale 1.
 */
export function buildPort(s: number, lw: number): StructureGeo {
  const r = lw * s
  const body = new Geo()
  const boat = new Geo()
  // the quay behind (local -Z), its coping and two bollards
  const qz0 = -6 * s
  const qz1 = -2.8 * s
  const qh = 2.2 * s
  box(body, -8 * s, 8 * s, 0, qh, qz0, qz1, r * 0.8, 0.7, 0.35)
  for (let k = 0; k < 5; k++) {
    const x = (-6 + 3 * k) * s
    body.line(x, 0, qz1, x, qh, qz1, r * 0.5, 0.4) // the quay wall's courses
  }
  const bol = [-5.5 * s, 5.5 * s]
  for (const x of bol) {
    body.line(x, qh, qz1 - 0.6 * s, x, qh + 0.9 * s, qz1 - 0.6 * s, r * 1.3, 0.8)
    body.tube(loop(x, qh + 0.9 * s, qz1 - 0.6 * s, 0.35 * s, 0.35 * s, 8, true), true, r * 0.6, 0.8)
  }
  // the basin's water (flows once complete)
  body.floorStrip(-8 * s, 8 * s, qz1 + 0.2 * s, 4 * s, 0.3 * s, 24, KIND_FLOW, false)
  // the barge, built in place around its waterline, pivoted afterwards
  const wl = 0.8 * s
  const L = 6.2 * s
  const B = 1.8 * s
  const yg = wl + 1.5 * s // gunwale
  const yb = wl - 0.3 * s // bottom
  boat.tube(loop(0, yg, 0, L, B, 28, true), true, r, 1)
  boat.tube(loop(0, yb, 0, L * 0.85, B * 0.6, 20, true), true, r * 0.8, 0.6)
  for (let k = -4; k <= 4; k++) {
    const x = k * 1.3 * s
    const zg = B * Math.sqrt(Math.max(0, 1 - (x / L) * (x / L)))
    const zb = 0.6 * B * Math.sqrt(Math.max(0, 1 - (x / (0.85 * L)) * (x / (0.85 * L))))
    boat.tube([x, yg, -zg, x, yb, -zb, x, yb, zb, x, yg, zg], false, r * 0.6, 0.5)
  }
  for (const sx of [-1, 1]) boat.line(sx * L, yg, 0, sx * (L + 0.4 * s), yg + 0.9 * s, 0, r * 0.8, 0.8)
  // faint hull sides
  for (const side of [1, -1]) {
    const p: number[] = []
    for (let k = 0; k <= 12; k++) {
      const x = -L + (2 * L * k) / 12
      p.push(x, yg, side * B * Math.sqrt(Math.max(0, 1 - (x / L) * (x / L))))
    }
    for (let k = 12; k >= 0; k--) {
      const x = -0.85 * L + (1.7 * L * k) / 12
      p.push(x, yb, side * 0.6 * B * Math.sqrt(Math.max(0, 1 - (x / (0.85 * L)) * (x / (0.85 * L)))))
    }
    boat.membrane(p, 0, 0, side, side > 0 ? 0.5 : 0.3, false)
  }
  // mast, yard, square sail, stays
  const mx = 0.8 * s
  const mt = wl + 11 * s
  boat.line(mx, yb, 0, mx, mt, 0, r, 1)
  boat.line(mx - 3.6 * s, wl + 10 * s, 0, mx + 3.6 * s, wl + 10 * s, 0, r * 0.8, 0.8)
  const sail = [mx - 3.3 * s, wl + 10 * s, 0, mx + 3.3 * s, wl + 10 * s, 0, mx + 3.8 * s, wl + 3.6 * s, 0, mx - 3.8 * s, wl + 3.6 * s, 0]
  boat.tube(sail, true, r * 0.6, 0.8)
  boat.membrane(sail, 0, 0, 1, 0.45, true)
  boat.line(mx, mt, 0, L + 0.4 * s, yg + 0.9 * s, 0, r * 0.4, 0.5)
  boat.line(mx, mt, 0, -L - 0.4 * s, yg + 0.9 * s, 0, r * 0.4, 0.5)
  // mooring lines from the bollards (static: the roll is small)
  body.tube([bol[0], qh + 0.6 * s, qz1 - 0.6 * s, -4.8 * s, wl + 0.6 * s, -1.8 * s, -4.2 * s, yg, -B * 0.7], false, r * 0.4, 0.5)
  body.tube([bol[1], qh + 0.6 * s, qz1 - 0.6 * s, 4.8 * s, wl + 0.6 * s, -1.8 * s, 4.2 * s, yg, -B * 0.7], false, r * 0.4, 0.5)
  const top = Math.max(body.maxY(), boat.maxY())
  body.normaliseHeight(top)
  boat.normaliseHeight(top)
  boat.shift(0, -wl, 0)
  const ringR = 8 * s
  return {body: body, moving: boat, pivotY: wl, ring: makeRing(ringR, 0.3 * s), top: top, ringX: 0, ringZ: 0, ringR: ringR, motion: "rock"}
}

/**
 * The Senne vaulted (illustrative): a cut-away length of the brick vault the river was put into in
 * 1867-1871, with the new boulevard laid on top and two street lamps. The river runs along local Z through
 * the tunnel (flows once complete). About 11.5 cm tall at scale 1.
 */
export function buildVault(s: number, lw: number): StructureGeo {
  const r = lw * s
  const b = new Geo()
  const hw = 3 * s
  const ys = 1.6 * s
  const Z = 6 * s
  for (const z of [-Z, -Z / 2, 0, Z / 2, Z]) b.tube(round(0, 0, ys, z, 2 * hw, 16), false, r * (z === Z ? 1 : 0.6), z === Z ? 1 : 0.5)
  // along the vault: base, springing, haunches, crown
  const angs = [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4, Math.PI]
  for (const a of angs) {
    const x = Math.cos(a) * hw
    const y = ys + Math.sin(a) * hw
    b.line(x, y, -Z, x, y, Z, r * 0.6, 0.5)
  }
  for (const x of [-hw, hw]) b.line(x, 0, -Z, x, 0, Z, r * 0.6, 0.4)
  // faint barrel
  for (let k = 0; k < 6; k++) {
    const a0 = (Math.PI * k) / 6
    const a1 = (Math.PI * (k + 1)) / 6
    const x0 = Math.cos(a0) * hw
    const y0 = ys + Math.sin(a0) * hw
    const x1 = Math.cos(a1) * hw
    const y1 = ys + Math.sin(a1) * hw
    const am = (a0 + a1) / 2
    b.membrane([x0, y0, Z, x1, y1, Z, x1, y1, -Z, x0, y0, -Z], Math.cos(am), Math.sin(am), 0, 0.22, false)
  }
  // the boulevard laid over it, a parapet on each side, two street lamps
  const d0 = ys + hw + 0.4 * s
  const d1 = d0 + 0.9 * s
  box(b, -7 * s, 7 * s, d0, d1, -Z, Z, r * 0.8, 0.7, 0.3)
  for (const x of [-7 * s, 7 * s]) {
    b.line(x, d1, -Z, x, d1 + 0.7 * s, -Z, r * 0.5, 0.5)
    b.line(x, d1, Z, x, d1 + 0.7 * s, Z, r * 0.5, 0.5)
    b.line(x, d1 + 0.7 * s, -Z, x, d1 + 0.7 * s, Z, r * 0.6, 0.6)
  }
  for (const x of [-5.5 * s, 5.5 * s]) {
    const z = Z - 1.2 * s
    b.line(x, d1, z, x, d1 + 5 * s, z, r * 0.8, 0.9)
    b.line(x, d1 + 5 * s, z, x * 0.9, d1 + 5 * s, z, r * 0.5, 0.6)
    b.tube(loop(x * 0.9, d1 + 4.6 * s, z, 0.4 * s, 0.4 * s, 8, false), true, r * 0.5, 1)
  }
  // the river in the tunnel, longer than the vault so it comes out at both ends
  b.floorStrip(-hw + 0.4 * s, hw - 0.4 * s, -Z - 3 * s, Z + 3 * s, 0.3 * s, 24, KIND_FLOW, true)
  return finish(b, 7 * s, s)
}

/**
 * Fish basins (illustrative): stone basins fed by a channel from the river, where fish were kept alive
 * until sold; a small open shed over the second basin. The fish are the moving part: they circle in the
 * first basin once complete. About 6 cm tall at scale 1.
 */
export function buildFishBasins(s: number, lw: number): StructureGeo {
  const r = lw * s
  const b = new Geo()
  const fish = new Geo()
  const wh = 1.4 * s
  const wy = 1.0 * s
  box(b, -3 * s, 3 * s, 0, wh, -2.5 * s, 2.5 * s, r * 0.8, 0.8, 0.35)
  box(b, 3.4 * s, 7.4 * s, 0, wh, -2 * s, 2 * s, r * 0.8, 0.7, 0.3)
  b.floorStrip(-2.8 * s, 2.8 * s, -2.3 * s, 2.3 * s, wy, 12, KIND_FLOW, false)
  b.floorStrip(3.6 * s, 7.2 * s, -1.8 * s, 1.8 * s, wy, 8, KIND_FLOW, false)
  // the feed channel from the river (local -X) and a sluice board between the basins
  b.floorStrip(-8 * s, -3 * s, -0.6 * s, 0.6 * s, 0.4 * s, 10, KIND_FLOW, false)
  for (const z of [-0.7 * s, 0.7 * s]) b.line(-8 * s, 0.6 * s, z, -3 * s, 0.6 * s, z, r * 0.6, 0.5)
  b.tube([3.2 * s, 0, -0.8 * s, 3.2 * s, 2.2 * s, -0.8 * s, 3.2 * s, 2.2 * s, 0.8 * s, 3.2 * s, 0, 0.8 * s], false, r * 0.6, 0.7)
  // open shed over the second basin
  const ph = 4 * s
  const rh = 5.6 * s
  for (const x of [3.4 * s, 7.4 * s]) for (const z of [-2 * s, 2 * s]) b.line(x, wh, z, x, ph, z, r * 0.7, 0.7)
  for (const z of [-2.3 * s, 2.3 * s]) b.line(3.2 * s, ph, z, 7.6 * s, ph, z, r * 0.7, 0.7)
  b.line(3.2 * s, rh, 0, 7.6 * s, rh, 0, r * 0.8, 0.9)
  for (const x of [3.2 * s, 7.6 * s]) b.tube([x, ph, -2.3 * s, x, rh, 0, x, ph, 2.3 * s], false, r * 0.7, 0.8)
  b.membrane([3.2 * s, ph, 2.3 * s, 7.6 * s, ph, 2.3 * s, 7.6 * s, rh, 0, 3.2 * s, rh, 0], 0, 0.8, 0.6, 0.4, false)
  b.membrane([7.6 * s, ph, -2.3 * s, 3.2 * s, ph, -2.3 * s, 3.2 * s, rh, 0, 7.6 * s, rh, 0], 0, 0.8, -0.6, 0.3, false)
  // five fish around the first basin's centre (the pivot), heading along their circle
  const shape = [0.55, 0, 0.15, 0.22, -0.35, 0.12, -0.65, 0.3, -0.55, 0, -0.65, -0.3, -0.35, -0.12, 0.15, -0.22]
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.3 * k
    const R = (k % 2 === 1 ? 1.2 : 1.85) * s
    const cx = R * Math.cos(a)
    const cz = R * Math.sin(a)
    const hx = -Math.sin(a)
    const hz = Math.cos(a)
    const p: number[] = []
    for (let q = 0; q < shape.length; q += 2) {
      const f = shape[q] * s
      const sd = shape[q + 1] * s
      p.push(cx + f * hx + sd * Math.cos(a), wy + 0.15 * s, cz + f * hz + sd * Math.sin(a))
    }
    fish.tube(p, true, r * 0.5, 1)
  }
  const top = Math.max(b.maxY(), fish.maxY())
  b.normaliseHeight(top)
  fish.normaliseHeight(top)
  const ringR = 5 * s
  return {body: b, moving: fish, pivotY: 0, ring: makeRing(ringR, 0.3 * s), top: top, ringX: 0, ringZ: 0, ringR: ringR, motion: "turn"}
}

/**
 * A fulling mill (illustrative): the waterwheel turns a shaft whose cams lift two trip hammers over a fulling
 * trough (local -X); behind it, tenter frames with cloth stretched to dry. The wheel turns once complete.
 */
export function buildFullingMill(s: number, lw: number): StructureGeo {
  return buildWatermill(s, lw, false, (b: Geo, R: number, axleY: number, r: number) => {
    // the shaft from the wheel's axle to the hammer frame
    b.line(0, axleY, 0, -2.3 * R, axleY, 0, r * 0.9, 0.8)
    // frame: two posts each side and a cross beam
    for (const z of [-0.4 * R, 0.4 * R]) {
      for (const x of [-2.3 * R, -1.5 * R]) b.line(x, 0, z, x, axleY + 0.25 * R, z, r * 0.8, 0.7)
      b.line(-2.4 * R, axleY + 0.25 * R, z, -1.4 * R, axleY + 0.25 * R, z, r * 0.7, 0.6)
    }
    // two hammers: helve from a pivot at the back post down to a head over the trough
    for (const z of [-0.18 * R, 0.18 * R]) {
      b.line(-2.25 * R, 0.75 * axleY, z, -1.55 * R, 0.5 * axleY, z, r * 0.8, 0.8)
      box(b, -1.7 * R, -1.4 * R, 0.5 * axleY - 0.35 * R, 0.5 * axleY, z - 0.08 * R, z + 0.08 * R, r * 0.6, 0.8, 0.4)
    }
    box(b, -1.85 * R, -1.25 * R, 0, 0.22 * R, -0.35 * R, 0.35 * R, r * 0.7, 0.7, 0.35)
    // tenter frames behind (local -Z): posts, two rails, the cloth stretched between them
    for (const z of [-0.95 * R, -1.35 * R]) {
      for (let k = 0; k <= 4; k++) {
        const x = -1.0 * R + 0.65 * R * k
        b.line(x, 0, z, x, 0.8 * R, z, r * 0.6, 0.5)
      }
      b.line(-1.0 * R, 0.72 * R, z, 1.6 * R, 0.72 * R, z, r * 0.6, 0.6)
      b.line(-1.0 * R, 0.22 * R, z, 1.6 * R, 0.22 * R, z, r * 0.6, 0.6)
      b.membrane([-0.95 * R, 0.24 * R, z, 1.55 * R, 0.24 * R, z, 1.55 * R, 0.7 * R, z, -0.95 * R, 0.7 * R, z], 0, 0, 1, 0.45, true)
    }
  })
}

export type BuildKind = "watermill" | "bridge" | "sluice" | "fountain" | "cathedral" | "townhall" | "bourse" | "port" | "vault" | "fishbasins" | "fullingmill"

/** Build any structure kind at scale s. */
export function buildStructure(kind: BuildKind, s: number, lw: number, millHouse: boolean): StructureGeo {
  if (kind === "watermill") return buildWatermill(s, lw, millHouse)
  if (kind === "bridge") return buildBridge(s, lw)
  if (kind === "sluice") return buildSluice(s, lw)
  if (kind === "fountain") return buildFountain(s, lw)
  if (kind === "cathedral") return buildCathedral(s, lw)
  if (kind === "townhall") return buildTownHall(s, lw)
  if (kind === "port") return buildPort(s, lw)
  if (kind === "vault") return buildVault(s, lw)
  if (kind === "fishbasins") return buildFishBasins(s, lw)
  if (kind === "fullingmill") return buildFullingMill(s, lw)
  return buildBourse(s, lw)
}
