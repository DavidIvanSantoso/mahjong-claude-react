import { Bot } from './bot'
import { BODY, DISASTER, HZ, LAVA, LAYER, P, POWER, STEP, STOMP, WORLD_W, type BotLevel } from './config'
import { spawnBody, stepBody, type Body } from './sim'
import { disasterAt, random, World } from './world'

/**
 * Pertandingan yang berwenang (dijalankan host, atau lokal saat bermain sendiri): waktu, lava, power-up,
 * serangan, eliminasi, dan pemenang. Tidak mengenal jaringan; `drain()` memberi kejadian untuk dikirim/digambar.
 */

export interface RosterEntry {
  name: string
  hero: number
  /** Kursi lobi; −1 = bot. */
  seat: number
  bot?: BotLevel
}

/** Kejadian: [kode, ...angka]. Kode ada di EV. */
export type GameEvent = number[]
export const EV = { touch: 0, pick: 1, use: 2, out: 3, meteor: 4, trap: 5, trapGone: 6, hit: 7, block: 8, ink: 9 } as const
export const HIT = { shock: 0, pull: 1, trap: 2, meteor: 3, stomp: 4, spike: 5 } as const

export interface Trap {
  id: number
  platform: number
  /** Jarak dari tengah platform. */
  dx: number
}
export interface Meteor {
  x: number
  y: number
  /** Langkah saat mulai jatuh. */
  tick: number
}

export interface Standing {
  player: number
  /** Peringkat; pemain yang gugur bersamaan berbagi peringkat. */
  rank: number
  height: number
  ticks: number
  picks: number
  knocks: number
}
export interface Result {
  /** −1 = seri (atau bermain sendiri). */
  winner: number
  standings: Standing[]
  ticks: number
}

/** Ketinggian yang ditampilkan (meter). */
export const heightOf = (y: number) => Math.max(0, Math.round(-y / 10))

/** Ketinggian meteor pada langkah `tick`; null = masih peringatan. */
export function meteorY(m: Meteor, tick: number): number | null {
  return tick < m.tick ? null : m.y + ((tick - m.tick) / HZ) * DISASTER.meteorSpeed
}

export class Match {
  readonly world: World
  bodies: Body[]
  /** Langkah berikutnya yang ditunggu dari tiap pemain. */
  next: number[]
  tick = 0
  lava = LAVA.start
  lavaSpeed = 0
  freeze = 0
  traps: (Trap & { owner: number; born: number })[] = []
  meteors: Meteor[] = []
  result: Result | null = null
  private events: GameEvent[] = []
  private bots: (Bot | null)[]
  private outAt: number[]
  private best: number[]
  private picks: number[]
  private knocks: number[]
  /** Penyerang terakhir, untuk menghitung siapa yang menjatuhkan. */
  private lastHit: { by: number; tick: number }[]
  private stompAt: number[]
  private rand: () => number
  private trapId = 0

  constructor(
    readonly seed: number,
    readonly roster: RosterEntry[],
  ) {
    const n = roster.length
    this.world = new World(seed)
    this.rand = random(seed ^ 0x5bd1e995)
    this.bodies = roster.map((_, i) => spawnBody(i, n))
    this.next = roster.map(() => 0)
    this.bots = roster.map((entry, i) => (entry.bot ? new Bot(entry.bot, random(seed + i * 7919 + 13)) : null))
    this.outAt = roster.map(() => -1)
    this.best = roster.map(() => 0)
    this.picks = roster.map(() => 0)
    this.knocks = roster.map(() => 0)
    this.lastHit = roster.map(() => ({ by: -1, tick: -9999 }))
    this.stompAt = roster.map(() => -9999)
  }

  drain(): GameEvent[] {
    const out = this.events
    this.events = []
    return out
  }

  alive(): number[] {
    return this.bodies.flatMap((b, i) => (b.alive ? [i] : []))
  }

  /** Satu langkah input seorang pemain; urutannya dijaga pemanggil. */
  stepPlayer(i: number, bits: number) {
    const tick = this.next[i]++
    stepBody(this.world, this.bodies[i], bits, tick, {
      touch: (p, at) => {
        this.world.touched.set(p.id, at)
        this.events.push([EV.touch, p.id, at])
      },
      use: (power) => this.usePower(i, power),
      spike: (blocked) => this.events.push(blocked ? [EV.block, i] : [EV.hit, i, HIT.spike, -1]),
    })
  }

