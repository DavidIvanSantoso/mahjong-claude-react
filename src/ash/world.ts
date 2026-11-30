import { DISASTER, hardness, HZ, LAYER, MIX, MOVE, PLATFORM, POWER, POWERS, SPIKE, WORLD_W, type DisasterKind, type PlatformType } from './config'

/**
 * Dunia Kingdom of Ash: lapisan platform dari seed (sama persis di semua perangkat) dan keadaan dinamisnya.
 * Keadaan platform tidak disimpan per langkah; semuanya dihitung dari langkah sekarang + kapan ia diinjak.
 */

export interface Platform {
  /** lapisan × 8 + urutan dalam lapisan. */
  id: number
  x: number
  y: number
  w: number
  type: PlatformType
  offset: number
  /** Kode power-up di atasnya (0 = tidak ada). */
  item: number
  /** Bagian rute aman: selalu platform permanen yang terjangkau dari lapisan sebelumnya. */
  safe: boolean
  /** 0 = tanpa duri, 1 = tetap, 2 = keluar-masuk. */
  spike: number
  /** Duri menutupi x dari `spikeA` sampai `spikeB` (dari tengah platform), selalu di salah satu sisi. */
  spikeA: number
  spikeB: number
}
export interface Layer {
  y: number
  plats: Platform[]
}

/** Acak ber-seed (mulberry32). */
export function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const lerp = ([a, b]: number[], k: number) => a + (b - a) * k

/** Bagian platform yang bebas duri. */
export function clear(p: Platform): { x: number; y: number; w: number } {
  if (!p.spike) return p
  const left = p.spikeA > -p.w / 2 + 1
  const a = left ? -p.w / 2 : p.spikeB
  const b = left ? p.spikeA : p.w / 2
  return { x: p.x + (a + b) / 2, y: p.y, w: b - a }
}

/** Lama retak / jeda jatuh platform ini; makin tinggi makin singkat. */
export const crumbleTime = (p: Platform) => Math.round(lerp(PLATFORM.crumble, hardness(p.id >> 3)))
export const fallDelay = (p: Platform) => Math.round(lerp(PLATFORM.fallDelay, hardness(p.id >> 3)))

const mix = (seed: number, n: number) => (Math.imul(seed ^ Math.imul(n, 0x9e3779b1), 0x85ebca6b) ^ (n << 7)) >>> 0

/** Jangkauan mendatar lompatan normal ke platform setinggi `up` px di atas (−1 = tidak terjangkau). */
export function reachOf(up: number): number {
  const d = MOVE.jump * MOVE.jump - 2 * MOVE.gravity * up
  if (d < 0 || up > ((MOVE.jump * MOVE.jump) / (2 * MOVE.gravity)) * 0.9) return -1
  // 0,8: menyisakan ruang untuk percepatan di udara dan ketelitian pemain.
  return MOVE.speed * ((MOVE.jump + Math.sqrt(d)) / MOVE.gravity) * 0.8
}

/** Bisakah pemain melompat dari `a` ke `b` tanpa power-up? */
export function canReach(a: { x: number; y: number; w: number }, b: { x: number; y: number; w: number }): boolean {
  const gap = Math.max(0, Math.abs(a.x - b.x) - (a.w + b.w) / 2)
  return gap <= reachOf(a.y - b.y)
}

export function biomeOf(layer: number): number {
  return Math.min(MIX.length - 1, Math.floor(layer / LAYER.perBiome))
}

export class World {
  layers: Layer[] = []
  /** Kapan platform retak/jatuh pertama diinjak (langkah). */
  touched = new Map<number, number>()
  taken = new Set<number>()
  private routes: [Platform, Platform]

  constructor(readonly seed: number) {
    const ground: Platform = { id: 0, x: WORLD_W / 2, y: 0, w: WORLD_W, type: 'normal', offset: 0, item: 0, safe: true, spike: 0, spikeA: 0, spikeB: 0 }
    this.layers.push({ y: 0, plats: [ground] })
    this.routes = [
      { ...ground, x: WORLD_W * 0.28, w: 200 },
      { ...ground, x: WORLD_W * 0.72, w: 200 },
    ]
    this.ensure(-LAYER.ahead)
  }

  /** Membuat lapisan sampai setinggi `top` (y makin kecil = makin tinggi). */
  ensure(top: number) {
    while (this.layers[this.layers.length - 1].y > top) this.addLayer()
  }

