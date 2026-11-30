import { BODY, DISASTER, MOVE, P, POWER, SPIKE, STEP, WORLD_W } from './config'
import { clear, disasterAt, type Platform, type World } from './world'

/** Gerak satu pemain per langkah 1/60 detik. Dipakai host, prediksi tamu, dan bot (tanpa DOM, tanpa acak). */

export const LEFT = 1
export const RIGHT = 2
export const JUMP = 4
export const USE = 8

export const isBits = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 16

/** x = tengah, y = kaki. Semua angka, supaya mudah dikirim (lihat FIELDS). Timer dalam langkah. */
export interface Body {
  x: number
  y: number
  vx: number
  vy: number
  face: number
  /** Id platform tempat berdiri; −1 = di udara. */
  ground: number
  coyote: number
  buffer: number
  airUsed: number
  /** Sedang naik dari lompatan biasa (bisa dipotong dengan melepas tombol). */
  jumping: number
  prev: number
  held: number
  double: number
  speed: number
  shield: number
  invis: number
  stun: number
  /** Meluncur tanpa kendali (kulit pisang, kait). */
  slip: number
  /** Kebal duri sebentar setelah kena. */
  hurt: number
  alive: number
}
const FIELDS = ['x', 'y', 'vx', 'vy', 'face', 'ground', 'coyote', 'buffer', 'airUsed', 'jumping', 'prev', 'held', 'double', 'speed', 'shield', 'invis', 'stun', 'slip', 'hurt', 'alive'] as const
const TIMERS = ['double', 'speed', 'shield', 'invis', 'stun', 'slip', 'hurt', 'coyote', 'buffer'] as const

export const packBody = (b: Body): number[] => FIELDS.map((key) => Math.round(b[key] * 1000) / 1000)
export function unpackBody(data: unknown): Body | null {
  if (!Array.isArray(data) || data.length !== FIELDS.length || !data.every((n) => Number.isFinite(n))) return null
  return Object.fromEntries(FIELDS.map((key, i) => [key, data[i]])) as unknown as Body
}

export function spawnBody(index: number, count: number): Body {
  const x = WORLD_W / 2 + (index - (count - 1) / 2) * 110
  return { x, y: 0, vx: 0, vy: 0, face: 1, ground: 0, coyote: 0, buffer: 0, airUsed: 0, jumping: 0, prev: 0, held: 0, double: 0, speed: 0, shield: 0, invis: 0, stun: 0, slip: 0, hurt: 0, alive: 1 }
}

export interface StepHooks {
  touch?: (platform: Platform, tick: number) => void
  /** Power-up dipakai; efek ke pemain lain / dunia dijalankan host. */
  use?: (power: number) => void
  /** Terkena duri; true = ditahan perisai. */
  spike?: (blocked: boolean) => void
}

const approach = (value: number, target: number, amount: number) => (value < target ? Math.min(target, value + amount) : Math.max(target, value - amount))
const over = (b: Body, p: Platform) => Math.abs(b.x - p.x) < p.w / 2 + BODY.w / 2 - 4

/** Platform yang dikejar kait: yang paling tinggi dalam jangkauan, di atas pemain. */
export function hookTarget(world: World, b: Body, tick: number): Platform | null {
  let best: Platform | null = null
  let bestScore = -Infinity
  for (const p of world.near(b.y - POWER.hookRange, b.y - 60)) {
    const dx = Math.abs(p.x - b.x)
    if (p.y > b.y - 60 || p.y < b.y - POWER.hookRange || dx > POWER.hookRange) continue
    if (!world.solid(p, tick + 60) || world.touched.has(p.id)) continue
    const score = b.y - p.y - dx * 0.6 + (p.safe ? 40 : 0)
    if (score > bestScore) {
      bestScore = score
      best = p
    }
  }
  return best
}

/** Memakai power-up: efek ke diri sendiri langsung di sini (ikut diprediksi), sisanya lewat `hooks.use`. */
function usePower(world: World, b: Body, tick: number, hooks: StepHooks) {
  const power = b.held
  if (power === P.hook) {
    const target = hookTarget(world, b, tick)
    if (!target) return
    // Lintasan lempar: puncaknya 26 px di atas platform, mendarat tepat di tengahnya.
    const rise = b.y - target.y + 26
    const vy = Math.sqrt(2 * MOVE.gravity * rise)
    const time = vy / MOVE.gravity + Math.sqrt((2 * 26) / MOVE.gravity)
    b.vy = -vy
    b.vx = (clear(target).x - b.x) / time
    b.face = b.vx < 0 ? -1 : 1
    b.slip = Math.round(time * 60)
    b.ground = -1
    b.jumping = 0
    b.buffer = 0
  } else if (power === P.trap) {
    if (b.ground < 0) return
  } else if (power === P.leap) {
    b.vy = -POWER.leap
    b.ground = -1
    b.coyote = 0
    b.jumping = 0
    b.slip = 0
  } else if (power === P.double) b.double = POWER.double
  else if (power === P.speed) b.speed = POWER.speed
  else if (power === P.shield) b.shield = POWER.shield
  else if (power === P.invis) b.invis = POWER.invis
  b.held = 0
  hooks.use?.(power)
}