  /**
   * Satu langkah dunia. `lag` = pemain jaringan boleh tertinggal sebanyak ini sebelum digerakkan tanpa input
   * (supaya pemain yang koneksinya macet tidak melayang diam di udara).
   */
  advance(lag: number) {
    if (this.result) return
    const tick = this.tick++
    this.bodies.forEach((b, i) => {
      if (!b.alive) return
      const bot = this.bots[i]
      if (bot) this.stepPlayer(i, bot.think(this.world, b, this.bodies, tick))
      else while (tick - this.next[i] > lag) this.stepPlayer(i, 0)
    })
    this.stomps(tick)
    this.items()
    this.trapsAndMeteors(tick)
    this.moveLava(tick)
    this.eliminate(tick)
    this.world.ensure(Math.min(0, ...this.bodies.filter((b) => b.alive).map((b) => b.y)) - LAYER.ahead)
  }

  private moveLava(tick: number) {
    const seconds = tick / HZ
    let speed = 0
    for (const [from, value] of LAVA.speeds) if (seconds >= from) speed = value
    const last = LAVA.speeds[LAVA.speeds.length - 1]
    if (seconds > last[0]) speed += (seconds - last[0]) * LAVA.lateGain
    const living = this.bodies.filter((b) => b.alive)
    if (living.length) {
      // Dari pemain tengah (bukan yang tertinggi), supaya satu pemanjat cepat tidak menghukum semua orang.
      const heights = living.map((b) => b.y).sort((a, b) => a - b)
      const gap = this.lava - heights[Math.floor(heights.length / 2)]
      speed += Math.max(0, Math.min(LAVA.chaseMax, (gap - LAVA.chaseGap) * LAVA.chaseRate))
      speed += Math.max(0, Math.min(LAVA.rushMax, (gap - LAVA.rushGap) * LAVA.rushRate))
    }
    const disaster = disasterAt(this.seed, tick)
    if (disaster?.active && disaster.kind === 'surge') speed *= 1 + (LAVA.surge - 1) * disaster.power
    if (this.freeze > 0) {
      this.freeze--
      speed *= LAVA.freeze
    }
    this.lavaSpeed = speed
    this.lava -= speed * STEP
  }

  private items() {
    for (const [i, b] of this.bodies.entries()) {
      if (!b.alive || b.held) continue
      for (const p of this.world.near(b.y - 60, b.y + 60)) {
        if (!p.item || this.world.taken.has(p.id) || !this.world.solid(p, this.tick)) continue
        const top = this.world.topAt(p, this.tick)
        if (Math.abs(b.x - p.x) > POWER.pickup || Math.abs(b.y - BODY.h / 2 - (top - 24)) > POWER.pickup + 4) continue
        this.world.taken.add(p.id)
        b.held = p.item
        this.picks[i]++
        this.events.push([EV.pick, p.id, i, p.item])
        break
      }
    }
  }

  /** Serangan dari `by` (−1 = alam) ke `i`: false kalau ditahan perisai. */
  private strike(i: number, by: number, kind: number): boolean {
    const b = this.bodies[i]
    if (b.shield) {
      b.shield = 0
      this.events.push([EV.block, i])
      return false
    }
    if (by >= 0) this.lastHit[i] = { by, tick: this.tick }
    if (kind >= 0) this.events.push([EV.hit, i, kind, by])
    return true
  }

  private launch(b: Body, vx: number, vy: number) {
    b.vx = vx
    b.vy = vy
    b.ground = -1
    b.coyote = 0
    b.jumping = 0
    b.slip = 0
    b.stun = POWER.stun
  }

  private usePower(i: number, power: number) {
    const b = this.bodies[i]
    this.events.push([EV.use, i, power])
    const rivals = this.alive().filter((k) => k !== i)
    if (power === P.ink) {
      for (const k of rivals) if (this.strike(k, i, -1)) this.events.push([EV.ink, k])
    } else if (power === P.shock || power === P.pull) {
      const range = power === P.shock ? POWER.shockRange : POWER.pullRange
      for (const k of rivals) {
        const o = this.bodies[k]
        const dx = o.x - b.x
        const distance = Math.hypot(dx, o.y - b.y)
        if (distance > range || !this.strike(k, i, power === P.shock ? HIT.shock : HIT.pull)) continue
        if (power === P.shock) this.launch(o, (dx < 0 ? -1 : 1) * POWER.shockX * (1 - (distance / range) * 0.4), -POWER.shockY)
        else this.launch(o, -Math.sign(dx) * Math.min(POWER.pullX, Math.abs(dx) * 1.8), Math.max(-420, Math.min(260, (b.y - o.y) * 1.6)))
      }
    } else if (power === P.trap) {
      const p = this.world.get(b.ground)
      if (!p) return
      const trap = { id: ++this.trapId, platform: p.id, dx: Math.round(b.x - p.x), owner: i, born: this.tick }
      this.traps.push(trap)
      this.events.push([EV.trap, trap.id, trap.platform, trap.dx])
    } else if (power === P.freeze) this.freeze = POWER.freeze
  }

