import { BOTS, P, POWER, type BotLevel } from './config'
import { hookTarget, JUMP, LEFT, RIGHT, USE, type Body } from './sim'
import { canReach, clear, type Platform, type World } from './world'

/** Lawan komputer: memilih platform terjangkau di atasnya, berjalan ke titik lompat, lalu mengarahkan diri di udara. */
export class Bot {
  private target: Platform | null = null
  private from = -2
  private wait = 0
  private aim = 0
  private clock = 0

  constructor(
    private level: BotLevel,
    private rand: () => number,
  ) {}

  think(world: World, b: Body, others: Body[], tick: number): number {
    let bits = 0
    this.clock++
    if (b.ground >= 0) {
      const floor = world.get(b.ground)
      if (!floor) return 0
      if (this.from !== b.ground || !this.target || this.clock > 130 || (this.aim && b.prev === 0)) this.plan(world, floor, b, tick)
      if (this.target) {
        const part = clear(floor)
        const margin = part.w / 2 - 8
        const spot = Math.max(part.x - margin, Math.min(part.x + margin, clear(this.target).x))
        // Di es harus mengerem lebih awal.
        const ahead = b.x + b.vx * (floor.type === 'ice' ? 0.35 : 0.06)
        if (Math.abs(spot - ahead) > 10) bits |= spot > ahead ? RIGHT : LEFT
        if (this.wait > 0) this.wait--
        else if (Math.abs(spot - b.x) < 20 && world.solid(this.target, tick + 45) && !(b.prev & JUMP)) bits |= JUMP
      }
    } else {
      // Baru terpantul platform pegas: cari pendaratan di atasnya.
      if (b.vy < -850) {
        const landings = world.near(b.y - 330, b.y - 60).filter((p) => p.type !== 'bouncy' && Math.abs(p.x - b.x) < 300 + p.w / 2 && world.solid(p, tick + 70) && !world.touched.has(p.id))
        const cost = (p: Platform) => Math.abs(p.x - b.x) - (p.safe ? 80 : 0) - (b.y - p.y) * 0.3
        const best = landings.sort((l, r) => cost(l) - cost(r))[0]
        if (best) this.target = best
        this.aim = 0
      }
      if (this.target) {
        const want = clear(this.target).x + this.aim
        const fly = b.x + b.vx * 0.12
        if (Math.abs(want - fly) > 8) bits |= want > fly ? RIGHT : LEFT
      }
      if (b.vy < 0) bits |= JUMP
      // Lompatan kedua kalau hampir gagal mendarat.
      else if (b.double && !b.airUsed && b.vy > 120 && this.target && b.y > this.target.y - 10 && !(b.prev & JUMP)) bits |= JUMP
    }
    if (b.held && !(b.prev & USE) && this.wantsPower(world, b, others, tick)) bits |= USE
    return bits
  }

  private plan(world: World, floor: Platform, b: Body, tick: number) {
    this.from = floor.id
    this.clock = 0
    const { react, miss } = BOTS[this.level]
    this.wait = Math.round(react[0] + this.rand() * (react[1] - react[0]))
    const fragile = floor.type === 'crumbling' || floor.type === 'falling'
    if (fragile) this.wait = Math.min(this.wait, 16)
    const index = floor.id >> 3
    // Di lantai awal (selebar dunia), jarak dihitung dari tempat berdiri.
    const here = floor.w > 600 ? { x: b.x, y: floor.y, w: 300 } : clear(floor)
    const usable = (p: Platform) =>
      p.id !== floor.id && canReach(here, clear(p)) && !world.touched.has(p.id) && world.solid(p, tick + this.wait + 50)
    const score = (p: Platform) =>
      (p.safe ? 60 : 0) + (p.item && !world.taken.has(p.id) && !b.held ? 70 : 0) + (p.type === 'bouncy' ? 40 : 0) - Math.abs(p.x - b.x) * 0.2 + this.rand() * 90
    const pick = (list: Platform[]) => list.map((p) => ({ p, s: score(p) })).sort((l, r) => r.s - l.s)[0]?.p ?? null
    const layer = (k: number) => world.layers[index + k]?.plats ?? []
    this.target = pick([...layer(1), ...layer(2)].filter(usable))
    // Jalan buntu: pindah ke rute aman di lapisan yang sama atau satu di bawahnya.
    if (!this.target) this.target = pick([...layer(0), ...layer(-1)].filter((p) => usable(p) && p.safe))
    this.aim = this.target && this.rand() < miss ? (this.rand() < 0.5 ? -1 : 1) * (this.target.w / 2 + 40) : 0
  }

  private wantsPower(world: World, b: Body, others: Body[], tick: number): boolean {
    if (this.rand() > BOTS[this.level].use) return false
    const near = (range: number) => others.some((o) => o.alive && o !== b && Math.hypot(o.x - b.x, o.y - b.y) < range)
    switch (b.held) {
      case P.hook:
        return b.ground >= 0 && hookTarget(world, b, tick) !== null
      case P.leap:
        return b.ground < 0 && b.vy > 200
      case P.shock:
        return near(POWER.shockRange * 0.8)
      case P.pull:
        return near(POWER.pullRange * 0.7)
      case P.trap:
        return b.ground >= 0
      default:
        return this.rand() < 0.3
    }
  }
}
