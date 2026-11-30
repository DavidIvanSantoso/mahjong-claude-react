import { HZ } from './config'
import { Match, type GameEvent, type Meteor, type Result, type RosterEntry, type Trap } from './match'
import type { Body } from './sim'
import type { World } from './world'

/** Yang dibutuhkan layar permainan untuk menggambar satu frame, dari mana pun asalnya (lokal, host, atau tamu). */
export interface PView {
  x: number
  y: number
  vx: number
  vy: number
  face: number
  ground: boolean
  alive: boolean
  held: number
  double: boolean
  speed: boolean
  shield: boolean
  invis: boolean
  stun: boolean
}
export interface Frame {
  world: World
  /** Langkah dunia (bisa negatif saat hitung mundur). */
  tick: number
  lava: number
  frozen: boolean
  players: PView[]
  traps: Trap[]
  meteors: Meteor[]
  /** Kejadian sejak frame sebelumnya. */
  events: GameEvent[]
  /** Input sudah dipakai minimal satu langkah (tombol sekali tekan boleh dilepas). */
  consumed: boolean
}

/** Sumber frame: dipanggil sekali per frame gambar dengan tombol pemain lokal. */
export type Sampler = (now: number, bits: number) => Frame | null

export function viewOf(b: Body): PView {
  return {
    x: b.x,
    y: b.y,
    vx: b.vx,
    vy: b.vy,
    face: b.face,
    ground: b.ground >= 0,
    alive: b.alive > 0,
    held: b.held,
    double: b.double > 0,
    speed: b.speed > 0,
    shield: b.shield > 0,
    invis: b.invis > 0,
    stun: b.stun > 0 || b.slip > 0,
  }
}

const FLAGS = ['ground', 'alive', 'double', 'speed', 'shield', 'invis', 'stun'] as const
const STRIDE = 7

/** Posisi semua pemain sebagai bilangan bulat, 7 angka per pemain. */
export function packViews(bodies: Body[]): number[] {
  return bodies.flatMap((b) => {
    const v = viewOf(b)
    return [Math.round(v.x * 10), Math.round(v.y * 10), Math.round(v.vx), Math.round(v.vy), v.face, FLAGS.reduce((sum, key, i) => sum | (v[key] ? 1 << i : 0), 0), v.held]
  })
}
export function unpackView(pos: number[], i: number): PView {
  const [x = 0, y = 0, vx = 0, vy = 0, face = 1, flags = 0, held = 0] = pos.slice(i * STRIDE, i * STRIDE + STRIDE)
  const flag = (k: number) => Boolean(flags & (1 << k))
  return { x: x / 10, y: y / 10, vx, vy, face, ground: flag(0), alive: flag(1), double: flag(2), speed: flag(3), shield: flag(4), invis: flag(5), stun: flag(6), held }
}

/** Penyangga posisi untuk interpolasi pemain jaringan. */
export class Interpolator {
  private snaps: { t: number; pos: number[] }[] = []
  constructor(private delay: number) {}
  push(t: number, pos: number[]) {
    this.snaps.push({ t, pos })
    if (this.snaps.length > 40) this.snaps.shift()
  }
  sample(t: number, player: number): PView | null {
    const snaps = this.snaps
    if (!snaps.length) return null
    const at = t - this.delay
    let i = snaps.length - 1
    while (i > 0 && snaps[i - 1].t > at) i--
    const b = unpackView(snaps[i].pos, player)
    if (i === 0 || at >= snaps[i].t) return b
    const a = unpackView(snaps[i - 1].pos, player)
    const k = Math.max(0, Math.min(1, (at - snaps[i - 1].t) / Math.max(1, snaps[i].t - snaps[i - 1].t)))
    return { ...b, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }
  }
}

/** Bermain di satu perangkat: pemain 0 = manusia, sisanya bot. */
export class LocalGame {
  readonly match: Match
  readonly goAt = performance.now() + 3500
  private startAt = this.goAt
  constructor(
    seed: number,
    readonly roster: RosterEntry[],
    private onResult: (result: Result) => void,
  ) {
    this.match = new Match(seed, roster)
  }

  sample: Sampler = (now, bits) => {
    const match = this.match
    const due = Math.floor(((now - this.startAt) / 1000) * HZ)
    // Tab yang sempat tidur: waktu yang terlewat tidak dikejar.
    if (due - match.tick > 20) this.startAt += ((due - match.tick - 1) * 1000) / HZ
    let consumed = false
    while (!match.result && match.tick < Math.floor(((now - this.startAt) / 1000) * HZ)) {
      if (match.bodies[0].alive) match.stepPlayer(0, bits)
      match.advance(0)
      consumed = true
      if (match.result) this.onResult(match.result)
    }
    return {
      world: match.world,
      tick: Math.min(match.tick, due < 0 ? due : match.tick),
      lava: match.lava,
      frozen: match.freeze > 0,
      players: match.bodies.map(viewOf),
      traps: match.traps,
      meteors: match.meteors,
      events: match.drain(),
      consumed,
    }
  }
}