  private stomps(tick: number) {
    this.bodies.forEach((a, i) => {
      if (!a.alive || a.vy < 120 || a.stun || tick - this.stompAt[i] < STOMP.cooldown) return
      const k = this.bodies.findIndex((b, n) => n !== i && b.alive && Math.abs(a.x - b.x) < BODY.w && Math.abs(a.y - (b.y - BODY.h)) < 13 && a.vy > b.vy + 60)
      if (k < 0) return
      this.stompAt[i] = tick
      a.vy = -STOMP.bounce
      a.ground = -1
      a.jumping = 0
      a.airUsed = 0
      if (!this.strike(k, i, HIT.stomp)) return
      const b = this.bodies[k]
      b.stun = POWER.stun
      if (b.ground < 0) b.vy = Math.max(b.vy, 0) + STOMP.push
    })
  }

  private trapsAndMeteors(tick: number) {
    this.traps = this.traps.filter((trap) => {
      const p = this.world.get(trap.platform)
      const age = tick - trap.born
      let gone = !p || age > POWER.trapLife || !this.world.solid(p, tick)
      if (p && !gone && age > POWER.trapArm) {
        const k = this.bodies.findIndex((b, i) => b.alive && b.ground === p.id && Math.abs(b.x - p.x - trap.dx) < 18 && (i !== trap.owner || age > POWER.trapOwner))
        if (k >= 0) {
          gone = true
          const b = this.bodies[k]
          if (this.strike(k, k === trap.owner ? -1 : trap.owner, HIT.trap)) {
            b.vx = (b.vx < 0 || (b.vx === 0 && b.face < 0) ? -1 : 1) * POWER.slipSpeed
            b.slip = POWER.slip
          }
        }
      }
      if (gone) this.events.push([EV.trapGone, trap.id])
      return !gone
    })

    const disaster = disasterAt(this.seed, tick)
    if (disaster?.kind === 'meteor' && disaster.active && disaster.t < DISASTER.last - 0.8 && tick % Math.round((DISASTER.meteorEvery * HZ) / disaster.power) === 0) {
      // Meteor mengincar sekitar pemain hidup acak, bukan selalu tepat di atasnya.
      const living = this.alive()
      const aim = this.bodies[living[Math.floor(this.rand() * living.length)]]
      if (aim) {
        const x = Math.round(Math.max(30, Math.min(WORLD_W - 30, aim.x + (this.rand() - 0.5) * 360)))
        const y = Math.round(Math.min(...living.map((i) => this.bodies[i].y)) - 520)
        const meteor = { x, y, tick: tick + Math.round(DISASTER.meteorWarn * HZ) }
        this.meteors.push(meteor)
        this.events.push([EV.meteor, meteor.x, meteor.y, meteor.tick])
      }
    }
    this.meteors = this.meteors.filter((m) => {
      const y = meteorY(m, tick)
      if (y === null) return true
      for (const [i, b] of this.bodies.entries()) {
        if (!b.alive || Math.abs(b.x - m.x) > DISASTER.meteorR + BODY.w / 2 || Math.abs(b.y - BODY.h / 2 - y) > DISASTER.meteorR + BODY.h / 2) continue
        if (this.strike(i, -1, HIT.meteor)) this.launch(b, (b.x < m.x ? -1 : 1) * 300, 160)
        return false
      }
      return y < this.lava
    })
  }

  private eliminate(tick: number) {
    this.bodies.forEach((b, i) => {
      if (!b.alive) return
      this.best[i] = Math.min(this.best[i], b.y)
      if (b.y > this.lava + LAVA.forgive) this.out(i, tick)
    })
    this.settle()
  }

  private out(i: number, tick: number) {
    this.bodies[i].alive = 0
    this.outAt[i] = tick
    const hit = this.lastHit[i]
    const by = tick - hit.tick < HZ * 4 ? hit.by : -1
    if (by >= 0) this.knocks[by]++
    this.events.push([EV.out, i, by])
  }

  /** Pemain keluar/terputus: langsung dianggap gugur. */
  forfeit(i: number) {
    if (this.result || !this.bodies[i]?.alive) return
    this.out(i, this.tick)
    this.settle()
  }

  private settle() {
    if (this.result || this.alive().length > (this.roster.length > 1 ? 1 : 0)) return
    const key = (i: number) => (this.bodies[i].alive ? Infinity : this.outAt[i])
    const order = this.roster.map((_, i) => i).sort((a, b) => (key(a) === key(b) ? this.best[a] - this.best[b] : key(b) - key(a)))
    const standings = order.map((i) => ({
      player: i,
      rank: 1 + order.filter((k) => key(k) > key(i)).length,
      height: heightOf(this.best[i]),
      ticks: this.bodies[i].alive ? this.tick : this.outAt[i],
      picks: this.picks[i],
      knocks: this.knocks[i],
    }))
    const first = standings.filter((s) => s.rank === 1)
    this.result = { winner: first.length === 1 ? first[0].player : -1, standings, ticks: this.tick }
  }
}
