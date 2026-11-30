import { backdrop, HERO_H, HERO_W, heroSprite, platformSprite, powerIcon, SKY, TILE_H, TILE_W, type Pose } from './art'
import { COLORS, DISASTER, LAYER, P, PLATFORM, POWER, POWERS, WORLD_W, ticks } from './config'
import type { Frame, PView } from './frame'
import { EV, HIT, meteorY, type RosterEntry } from './match'
import { setMuted, sfx } from './sfx'
import { biomeOf, crumbleTime, disasterAt, fallDelay, type Platform } from './world'

/**
 * Menggambar satu frame. Dunia digambar di kanvas kecil (1 piksel = 2 satuan dunia) lalu diperbesar tanpa
 * penghalusan; nama, panah, dan noda tinta digambar tajam di atasnya.
 */

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  g: number
  size: number
  color: string
  age: number
  life: number
}
interface Ring {
  x: number
  y: number
  r: number
  color: string
  age: number
  inward: boolean
}
interface Memory {
  ground: boolean
  vy: number
  alive: boolean
  landed: number
  run: number
}

export interface DrawOptions {
  shake: boolean
  reduceFlash: boolean
  /** Tanpa suara, nama, dan panah (latar beranda). */
  quiet?: boolean
}

const ART = 2
const MAX_PARTICLES = 320

export class Renderer {
  private art = document.createElement('canvas')
  private actx = this.art.getContext('2d')!
  private camX = WORLD_W / 2
  private camY: number | null = null
  private particles: Particle[] = []
  private rings: Ring[] = []
  private memory: Memory[] = []
  private broken = new Set<number>()
  private shake = 0
  private inkUntil = 0
  private lastWarn = 0
  private lastDisaster = ''
  private viewW = 1280
  private viewH = 720
  private time = 0

  /** `focus` = pemain yang diikuti kamera (diri sendiri, atau yang ditonton). */
  draw(ctx: CanvasRenderingContext2D, w: number, h: number, dpr: number, frame: Frame, roster: RosterEntry[], local: number | null, focus: number, now: number, dt: number, options: DrawOptions) {
    this.time = now
    this.viewH = 720
    this.viewW = (720 * w) / h
    if (this.viewW < 680) {
      this.viewW = 680
      this.viewH = (680 * h) / w
    }
    const aw = Math.ceil(this.viewW / ART)
    const ah = Math.ceil(this.viewH / ART)
    if (this.art.width !== aw || this.art.height !== ah) {
      this.art.width = aw
      this.art.height = ah
    }
    this.camera(frame, focus, dt)
    setMuted(options.quiet === true)
    this.observe(frame, local, focus, options)
    setMuted(false)
    this.step(dt, frame)

    const shake = options.shake ? this.shake : 0
    const left = Math.round((this.camX - this.viewW / 2 + (Math.random() - 0.5) * shake) / ART)
    const top = Math.round((this.camY! + (Math.random() - 0.5) * shake) / ART)
    const c = this.actx
    c.imageSmoothingEnabled = false
    this.sky(c, aw, ah, left, top, frame, options)
    this.walls(c, left, top, aw, ah)
    this.platforms(c, frame, left, top, ah)
    this.traps(c, frame, left, top)
    frame.players.forEach((p, i) => p.alive && this.hero(c, p, i, roster[i].hero, i === local, left, top, dt))
    this.meteors(c, frame, left, top, ah)
    this.effects(c, left, top)
    this.lava(c, frame, left, top, aw, ah)

    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(this.art, 0, 0, w * dpr, h * dpr)
    const scale = (w * dpr) / (aw * ART)
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    if (!options.quiet) this.labels(ctx, frame, roster, local, left * ART, top * ART)
    if (now < this.inkUntil) this.ink(ctx, (this.inkUntil - now) / POWER.ink)
    const gap = frame.players[focus]?.alive ? frame.lava - frame.players[focus].y : 999
    if (gap < 240 && !options.reduceFlash) {
      const v = ctx.createLinearGradient(0, this.viewH * 0.55, 0, this.viewH)
      v.addColorStop(0, 'rgba(255, 70, 20, 0)')
      v.addColorStop(1, `rgba(255, 70, 20, ${(1 - gap / 240) * 0.3 * (0.8 + 0.2 * Math.sin(now * 8))})`)
      ctx.fillStyle = v
      ctx.fillRect(0, 0, this.viewW + 4, this.viewH + 4)
    }
  }