  private addLayer() {
    const index = this.layers.length
    const rand = random(mix(this.seed, index))
    const hard = hardness(index)
    const y = this.layers[index - 1].y - Math.round(LAYER.gapMin + rand() * (LAYER.gapMax - LAYER.gapMin) + hard * LAYER.hardGap)
    const biome = biomeOf(index)
    let plats: Platform[] = []
    let next: [Platform, Platform] | null = null
    for (let attempt = 0; attempt < LAYER.retries && !next; attempt++) {
      plats = this.scatter(index, y, rand)
      next = this.route(plats)
    }
    if (!next) {
      // Cadangan aman: dua platform tepat dalam jangkauan rute sebelumnya.
      plats = this.routes.map((from, k) => {
        const x = clear(from).x + (rand() - 0.5) * 160
        return { id: index * 8 + k, x: Math.round(Math.max(k ? WORLD_W / 2 + 70 : 70, Math.min(k ? WORLD_W - 70 : WORLD_W / 2 - 70, x))), y, w: 130, type: 'normal', offset: 0, item: 0, safe: true, spike: 0, spikeA: 0, spikeB: 0 }
      })
      next = [plats[0], plats[1]]
    }
    for (const p of plats) {
      p.safe = next.includes(p)
      p.type = this.pickType(biome, rand())
      // Rute aman tidak pernah bergantung pada platform yang bisa hilang.
      if ((p.safe && p.type !== 'ice') || index < 3) p.type = 'normal'
      // Makin tinggi, platform biasa di luar rute aman makin sering berganti jadi yang berbahaya.
      else if (p.type === 'normal' && rand() < hard * 0.4) p.type = rand() < 0.5 ? 'crumbling' : 'falling'
      p.offset = Math.floor(rand() * (PLATFORM.phaseOn + PLATFORM.phaseOff))
    }
    this.addSpikes(index, plats, next, rand)
    if (index > 1 && rand() < POWER.chance) {
      const spot = plats[Math.floor(rand() * plats.length)]
      if (spot.type !== 'phase' && spot.type !== 'bouncy') spot.item = this.pickPower(rand())
    }
    this.routes = next
    this.layers.push({ y, plats })
  }

  private addSpikes(index: number, plats: Platform[], next: [Platform, Platform], rand: () => number) {
    if (index < SPIKE.from) return
    const hard = hardness(index)
    for (const p of plats) {
      const roll = rand()
      const cover = p.w * lerp(SPIKE.cover, rand())
      const left = rand() < 0.5
      const timed = index >= SPIKE.timedFrom && rand() < SPIKE.timed
      if (p.type === 'phase' || p.type === 'bouncy' || roll > lerp(SPIKE.chance, hard) * (p.safe ? SPIKE.safe : 1)) continue
      // Sisa tempat berpijak minimal 44 px.
      const w = Math.floor(Math.min(cover, p.w - 44))
      if (w < 20) continue
      p.spike = timed ? 2 : 1
      p.spikeA = left ? -p.w / 2 : p.w / 2 - w
      p.spikeB = left ? -p.w / 2 + w : p.w / 2
      // Rute aman harus tetap terjangkau hanya lewat bagian yang bebas duri.
      const k = next.indexOf(p)
      if (k >= 0 && !canReach(clear(this.routes[k]), clear(p))) p.spike = 0
    }
  }

  private scatter(index: number, y: number, rand: () => number): Platform[] {
    const count = 4 + (rand() < 0.45 ? 1 : 0)
    const column = WORLD_W / count
    return Array.from({ length: count }, (_, k) => {
      const w = Math.round((LAYER.widthMin + rand() * (LAYER.widthMax - LAYER.widthMin)) * (1 - hardness(index) * (1 - LAYER.hardWidth)))
      const room = Math.max(0, column - w - 24)
      return { id: index * 8 + k, x: Math.round(column * k + column / 2 + (rand() - 0.5) * room), y, w, type: 'normal' as PlatformType, offset: 0, item: 0, safe: false, spike: 0, spikeA: 0, spikeB: 0 }
    })
  }

  /** Dua rute (kiri dan kanan arena) harus bisa diteruskan ke platform berbeda di lapisan ini. */
  private route(plats: Platform[]): [Platform, Platform] | null {
    const spread = (pair: [Platform, Platform]) => Math.abs(pair[1].x - pair[0].x - WORLD_W / 2)
    let best: [Platform, Platform] | null = null
    for (const a of plats)
      for (const b of plats) {
        if (a.x >= b.x || !canReach(clear(this.routes[0]), a) || !canReach(clear(this.routes[1]), b)) continue
        if (!best || spread([a, b]) < spread(best)) best = [a, b]
      }
    return best
  }