function checkSpikes(world: World, b: Body, p: Platform, tick: number, hooks: StepHooks) {
  if (!p.spike || b.hurt || world.spikes(p, tick) < 2) return
  const dx = b.x - p.x
  // Kaki harus benar-benar di atas duri (lebih sempit dari badan), supaya terasa adil.
  if (dx < p.spikeA - 4 || dx > p.spikeB + 4) return
  b.hurt = SPIKE.hurt
  if (b.shield) {
    b.shield = 0
    hooks.spike?.(true)
    return
  }
  b.vx = (dx < (p.spikeA + p.spikeB) / 2 ? -1 : 1) * SPIKE.side
  b.vy = -SPIKE.up
  b.ground = -1
  b.coyote = 0
  b.buffer = 0
  b.jumping = 0
  b.slip = 0
  b.stun = SPIKE.stun
  hooks.spike?.(false)
}

export function stepBody(world: World, b: Body, bits: number, tick: number, hooks: StepHooks = {}) {
  if (!b.alive) return
  const pressed = bits & ~b.prev
  b.prev = bits
  for (const key of TIMERS) if (b[key] > 0) b[key]--
  if (pressed & USE && b.held && !b.stun) usePower(world, b, tick, hooks)
  if (pressed & JUMP) b.buffer = MOVE.buffer

  // Berdiri: ikut platform (yang jatuh), atau lepas kalau platformnya hilang / terlewati.
  let floor = b.ground >= 0 ? world.get(b.ground) : undefined
  if (b.ground >= 0 && (!floor || !world.solid(floor, tick) || !over(b, floor))) {
    b.ground = -1
    b.coyote = MOVE.coyote
    floor = undefined
  }

  const free = !b.stun && !b.slip
  const dir = free ? (bits & RIGHT ? 1 : 0) - (bits & LEFT ? 1 : 0) : 0
  const max = MOVE.speed * (b.speed ? POWER.speedScale : 1)
  const ice = floor?.type === 'ice'
  if (dir) {
    b.face = dir
    const accel = floor ? (ice ? MOVE.iceAccel : MOVE.groundAccel) : MOVE.airAccel
    b.vx = approach(b.vx, dir * max, accel * STEP)
  } else if (!b.slip) b.vx = approach(b.vx, 0, (floor ? (ice ? MOVE.iceFriction : MOVE.friction) : MOVE.airAccel * 0.45) * STEP)

  if (b.buffer && free) {
    if (b.ground >= 0 || b.coyote) {
      b.vy = -MOVE.jump
      b.jumping = 1
      b.ground = -1
      b.coyote = 0
      b.buffer = 0
      floor = undefined
    } else if (b.double && !b.airUsed && pressed & JUMP) {
      b.vy = -MOVE.jump * 0.94
      b.jumping = 1
      b.airUsed = 1
      b.buffer = 0
    }
  }
  if (b.jumping && b.vy < 0 && !(bits & JUMP)) {
    b.vy *= MOVE.cut
    b.jumping = 0
  }
  if (b.vy >= 0) b.jumping = 0

  if (b.ground < 0) {
    b.vy = Math.min(MOVE.maxFall, b.vy + MOVE.gravity * STEP)
    const disaster = disasterAt(world.seed, tick)
    if (disaster?.active && disaster.kind === 'wind') b.vx += disaster.dir * DISASTER.wind * disaster.power * STEP
  }
  b.x += b.vx * STEP
  const edge = BODY.w / 2
  if (b.x < edge || b.x > WORLD_W - edge) {
    b.x = Math.max(edge, Math.min(WORLD_W - edge, b.x))
    b.vx = 0
  }
  if (floor && b.ground >= 0) {
    b.y = world.topAt(floor, tick)
    b.vy = 0
    checkSpikes(world, b, floor, tick, hooks)
    return
  }

  // Platform satu arah: bisa ditembus dari bawah, mendarat hanya saat turun.
  const before = b.y
  b.y += b.vy * STEP
  if (b.vy < 0) return
  for (const p of world.near(before - 30, b.y + 1)) {
    if (!over(b, p) || !world.solid(p, tick)) continue
    const top = world.topAt(p, tick)
    if (before > world.topAt(p, tick - 1) + 1 || b.y < top) continue
    b.y = top
    b.airUsed = 0
    b.slip = 0
    if ((p.type === 'crumbling' || p.type === 'falling') && !world.touched.has(p.id)) hooks.touch?.(p, tick)
    if (p.type === 'bouncy') {
      b.vy = -MOVE.bounce
      b.ground = -1
    } else {
      b.vy = 0
      b.ground = p.id
      checkSpikes(world, b, p, tick, hooks)
    }
    return
  }
}