  /** Mengikuti pemain tertinggi, tetapi pemain lokal (atau yang ditonton) selalu tetap terlihat. */
  private camera(frame: Frame, focus: number, dt: number) {
    const living = frame.players.filter((p) => p.alive)
    const lead = living.length ? Math.min(...living.map((p) => p.y)) : frame.lava - 200
    const me = frame.players[focus]
    let target = Math.min(lead - this.viewH * 0.45, 120 - this.viewH * 0.8)
    if (me?.alive) target = Math.max(target, me.y - this.viewH + 150)
    else target = Math.min(target, frame.lava - this.viewH * 0.6)
    if (this.camY === null) this.camY = target
    const delta = target - this.camY
    // Zona mati kecil; turun lebih lambat daripada naik, kecuali pemain hampir keluar layar.
    if (Math.abs(delta) > 6) this.camY += delta * (1 - Math.exp(-dt * (delta > 0 ? 3 : 5)))
    if (me?.alive) this.camY = Math.min(Math.max(this.camY, me.y - this.viewH + 60), me.y - 90)
    const x = this.viewW >= WORLD_W ? WORLD_W / 2 : Math.max(this.viewW / 2, Math.min(WORLD_W - this.viewW / 2, me?.x ?? WORLD_W / 2))
    this.camX += (x - this.camX) * (1 - Math.exp(-dt * 7))
  }

  // ---------- Reaksi terhadap kejadian ----------