  private pickType(biome: number, roll: number): PlatformType {
    let sum = 0
    for (const [type, chance] of MIX[biome]) if (roll < (sum += chance)) return type
    return 'normal'
  }

  private pickPower(roll: number): number {
    let at = roll * POWERS.reduce((sum, power) => sum + power.weight, 0)
    for (let i = 1; i < POWERS.length; i++) if ((at -= POWERS[i].weight) < 0) return i
    return 1
  }

  get(id: number): Platform | undefined {
    return this.layers[id >> 3]?.plats[id & 7]
  }

  /** Indeks lapisan terbawah yang berada di ketinggian y atau lebih tinggi. */
  indexAt(y: number): number {
    let lo = 0
    let hi = this.layers.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (this.layers[mid].y <= y) hi = mid
      else lo = mid + 1
    }
    return lo
  }

  /** Platform yang atasnya mungkin berada di rentang y (termasuk yang sedang jatuh dari atas). */
  near(top: number, bottom: number): Platform[] {
    const out: Platform[] = []
    for (let i = this.indexAt(bottom); i < this.layers.length; i++) {
      const layer = this.layers[i]
      if (layer.y < top - 1200) break
      for (const p of layer.plats) if (layer.y >= top || (p.type === 'falling' && this.touched.has(p.id))) out.push(p)
    }
    return out
  }

  /** Ketinggian atas platform pada langkah `tick`. */
  topAt(p: Platform, tick: number): number {
    const at = p.type === 'falling' ? this.touched.get(p.id) : undefined
    if (at === undefined) return p.y
    const t = Math.max(0, tick - at - fallDelay(p)) / HZ
    return p.y + 0.5 * PLATFORM.fallAccel * t * t
  }

  solid(p: Platform, tick: number): boolean {
    if (p.type === 'phase') return this.phase(p, tick) < PLATFORM.phaseOn
    const at = this.touched.get(p.id)
    if (at === undefined) return true
    if (p.type === 'crumbling') return tick < at + crumbleTime(p)
    if (p.type === 'falling') return tick < at + fallDelay(p) + PLATFORM.fallLife
    return true
  }

  /** Duri pada langkah `tick`: 0 = masuk, 1 = peringatan (ujungnya terlihat), 2 = berbahaya. */
  spikes(p: Platform, tick: number): 0 | 1 | 2 {
    if (p.spike !== 2) return p.spike ? 2 : 0
    const cycle = SPIKE.on + SPIKE.off
    const at = (((tick + p.offset * 3) % cycle) + cycle) % cycle
    return at < SPIKE.on ? 2 : at > cycle - SPIKE.warn ? 1 : 0
  }

  /** Posisi dalam siklus platform gaib (langkah). */
  phase(p: Platform, tick: number): number {
    const cycle = PLATFORM.phaseOn + PLATFORM.phaseOff
    return (((tick + p.offset) % cycle) + cycle) % cycle
  }
}

export interface Disaster {
  index: number
  kind: DisasterKind
  active: boolean
  /** Detik sejak peringatan / sejak aktif. */
  t: number
  /** Arah angin. */
  dir: 1 | -1
  /** Pengali kekuatan, naik tiap bencana. */
  power: number
}

/** Bencana pada langkah `tick` (jadwalnya dari seed, jadi semua perangkat setuju). */
export function disasterAt(seed: number, tick: number): Disaster | null {
  let at = tick / HZ - DISASTER.first + DISASTER.warn
  if (at < 0) return null
  let index = 0
  for (let gap = DISASTER.every; at >= gap; index++) {
    at -= gap
    gap = Math.max(DISASTER.least, gap - DISASTER.closer)
  }
  if (at >= DISASTER.warn + DISASTER.last) return null
  // Tiap tiga bencana memuat ketiga jenis dengan urutan acak.
  const rand = random(mix(seed, 90001 + Math.floor(index / 3)))
  const kinds: DisasterKind[] = ['surge', 'meteor', 'wind']
  for (let i = 2; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[kinds[i], kinds[j]] = [kinds[j], kinds[i]]
  }
  const active = at >= DISASTER.warn
  return { index, kind: kinds[index % 3], active, t: active ? at - DISASTER.warn : at, dir: random(mix(seed, index + 70001))() < 0.5 ? 1 : -1, power: Math.min(DISASTER.strongest, 1 + index * DISASTER.stronger) }
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 0xffffffff) >>> 0
}