  private spawn(x: number, y: number, count: number, color: string | string[], speed: number, { g = 500, life = 0.5, size = 2, up = 0 } = {}) {
    for (let i = 0; i < count && this.particles.length < MAX_PARTICLES; i++) {
      const a = Math.random() * Math.PI * 2
      const v = speed * (0.3 + Math.random() * 0.7)
      this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, g, size: Math.random() < 0.4 ? size + 2 : size, color: Array.isArray(color) ? color[i % color.length] : color, age: 0, life: life * (0.6 + Math.random() * 0.6) })
    }
  }

  private observe(frame: Frame, local: number | null, focus: number, options: DrawOptions) {
    const onScreen = (y: number) => y > this.camY! - 80 && y < this.camY! + this.viewH + 80
    for (const [code, a, b] of frame.events) {
      const p = frame.players[a]
      if (code === EV.touch) {
        const plat = frame.world.get(a)
        if (plat && onScreen(plat.y)) sfx.crack()
      } else if (code === EV.pick) {
        const plat = frame.world.get(a)
        if (plat) this.spawn(plat.x, plat.y - 26, 14, ['#ffe9a8', '#b58aff', '#ffffff'], 130, { g: 0 })
        if (b === local) sfx.pick()
      } else if (code === EV.use && p) {
        if (onScreen(p.y)) (b === P.shock ? sfx.shock : b === P.pull ? sfx.pull : b === P.ink ? sfx.ink : b === P.freeze ? sfx.freeze : sfx.use)()
        if (b === P.shock) this.rings.push({ x: p.x, y: p.y - 20, r: POWER.shockRange, color: '#ffb060', age: 0, inward: false })
        else if (b === P.pull) this.rings.push({ x: p.x, y: p.y - 20, r: POWER.pullRange, color: '#c99bff', age: 0, inward: true })
        else if (b === P.freeze) this.rings.push({ x: p.x, y: p.y - 20, r: 420, color: '#bdeeff', age: 0, inward: false })
        else this.spawn(p.x, p.y - 18, 16, POWERS[b]?.kind === 'guard' ? '#9fd8ff' : '#ffe27a', 150, { g: 0 })
      } else if (code === EV.out && p) {
        this.spawn(p.x, Math.min(p.y, frame.lava) - 6, 46, ['#fff1b8', '#f4a34b', '#d65a32', '#8b3940'], 300, { g: 420, life: 1, up: 190 })
        this.shake = Math.max(this.shake, a === focus ? 16 : 6)
        if (a === local || onScreen(p.y)) sfx.out()
      } else if (code === EV.hit && p) {
        this.spawn(p.x, p.y - 20, 14, b === HIT.stomp ? '#ffffff' : b === HIT.spike ? ['#e0483a', '#c9ccd8'] : ['#ffcf7a', '#ff7a5a'], 190)
        if (a === local) {
          sfx.hit()
          this.shake = Math.max(this.shake, 10)
        }
      } else if (code === EV.block && p) {
        this.rings.push({ x: p.x, y: p.y - 18, r: 46, color: '#9fd8ff', age: 0, inward: false })
        if (a === local) sfx.block()
      } else if (code === EV.ink && a === local) this.inkUntil = this.time + POWER.ink
      else if (code === EV.meteor && Math.abs(a - this.camX) < this.viewW) sfx.meteor()
    }
    frame.players.forEach((p, i) => {
      const m = (this.memory[i] ??= { ground: p.ground, vy: 0, alive: p.alive, landed: -9, run: 0 })
      if (p.alive) {
        const mine = i === local
        if (p.vy < -560 && m.vy > -300) {
          const bounced = p.vy < -800
          this.spawn(p.x, p.y, bounced ? 12 : 6, bounced ? '#ffb066' : '#b9a6a0', 90, { life: 0.35 })
          if (mine) (bounced ? sfx.bounce : sfx.jump)()
        }
        if (p.ground && !m.ground) {
          m.landed = this.time
          this.spawn(p.x, p.y, 5, '#b9a6a0', 70, { life: 0.3, up: 30 })
          if (mine && m.vy > 240) sfx.land()
        }
        if (p.speed && Math.abs(p.vx) > 150 && Math.random() < 0.5) this.spawn(p.x, p.y - 6, 1, '#ffd84a', 20, { g: 0, life: 0.3 })
      }
      Object.assign(m, { ground: p.ground, vy: p.vy, alive: p.alive })
    })
    // Platform yang baru saja hancur
    for (const [id, at] of frame.world.touched) {
      const plat = frame.world.get(id)
      if (!plat || plat.type !== 'crumbling' || this.broken.has(id) || frame.tick < at + crumbleTime(plat)) continue
      this.broken.add(id)
      if (frame.tick < at + crumbleTime(plat) + 30 && onScreen(plat.y)) {
        for (let x = -plat.w / 2; x < plat.w / 2; x += 12) this.spawn(plat.x + x, plat.y + 10, 2, ['#8d7b80', '#62525c', '#d8a679'], 60, { life: 0.8, size: 4 })
        sfx.collapse()
      }
    }
    const disaster = disasterAt(frame.world.seed, frame.tick)
    const key = disaster ? `${disaster.index}${disaster.active}` : ''
    if (key !== this.lastDisaster) {
      this.lastDisaster = key
      if (disaster) (disaster.active ? sfx.disaster : sfx.warn)()
      if (disaster?.active) this.shake = Math.max(this.shake, 9)
    }
    if (disaster?.active && disaster.kind === 'surge') this.shake = Math.max(this.shake, 2.5)
    const me = local === null ? undefined : frame.players[local]
    if (me?.alive && frame.lava - me.y < 200 && this.time - this.lastWarn > 1.1) {
      this.lastWarn = this.time
      sfx.warn()
    }
    // Bara melayang dari lava
    if (!options.reduceFlash && Math.random() < 0.5 && this.particles.length < MAX_PARTICLES - 60) {
      const x = this.camX + (Math.random() - 0.5) * this.viewW
      this.particles.push({ x, y: Math.min(frame.lava, this.camY! + this.viewH + 10), vx: (Math.random() - 0.5) * 40, vy: -40 - Math.random() * 90, g: -12, size: 2, color: Math.random() < 0.5 ? '#f4a34b' : '#d65a32', age: 0, life: 2.5 + Math.random() * 2 })
    }
  }

  private step(dt: number, frame: Frame) {
    this.shake *= Math.exp(-dt * 6)
    const disaster = disasterAt(frame.world.seed, frame.tick)
    const wind = disaster?.active && disaster.kind === 'wind' ? disaster.dir : 0
    if (wind)
      for (let i = 0; i < 2 && this.particles.length < MAX_PARTICLES; i++)
        this.particles.push({ x: this.camX - wind * this.viewW * (0.5 - Math.random() * 0.6), y: this.camY! + Math.random() * this.viewH, vx: wind * (700 + Math.random() * 400), vy: 10, g: 0, size: 2, color: '#b9b0b8', age: 0, life: 0.7 })
    for (const p of this.particles) {
      p.age += dt
      p.vy += p.g * dt
      p.x += (p.vx + wind * 60) * dt
      p.y += p.vy * dt
    }
    this.particles = this.particles.filter((p) => p.age < p.life)
    for (const ring of this.rings) ring.age += dt
    this.rings = this.rings.filter((ring) => ring.age < 0.45)
  }

  // ---------- Dunia ----------

  private sky(c: CanvasRenderingContext2D, aw: number, ah: number, left: number, top: number, frame: Frame, options: DrawOptions) {
    const layer = frame.world.indexAt(top * ART + this.viewH * 0.5)
    const biome = biomeOf(layer)
    // Peralihan wilayah: lima lapisan terakhir memudar ke wilayah berikutnya.
    const into = Math.max(0, (layer % LAYER.perBiome) - (LAYER.perBiome - 5)) / 5
    const next = biomeOf(layer + 5)
    const paint = (b: number, alpha: number) => {
      c.globalAlpha = alpha
      const g = c.createLinearGradient(0, 0, 0, ah)
      SKY[b].forEach((color, i) => g.addColorStop(i / 2, color))
      c.fillStyle = g
      c.fillRect(0, 0, aw, ah)
      if (b === 0 || b === 3) {
        // Bulan abu / merah
        c.fillStyle = b === 0 ? '#c9b7a4' : '#d65a42'
        const mx = Math.round(aw * 0.74)
        const my = Math.round(ah * 0.24)
        for (let i = -20; i < 20; i++) {
          const half = Math.round(Math.sqrt(400 - i * i))
          c.globalAlpha = alpha * 0.75
          c.fillRect(mx - half, my + i, half * 2, 1)
        }
        c.globalAlpha = alpha * 0.25
        c.fillStyle = '#000000'
        for (const [x, y, r] of [[-8, -6, 5], [4, 5, 7], [8, -9, 3]]) c.fillRect(mx + x - r, my + y - r / 2, r * 2, r)
        c.globalAlpha = alpha
      }
      for (const depth of [0, 1] as const) {
        const img = backdrop(b, depth)
        const k = depth ? 0.42 : 0.18
        const ox = -(((Math.round(left * k) % TILE_W) + TILE_W) % TILE_W)
        const oy = -(((Math.round(top * k) % TILE_H) + TILE_H) % TILE_H)
        c.globalAlpha = alpha * (depth ? 0.8 : 0.9)
        for (let x = ox; x < aw; x += TILE_W) for (let y = oy; y < ah; y += TILE_H) c.drawImage(img, x, y)
      }
      c.globalAlpha = 1
    }
    paint(biome, 1)
    if (into > 0 && next !== biome) paint(next, into)
    // Kabut gelap tipis supaya platform dan pemain menonjol dari latar.
    c.fillStyle = 'rgba(16, 12, 20, 0.34)'
    c.fillRect(0, 0, aw, ah)
    if (biome === 3 && !options.reduceFlash && Math.sin(this.time * 0.9) * Math.sin(this.time * 2.3) > 0.94) {
      c.fillStyle = 'rgba(255, 190, 170, 0.12)'
      c.fillRect(0, 0, aw, ah)
    }
  }

  /** Dinding kastel di kiri dan kanan dunia. */
  private walls(c: CanvasRenderingContext2D, left: number, top: number, aw: number, ah: number) {
    for (const [x, w] of [
      [0, Math.max(0, -left)],
      [WORLD_W / ART - left, Math.max(0, aw - (WORLD_W / ART - left))],
    ]) {
      if (w <= 0) continue
      c.fillStyle = '#17121a'
      c.fillRect(x, 0, w, ah)
      c.save()
      c.beginPath()
      c.rect(x, 0, w, ah)
      c.clip()
      c.fillStyle = '#241c26'
      const first = Math.floor(top / 14)
      for (let row = first; row * 14 < top + ah; row++) for (let bx = -left - 420 + (row % 2) * 14; bx < aw; bx += 28) if ((row * 7 + Math.round((bx + left) / 28) * 13) % 5) c.fillRect(bx, row * 14 - top, 25, 11)
      c.restore()
      c.fillStyle = '#51404a'
      c.fillRect(x === 0 ? w - 3 : x, 0, 3, ah)
    }
  }

  private platforms(c: CanvasRenderingContext2D, frame: Frame, left: number, top: number, ah: number) {
    const { world, tick } = frame
    for (const p of world.near(top * ART - 40, (top + ah) * ART + 40)) {
      const y = Math.round(world.topAt(p, tick) / ART) - top - 2
      const x = Math.round((p.x - p.w / 2) / ART) - left
      if (p.id === 0) {
        this.ground(c, x, y)
        continue
      }
      this.platform(c, frame, p, x, y)
      if (p.item && !world.taken.has(p.id) && world.solid(p, tick)) this.item(c, p.item, Math.round(p.x / ART) - left, y - 10, p.id)
    }
  }

  private ground(c: CanvasRenderingContext2D, x: number, y: number) {
    const w = WORLD_W / ART
    c.fillStyle = '#3a2f3a'
    c.fillRect(x, y + 2, w, 220)
    c.fillStyle = '#8d7b80'
    c.fillRect(x, y + 2, w, 3)
    for (let row = 0; row < 10; row++)
      for (let k = (row % 2) * 14; k < w; k += 28) {
        c.fillStyle = (k * 7 + row * 13) % 5 < 2 ? '#483b46' : '#42353f'
        c.fillRect(x + k, y + 7 + row * 12, 26, 10)
      }
    // Rumput abu dan reruntuhan kecil
    for (let k = 6; k < w; k += 23) {
      c.fillStyle = '#66804e'
      c.fillRect(x + k, y, 2, 3)
      c.fillRect(x + k + 3, y + 1, 2, 2)
    }
  }

  private platform(c: CanvasRenderingContext2D, frame: Frame, p: Platform, x: number, y: number) {
    const { world, tick } = frame
    const w = Math.round(p.w / ART)
    const img = platformSprite(p.type, w, biomeOf(p.id >> 3), p.id % 5)
    const at = world.touched.get(p.id)
    if (p.type === 'phase') {
      const phase = world.phase(p, tick)
      const on = phase < PLATFORM.phaseOn
      const warn = on && phase > PLATFORM.phaseOn - PLATFORM.phaseWarn
      const soon = !on && phase > PLATFORM.phaseOn + PLATFORM.phaseOff - ticks(0.5)
      c.globalAlpha = on ? (warn ? (Math.floor(phase / 5) % 2 ? 0.35 : 0.9) : 1) : soon ? 0.3 : 0.12
      c.drawImage(img, x, y)
      c.globalAlpha = 1
      if (!on) {
        c.fillStyle = 'rgba(181, 138, 255, 0.5)'
        for (let k = 0; k < w; k += 8) c.fillRect(x + k, y + 2, 4, 1)
      }
      return
    }
    if (!world.solid(p, tick)) return
    let jitter = 0
    if (at !== undefined && p.type === 'crumbling') jitter = Math.round(Math.sin(tick * 1.7) * Math.min(1.5, (tick - at) / 40))
    if (at !== undefined && p.type === 'falling' && tick < at + fallDelay(p)) jitter = Math.round(Math.sin(tick * 1.9) * 1.4)
    if (p.type === 'falling' && at === undefined) {
      // Rantai penggantung yang putus saat diinjak
      c.fillStyle = '#4b3b45'
      for (const cx of [x + 4, x + w - 6]) for (let k = 0; k < 10; k++) c.fillRect(cx + (k % 2), y - k * 4, k % 2 ? 1 : 3, 3)
    }
    if (p.spike) this.spikes(c, p, x + jitter, y, world.spikes(p, tick))
    c.drawImage(img, x + jitter, y)
    if (at !== undefined && p.type === 'crumbling') {
      const k = Math.min(1, (tick - at) / crumbleTime(p))
      c.fillStyle = '#120d14'
      for (let i = 4; i < w - 2; i += 7) {
        const deep = Math.round(k * 12)
        c.fillRect(x + jitter + i, y + 2, 1, deep)
        if (k > 0.5) c.fillRect(x + jitter + i + 1, y + 5, 3, 1)
      }
      c.fillStyle = `rgba(255, 90, 50, ${k * 0.35})`
      c.fillRect(x + jitter, y + 2, w, 10)
    }
  }

  /** Duri besi menancap di atas platform; yang keluar-masuk berpangkal merah dan mengintip sebelum keluar. */
  private spikes(c: CanvasRenderingContext2D, p: Platform, x: number, y: number, state: 0 | 1 | 2) {
    const from = Math.round((p.spikeA + p.w / 2) / ART)
    const to = Math.round((p.spikeB + p.w / 2) / ART)
    const n = Math.max(1, Math.round((to - from) / 7))
    const step = (to - from) / n
    const height = state === 2 ? 11 : state === 1 ? 3 + (Math.floor(this.time * 12) % 2) : 0
    for (let i = 0; i < n; i++) {
      const cx = Math.round(x + from + step * (i + 0.5))
      for (let k = 0; k < height; k++) {
        const half = k < 4 ? 0 : k < 8 ? 1 : 2
        c.fillStyle = '#120d14'
        c.fillRect(cx - half - 1, y + 2 - height + k, half * 2 + 3, 1)
        c.fillStyle = k < 3 ? '#ffffff' : '#c9ccd8'
        c.fillRect(cx - half, y + 2 - height + k, half + 1, 1)
        c.fillStyle = '#7d8296'
        if (half) c.fillRect(cx + 1, y + 2 - height + k, half, 1)
      }
    }
    c.fillStyle = p.spike === 2 ? '#e0483a' : '#5a5f72'
    c.fillRect(x + from, y + 1, to - from, 1)
  }

  private item(c: CanvasRenderingContext2D, power: number, x: number, y: number, seed: number) {
    const bob = Math.round(Math.sin(this.time * 3 + seed) * 2)
    const color = { move: '#8fd64f', attack: '#ff8a4a', guard: '#6fc8ff' }[POWERS[power].kind]
    c.globalAlpha = 0.16 + 0.06 * Math.sin(this.time * 4 + seed)
    c.fillStyle = color
    for (const r of [14, 10]) c.fillRect(x - r, y + bob - r, r * 2, r * 2)
    c.globalAlpha = 1
    c.fillStyle = '#120d14'
    c.fillRect(x - 10, y + bob - 9, 20, 18)
    c.fillRect(x - 9, y + bob - 10, 18, 20)
    c.strokeStyle = color
    c.lineWidth = 1
    c.strokeRect(x - 8.5, y + bob - 8.5, 17, 17)
    c.drawImage(powerIcon(power), x - 8, y + bob - 8)
  }

  private traps(c: CanvasRenderingContext2D, frame: Frame, left: number, top: number) {
    for (const trap of frame.traps) {
      const p = frame.world.get(trap.platform)
      if (p) c.drawImage(powerIcon(P.trap), Math.round((p.x + trap.dx) / ART) - left - 8, Math.round(frame.world.topAt(p, frame.tick) / ART) - top - 14)
    }
  }

  private hero(c: CanvasRenderingContext2D, p: PView, i: number, hero: number, mine: boolean, left: number, top: number, dt: number) {
    const m = this.memory[i]
    m.run += Math.abs(p.vx) * dt
    let pose: Pose
    if (p.stun) pose = 'out'
    else if (!p.ground) pose = p.vy < 0 ? 'jump' : 'fall'
    else if (this.time - m.landed < 0.09) pose = 'land'
    else if (Math.abs(p.vx) > 25) pose = `run${Math.floor(m.run / 20) % 4}` as Pose
    else pose = Math.floor(this.time * 2.2 + i) % 2 ? 'idle1' : 'idle0'
    const x = Math.round(p.x / ART) - left
    const y = Math.round(p.y / ART) - top
    c.save()
    c.translate(x, y)
    c.globalAlpha = p.invis ? (mine ? 0.45 : Math.sin(this.time * 5 + i) > 0.9 ? 0.16 : 0.05) : 1
    if (!p.invis) {
      // Garis warna pemain di bawah kaki supaya mudah dikenali
      c.fillStyle = COLORS[i]
      c.fillRect(-7, 0, 14, 1)
    }
    c.save()
    if (p.stun) c.rotate(Math.sin(this.time * 18) * 0.35)
    c.scale(p.face < 0 ? -1 : 1, 1)
    c.drawImage(heroSprite(hero, pose), -HERO_W / 2, -HERO_H)
    c.restore()
    if (p.shield) {
      c.strokeStyle = '#9fd8ff'
      c.lineWidth = 1
      c.globalAlpha = 0.6 + 0.3 * Math.sin(this.time * 6)
      c.beginPath()
      c.ellipse(0.5, -12.5, 15, 17, 0, 0, Math.PI * 2)
      c.stroke()
      c.fillStyle = 'rgba(120, 190, 255, 0.16)'
      c.fill()
    }
    if (p.double && (mine || !p.invis)) {
      c.globalAlpha = 0.9
      c.fillStyle = '#8fd64f'
      const s = Math.round(Math.sin(this.time * 9))
      c.fillRect(-12, -6 + s, 3, 2)
      c.fillRect(10, -6 - s, 3, 2)
    }
    if (p.stun) {
      c.globalAlpha = 1
      c.fillStyle = '#ffe27a'
      for (let k = 0; k < 3; k++) c.fillRect(Math.round(Math.cos(this.time * 8 + k * 2.1) * 9), -30 + Math.round(Math.sin(this.time * 8 + k * 2.1) * 2), 2, 2)
    }
    c.restore()
  }

  private meteors(c: CanvasRenderingContext2D, frame: Frame, left: number, top: number, ah: number) {
    const r = DISASTER.meteorR / ART
    for (const m of frame.meteors) {
      const x = Math.round(m.x / ART) - left
      const y = meteorY(m, frame.tick)
      if (y === null) {
        if (Math.floor(this.time * 10) % 2) {
          c.fillStyle = 'rgba(255, 90, 50, 0.22)'
          c.fillRect(x - r, 0, r * 2, ah)
        }
        c.fillStyle = '#ff5a3c'
        for (let k = 0; k < 5; k++) c.fillRect(x - k, 12 - k, k * 2 + 1, 1)
        c.fillRect(x - 4, 12, 9, 2)
        continue
      }
      const py = Math.round(y / ART) - top
      for (let k = 6; k > 0; k--) {
        c.fillStyle = ['#fff1b8', '#ffd07a', '#f4a34b', '#e2762f', '#b8482c', '#8b3940'][k - 1]
        c.fillRect(x - Math.round(r - k * 0.8), py - k * 7, Math.round((r - k * 0.8) * 2), 8)
      }
      for (const [size, color] of [[r, '#3a2226'], [r - 2, '#6e3a30'], [r - 5, '#f4a34b']] as const) {
        c.fillStyle = color
        c.fillRect(x - size, py - size + 2, size * 2, size * 2 - 4)
        c.fillRect(x - size + 2, py - size, size * 2 - 4, size * 2)
      }
    }
  }

  private effects(c: CanvasRenderingContext2D, left: number, top: number) {
    for (const p of this.particles) {
      c.globalAlpha = Math.min(1, (1 - p.age / p.life) * 1.6)
      c.fillStyle = p.color
      const s = p.size / ART
      c.fillRect(Math.round(p.x / ART) - left, Math.round(p.y / ART) - top, Math.abs(p.vx) > 600 ? 14 : s, s)
    }
    c.globalAlpha = 1
    for (const ring of this.rings) {
      const k = ring.age / 0.45
      c.globalAlpha = 1 - k
      c.strokeStyle = ring.color
      c.lineWidth = 3
      c.beginPath()
      c.arc(ring.x / ART - left, ring.y / ART - top, ((ring.inward ? 1 - k : k) * ring.r) / ART, 0, Math.PI * 2)
      c.stroke()
    }
    c.globalAlpha = 1
  }

  private lava(c: CanvasRenderingContext2D, frame: Frame, left: number, top: number, aw: number, ah: number) {
    const y = Math.round(frame.lava / ART) - top
    if (y > ah + 70) return
    const t = this.time
    const [bright, mid, deep, base] = frame.frozen ? ['#f1fcff', '#8fd0ee', '#4a86b8', '#274a72'] : ['#ffe9a0', '#f4a34b', '#d65a32', '#8b2a22']
    const halo = c.createLinearGradient(0, y - 70, 0, y)
    halo.addColorStop(0, frame.frozen ? 'rgba(120, 190, 240, 0)' : 'rgba(255, 110, 40, 0)')
    halo.addColorStop(1, frame.frozen ? 'rgba(120, 190, 240, 0.35)' : 'rgba(255, 110, 40, 0.5)')
    c.fillStyle = halo
    c.fillRect(0, y - 70, aw, 70)
    for (let x = 0; x < aw; x += 2) {
      const wx = x + left
      const wave = frame.frozen ? Math.round(Math.sin(wx * 0.09) * 1.5) : Math.round(Math.sin(wx * 0.06 + t * 2.1) * 2.2 + Math.sin(wx * 0.17 - t * 3.3) * 1.3)
      const top2 = y + wave
      c.fillStyle = bright
      c.fillRect(x, top2, 2, 2)
      c.fillStyle = mid
      c.fillRect(x, top2 + 2, 2, 5)
      c.fillStyle = deep
      c.fillRect(x, top2 + 7, 2, 16)
      c.fillStyle = base
      c.fillRect(x, top2 + 23, 2, Math.max(0, ah - top2))
    }
    // Kerak gelap dan gelembung
    for (let i = 0; i < 26; i++) {
      const wx = (((i * 97.3 + t * (frame.frozen ? 0 : 5 + (i % 4) * 3) - left) % (aw + 60)) + aw + 60) % (aw + 60)
      const wy = y + 12 + ((i * 37) % 90)
      c.fillStyle = i % 3 ? 'rgba(60, 14, 14, 0.5)' : frame.frozen ? '#bfe6f8' : '#f4a34b'
      c.fillRect(Math.round(wx - 30), wy, 10 + (i % 5) * 5, 2)
    }
    if (frame.frozen) return
    for (let i = 0; i < 9; i++) {
      const k = (t * 0.7 + i * 0.37) % 1
      const wx = Math.round((((i * 151 + Math.floor(t * 0.7 + i * 0.37) * 61 - left) % aw) + aw) % aw)
      const r = Math.round(k * 5)
      c.fillStyle = bright
      c.fillRect(wx - r, y - r + 1, r * 2, 1)
      c.fillRect(wx - r, y - r + 1, 1, r)
      c.fillRect(wx + r, y - r + 1, 1, r)
    }
  }

  // ---------- Lapisan tajam ----------

  private labels(ctx: CanvasRenderingContext2D, frame: Frame, roster: RosterEntry[], local: number | null, left: number, top: number) {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    frame.players.forEach((p, i) => {
      if (!p.alive || (p.invis && i !== local)) return
      const x = p.x - left
      const y = p.y - top
      const above = y < 10
      if (above || y > this.viewH + 6) {
        // Panah untuk pemain di luar layar
        const px = Math.max(60, Math.min(this.viewW - 60, x))
        const py = above ? 92 : this.viewH - 30
        ctx.fillStyle = COLORS[i]
        ctx.beginPath()
        ctx.moveTo(px, above ? py - 14 : py + 14)
        ctx.lineTo(px - 10, py)
        ctx.lineTo(px + 10, py)
        ctx.fill()
        this.text(ctx, `${roster[i].name} ${Math.max(1, Math.round((above ? -y : y - this.viewH) / 10))}m`, px, above ? py + 12 : py - 12, COLORS[i], 13)
        return
      }
      this.text(ctx, roster[i].name, x, y - 66, COLORS[i], 13)
      if (i === local) {
        ctx.fillStyle = COLORS[i]
        const bob = Math.sin(this.time * 5) * 2
        ctx.beginPath()
        ctx.moveTo(x, y - 49 + bob)
        ctx.lineTo(x - 5, y - 56 + bob)
        ctx.lineTo(x + 5, y - 56 + bob)
        ctx.fill()
      }
    })
  }

  private text(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, size: number) {
    ctx.font = `600 ${size}px "Alegreya Sans", system-ui, sans-serif`
    ctx.lineWidth = 3
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'rgba(12, 8, 14, 0.85)'
    ctx.strokeText(text, x, y)
    ctx.fillStyle = color
    ctx.fillText(text, x, y)
  }

  /** Noda tinta: mengganggu, tetapi tidak menutup seluruh layar dan HUD di atas. */
  private ink(ctx: CanvasRenderingContext2D, left: number) {
    const alpha = Math.min(1, left * 4, (1 - left) * 12 + 0.2)
    ctx.fillStyle = `rgba(16, 10, 26, ${0.9 * alpha})`
    for (const [x, y, r] of [[0.14, 0.3, 0.15], [0.83, 0.34, 0.17], [0.3, 0.72, 0.15], [0.7, 0.78, 0.16], [0.5, 0.36, 0.11], [0.06, 0.8, 0.12], [0.95, 0.66, 0.1]]) {
      const radius = r * this.viewH
      const cx = x * this.viewW
      const cy = y * this.viewH + (1 - left) * 30
      ctx.beginPath()
      for (let a = 0; a < Math.PI * 2; a += 0.2) ctx.lineTo(cx + Math.cos(a) * radius * (1 + 0.2 * Math.sin(a * 5 + x * 20)), cy + Math.sin(a) * radius * (1 + 0.16 * Math.sin(a * 7 + y * 20)))
      ctx.fill()
      for (const dx of [-0.4, 0.1, 0.5]) ctx.fillRect(cx + dx * radius, cy, radius * 0.1, radius * (1.1 + (1 - left) * 0.7 + dx * 0.3))
    }
  }
}
