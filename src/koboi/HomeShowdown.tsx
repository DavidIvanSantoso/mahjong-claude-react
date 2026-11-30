import { useEffect, useRef, type RefObject } from 'react'
import { drawDinamit, drawElang, drawMasinis, drawRider, drawShot, FONT } from './render'
import { getSettings } from './settings'
import type { Boss, BossId, Shot } from './state'

/**
 * Latar beranda KOBOI: baku tembak yang benar-benar berjalan dan memperagakan gameplay. Koboi (dikendalikan
 * komputer) menghindar, dash, menyerempet peluru, memungut peluru emas, menembak saat bos mengisi ulang, dan
 * memakai Mata Elang. Tiga bos bergantian dengan latarnya masing-masing; `focus` memaksa bos tertentu.
 *
 * Satuan dunia = piksel layar / `unit`. Koboi bermain di ruang kosong kiri poster, bos di kanannya; di layar
 * sempit keduanya pindah ke pita di bawah poster.
 */

type Ctx = CanvasRenderingContext2D
const TAU = Math.PI * 2
const ORDER: BossId[] = ['elang', 'dinamit', 'masinis']
const NAMES: Record<BossId, string> = { elang: 'Si Mata Elang', dinamit: 'Bocah Dinamit', masinis: 'Hantu Masinis' }
const INTENSITY = { koboi: 1, sheriff: 1.25, legenda: 1.5 }
const BOSS_HP = 7

interface Zone {
  x0: number
  y0: number
  x1: number
  y1: number
}
interface Layout {
  w: number
  h: number
  horizon: number
  rider: Zone
  boss: Zone
  /** Ukuran tokoh; lebih kecil di pita sempit. */
  size: number
  key: string
}
interface Bomb {
  x: number
  y: number
  fromX: number
  fromY: number
  t: number
  kicked: number
}
interface Float {
  x: number
  y: number
  t: number
  text: string
  color: string
}
interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  t: number
  life: number
  color: string
  size: number
}

const BOMB = { fly: 0.6, fuse: 1.5, boom: 0.4, r: 54 }
const TRAIN = { warn: 1.1, speed: 900, length: 420, half: 24 }

function seeded(n: number) {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return v - Math.floor(v)
}
const between = (a: number, b: number) => a + Math.random() * (b - a)
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

// ---------- Latar per bos (digambar sekali per ukuran layar) ----------

const THEMES: Record<BossId, { sky: string[]; orb: string; orbY: number; far: string; near: string; ground: [string, string] }> = {
  elang: { sky: ['#2b1630', '#8a2f3a', '#e0702f', '#f7c46c'], orb: '255, 226, 150', orbY: 0.74, far: '#8b3d40', near: '#5a2529', ground: ['#a8683c', '#4a2a1c'] },
  dinamit: { sky: ['#170b0c', '#431614', '#8f2f16', '#d9671f'], orb: '255, 130, 50', orbY: 0.98, far: '#4b1e18', near: '#2b1210', ground: ['#6b3a22', '#24120d'] },
  masinis: { sky: ['#050912', '#0d1c30', '#183a4a', '#2f6a6a'], orb: '214, 244, 232', orbY: 0.34, far: '#12293a', near: '#0b1a27', ground: ['#1f3a40', '#0a151c'] },
}

function paintBackdrop(ctx: Ctx, id: BossId, { w, h, horizon }: Layout) {
  const theme = THEMES[id]
  const sky = ctx.createLinearGradient(0, 0, 0, horizon)
  theme.sky.forEach((color, i) => sky.addColorStop(i / 3, color))
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, horizon + 2)
  if (id === 'masinis') for (let i = 0; i < 130; i++) {
    ctx.fillStyle = `rgba(225, 245, 245, ${0.2 + seeded(i) * 0.6})`
    ctx.fillRect(seeded(i * 3) * w, seeded(i * 7) * horizon * 0.85, seeded(i * 5) > 0.9 ? 2 : 1, 1.4)
  }
  // Matahari / bulan di ruang kanan poster supaya bos tampil sebagai siluet di depannya
  const ox = w * (id === 'elang' ? 0.84 : id === 'masinis' ? 0.9 : 0.8)
  const oy = horizon * theme.orbY
  const glow = ctx.createRadialGradient(ox, oy, 8, ox, oy, horizon * 0.62)
  glow.addColorStop(0, `rgba(${theme.orb}, 0.75)`)
  glow.addColorStop(0.3, `rgba(${theme.orb}, 0.3)`)
  glow.addColorStop(1, `rgba(${theme.orb}, 0)`)
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, w, horizon)
  if (id !== 'dinamit') {
    ctx.fillStyle = `rgb(${theme.orb})`
    ctx.beginPath()
    ctx.arc(ox, oy, id === 'elang' ? 56 : 30, 0, TAU)
    ctx.fill()
  }
  // Mesa berlapis
  for (const [color, height, seed, span] of [
    [theme.far, 0.42, 2, 190],
    [theme.near, 0.22, 9, 140],
  ] as const) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, horizon + 2)
    for (let x = -span, i = 0; x < w + span; i++) {
      const width = span * (0.6 + seeded(seed + i) * 0.7)
      const top = horizon - horizon * height * (0.25 + seeded(seed * 3 + i * 5) * 0.75)
      ctx.lineTo(x, horizon - 14)
      ctx.lineTo(x + width * 0.14, top)
      ctx.lineTo(x + width * 0.72, top + 4)
      ctx.lineTo(x + width * 0.84, horizon - 20)
      x += width
    }
    ctx.lineTo(w, horizon + 2)
    ctx.fill()
  }
  const ground = ctx.createLinearGradient(0, horizon, 0, h)
  ground.addColorStop(0, theme.ground[0])
  ground.addColorStop(1, theme.ground[1])
  ctx.fillStyle = ground
  ctx.fillRect(0, horizon, w, h - horizon)
  if (id === 'elang') town(ctx, w, horizon)
  else if (id === 'dinamit') mine(ctx, w, horizon)
  else station(ctx, w, h, horizon)
  // Kerikil dan retakan tanah
  for (let i = 0; i < 150; i++) {
    const k = seeded(i * 11)
    ctx.fillStyle = i % 2 ? 'rgba(255, 220, 170, 0.12)' : 'rgba(0, 0, 0, 0.16)'
    ctx.fillRect(seeded(i * 13) * w, horizon + 8 + k * k * (h - horizon), 3 + k * 9, 1 + k * 1.5)
  }
}

/** Kota koboi dengan bagian depan kayu bertingkat. */
function town(ctx: Ctx, w: number, horizon: number) {
  const signs = ['HOTEL', 'BANK', 'SALOON', 'SHERIFF', 'TOKO', 'POS']
  for (let x = -20, i = 0; x < w; i++) {
    const bw = 70 + seeded(i * 3) * 44
    const bh = 52 + seeded(i * 7) * 44
    const top = horizon - bh
    ctx.fillStyle = ['#4a2024', '#57281f', '#421c20'][i % 3]
    ctx.fillRect(x, top + 10, bw, bh - 6)
    ctx.fillRect(x + bw * 0.16, top, bw * 0.68, 14)
    ctx.fillStyle = '#d8ac6c'
    ctx.fillRect(x + bw * 0.2, top + 8, bw * 0.6, 11)
    ctx.fillStyle = '#40201a'
    ctx.font = '700 8px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(signs[i % signs.length], x + bw / 2, top + 14)
    for (const k of [0.2, 0.64]) {
      ctx.fillStyle = seeded(i * 5 + k * 9) > 0.4 ? '#ffcf7a' : '#28110f'
      ctx.fillRect(x + bw * k, top + 27, 11, 14)
    }
    ctx.fillStyle = '#2e1414'
    ctx.fillRect(x, horizon - 16, bw, 4)
    ctx.fillRect(x + 4, horizon - 14, 3, 18)
    ctx.fillRect(x + bw - 8, horizon - 14, 3, 18)
    x += bw + (seeded(i * 11) > 0.6 ? 46 : 4)
  }
  for (const [x, s] of [[0.03, 1.1], [0.97, 1.3], [0.29, 0.7]]) cactus(ctx, w * x, horizon + 34 * s, s)
}

function cactus(ctx: Ctx, x: number, y: number, s: number) {
  ctx.fillStyle = '#33401f'
  ctx.beginPath()
  ctx.roundRect(x - 7 * s, y - 72 * s, 14 * s, 72 * s, 7 * s)
  ctx.roundRect(x - 24 * s, y - 48 * s, 10 * s, 28 * s, 5 * s)
  ctx.roundRect(x - 24 * s, y - 28 * s, 20 * s, 9 * s, 4 * s)
  ctx.roundRect(x + 14 * s, y - 58 * s, 10 * s, 32 * s, 5 * s)
  ctx.roundRect(x + 4 * s, y - 34 * s, 20 * s, 9 * s, 4 * s)
  ctx.fill()
}

/** Mulut tambang dengan rangka kayu, peti TNT, dan rel lori. */
function mine(ctx: Ctx, w: number, horizon: number) {
  for (const cx of [w * 0.12, w * 0.88]) {
    ctx.fillStyle = '#1d0c0a'
    ctx.beginPath()
    ctx.ellipse(cx, horizon, 108, 124, 0, Math.PI, 0)
    ctx.fill()
    ctx.fillStyle = '#080303'
    ctx.fillRect(cx - 46, horizon - 82, 92, 84)
    ctx.fillStyle = '#7a4a26'
    ctx.fillRect(cx - 56, horizon - 92, 112, 12)
    ctx.fillRect(cx - 52, horizon - 86, 10, 90)
    ctx.fillRect(cx + 42, horizon - 86, 10, 90)
    const lamp = ctx.createRadialGradient(cx, horizon - 66, 0, cx, horizon - 66, 60)
    lamp.addColorStop(0, 'rgba(255, 200, 110, 0.75)')
    lamp.addColorStop(1, 'rgba(255, 160, 70, 0)')
    ctx.fillStyle = lamp
    ctx.fillRect(cx - 60, horizon - 126, 120, 120)
    ctx.fillStyle = '#ffe2a0'
    ctx.fillRect(cx - 4, horizon - 74, 8, 12)
  }
  for (const [fx, dy] of [[0.04, 0], [0.065, 0], [0.052, -24], [0.94, 0], [0.97, 0]]) {
    const x = w * fx - 14
    const y = horizon - 12 + dy
    ctx.fillStyle = '#6b4022'
    ctx.fillRect(x, y, 30, 24)
    ctx.strokeStyle = '#2e170c'
    ctx.lineWidth = 2
    ctx.strokeRect(x, y, 30, 24)
    ctx.fillStyle = '#d8452c'
    ctx.font = '700 9px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('TNT', x + 15, y + 12)
  }
}

/** Stasiun mati: peron, lampu gas hijau, dan pohon kering. */
function station(ctx: Ctx, w: number, h: number, horizon: number) {
  for (const cx of [w * 0.12, w * 0.86]) {
    ctx.fillStyle = '#081420'
    ctx.beginPath()
    ctx.moveTo(cx - 150, horizon - 66)
    ctx.lineTo(cx - 122, horizon - 92)
    ctx.lineTo(cx + 122, horizon - 92)
    ctx.lineTo(cx + 150, horizon - 66)
    ctx.fill()
    for (const dx of [-112, -38, 38, 112]) ctx.fillRect(cx + dx - 3, horizon - 68, 6, 72)
    ctx.fillStyle = '#c4d2c4'
    ctx.fillRect(cx - 44, horizon - 60, 88, 17)
    ctx.fillStyle = '#0d1c2a'
    ctx.font = '700 9px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('STASIUN SUNYI', cx, horizon - 51)
  }
  for (const fx of [0.025, 0.215, 0.78, 0.975]) {
    const x = w * fx
    const lamp = ctx.createRadialGradient(x, horizon - 72, 0, x, horizon - 72, 70)
    lamp.addColorStop(0, 'rgba(140, 255, 200, 0.65)')
    lamp.addColorStop(1, 'rgba(120, 255, 200, 0)')
    ctx.fillStyle = lamp
    ctx.fillRect(x - 70, horizon - 142, 140, 140)
    ctx.fillStyle = '#07111a'
    ctx.fillRect(x - 2, horizon - 64, 4, 74)
    ctx.fillStyle = '#c8ffe4'
    ctx.fillRect(x - 4, horizon - 78, 8, 13)
  }
  ctx.fillStyle = 'rgba(0, 0, 0, 0.2)'
  ctx.fillRect(0, h - 10, w, 10)
}

// ---------- Simulasi ----------

class Showdown {
  time = 0
  layout: Layout
  bossId: BossId
  forced: BossId | null = null
  private previous: BossId | null = null
  private fade = 1
  private boss = { x: 0, y: 0, ty: 0, hp: BOSS_HP, draw: 0, reload: 0, hurt: 0, caught: 0 }
  private rider = { x: 0, y: 0, vx: 0, vy: 0, face: 'side' as 'side' | 'up' | 'down', flip: false, dash: 0, cool: 0, hurt: 0, gun: 0 }
  private ammo = 2
  private meter = 0.4
  private slow = 0
  private attack = 0
  private shoot = 0
  private pickupIn = 0.6
  private aim: { angle: number; t: number } | null = null
  private shots: (Shot & { near?: boolean })[] = []
  private mine: { x: number; y: number }[] = []
  private bombs: Bomb[] = []
  private train: { y: number; t: number; hit: boolean } | null = null
  private pickups: { x: number; y: number; t: number }[] = []
  private floats: Float[] = []
  private sparks: Spark[] = []
  private cache = new Map<BossId, HTMLCanvasElement>()
  private cacheKey = ''
  private resolution = 1

  constructor(layout: Layout, id: BossId) {
    this.layout = layout
    this.bossId = id
    this.place()
  }

  private place() {
    const { rider, boss } = this.layout
    this.rider.x = (rider.x0 + rider.x1) / 2
    this.rider.y = (rider.y0 + rider.y1) / 2
    this.boss.x = (boss.x0 + boss.x1) / 2
    this.boss.y = this.boss.ty = (boss.y0 + boss.y1) / 2
  }

  resize(layout: Layout) {
    if (layout.key === this.layout.key) return
    this.layout = layout
    this.clear()
    this.place()
  }

  private clear() {
    this.shots = []
    this.mine = []
    this.bombs = []
    this.pickups = []
    this.train = null
    this.aim = null
  }

  private next(id: BossId) {
    this.previous = this.bossId
    this.bossId = id
    this.fade = 0
    this.clear()
    this.boss = { ...this.boss, hp: BOSS_HP, draw: 0, reload: 0, hurt: 0, caught: 0 }
    this.attack = 0
    this.slow = 0
    this.pickupIn = 0.5
    this.say(this.boss.x, this.boss.y - 132 * this.layout.size, NAMES[id], '#fff1d6')
  }

  private say(x: number, y: number, text: string, color = '#ffd27a') {
    if (this.floats.length < 5) this.floats.push({ x, y, t: 0, text, color })
  }

  private burst(x: number, y: number, count: number, colors: string[], speed: number) {
    for (let i = 0; i < count && this.sparks.length < 180; i++) {
      const a = Math.random() * TAU
      const v = speed * between(0.3, 1)
      this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: between(0.25, 0.6), color: colors[i % colors.length], size: between(1.5, 3.6) })
    }
  }

  step(real: number) {
    const dt = real * (this.slow > 0 ? 0.4 : 1)
    this.time += real
    this.fade = Math.min(1, this.fade + real / 0.9)
    this.slow = Math.max(0, this.slow - real)
    if (this.forced && this.forced !== this.bossId) this.next(this.forced)
    const b = this.boss
    b.draw = Math.max(0, b.draw - dt)
    b.hurt = Math.max(0, b.hurt - real * 2)
    if (b.caught > 0) {
      b.caught += real
      if (b.caught > 2.6) this.next(this.forced ?? ORDER[(ORDER.indexOf(this.bossId) + 1) % 3])
    } else {
      if (Math.abs(b.ty - b.y) < 3) b.ty = between(this.layout.boss.y0, this.layout.boss.y1)
      if (b.reload <= 0) b.y += clamp(b.ty - b.y, -46 * dt, 46 * dt)
      this.bossTurn(dt)
    }
    this.moveShots(dt)
    this.moveBombs(dt)
    this.moveTrain(dt)
    // Koboi dan tembakannya memakai waktu asli: dunia melambat, dia tidak (Mata Elang).
    this.moveRider(real)
    this.gunfire(real)
    for (const f of this.floats) f.t += real
    this.floats = this.floats.filter((f) => f.t < 1.3)
    for (const p of this.sparks) {
      p.t += dt
      p.x += p.vx * dt
      p.y += p.vy * dt
    }
    this.sparks = this.sparks.filter((p) => p.t < p.life)
  }

  /** Menyerang beberapa detik, lalu mengisi ulang (celah untuk ditembak). */
  private bossTurn(dt: number) {
    const b = this.boss
    if (b.reload > 0) {
      b.reload -= dt
      if (b.reload <= 0) this.attack = 0
      return
    }
    this.attack += dt
    if (this.attack > 4.6 && !this.train && !this.aim) {
      b.reload = 2
      this.say(b.x, b.y - 132 * this.layout.size, 'Mengisi ulang!')
      return
    }
    const level = INTENSITY[getSettings().difficulty]
    if (this.aim) {
      this.aim.t += dt
      if (this.aim.t > 0.55) {
        const n = level > 1.4 ? 5 : level > 1 ? 4 : 3
        for (let i = 0; i < n; i++) this.fire(this.aim.angle + (i - (n - 1) / 2) * 0.12, 330, this.bossId === 'masinis' ? 'dust' : 'bullet')
        b.draw = 0.3
        this.aim = null
      }
      return
    }
    this.shoot -= dt * level
    if (this.shoot > 0 || this.attack < 0.5 || this.attack > 4.3) return
    const r = this.rider
    if (this.bossId === 'dinamit') {
      this.shoot = 0.75
      b.draw = 0.35
      const z = this.layout.rider
      this.bombs.push({ x: clamp(r.x + between(-70, 70), z.x0, z.x1), y: clamp(r.y + between(-50, 50), z.y0, z.y1), fromX: b.x, fromY: b.y - 20, t: 0, kicked: 0 })
    } else if (this.bossId === 'masinis' && !this.train && Math.random() < 0.55) {
      this.shoot = 1.9
      this.train = { y: clamp(r.y, this.layout.rider.y0 + 6, this.layout.rider.y1), t: 0, hit: false }
    } else {
      this.shoot = 0.75
      this.aim = { angle: Math.atan2(r.y - b.y, r.x - b.x), t: 0 }
    }
  }

  private fire(angle: number, speed: number, kind: 'bullet' | 'dust') {
    const shot = { x: this.boss.x, y: this.boss.y - 8, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, r: 6, kind, age: 0, alive: true, pattern: 'fan' }
    this.shots.push(shot as unknown as Shot)
  }

  private hitRider() {
    const r = this.rider
    if (r.hurt > 0 || r.dash > 0) return
    r.hurt = 1.2
    this.burst(r.x, r.y, 14, ['#ff5a3c', '#ffd27a'], 150)
  }

  private moveShots(dt: number) {
    const r = this.rider
    for (const s of this.shots) {
      s.x += s.vx * dt
      s.y += s.vy * dt
      s.age += dt
      const d = Math.hypot(s.x - r.x, s.y - r.y)
      if (d < 11) this.hitRider()
      else if (d < 40 && !s.near) {
        s.near = true
        this.meter = Math.min(1, this.meter + 0.3)
        this.say(r.x, r.y - 34, 'Nyaris!', '#9fe3ff')
      }
    }
    this.shots = this.shots.filter((s) => s.x > -60 && s.x < this.layout.w + 60 && s.y > this.layout.horizon - 60 && s.y < this.layout.h + 40)
  }

  private moveBombs(dt: number) {
    const b = this.boss
    for (const bomb of this.bombs) {
      const before = bomb.t
      bomb.t += dt
      if (bomb.kicked) {
        bomb.kicked += dt
        if (bomb.kicked > 0.5) {
          bomb.t = 99
          this.burst(b.x, b.y, 24, ['#fff1b0', '#ff9a3c', '#c0322b'], 220)
          this.hitBoss(2)
        }
      } else if (before < BOMB.fuse && bomb.t >= BOMB.fuse) {
        this.burst(bomb.x, bomb.y, 16, ['#fff1b0', '#ff9a3c', '#7a4a2a'], 200)
        if (Math.hypot(this.rider.x - bomb.x, this.rider.y - bomb.y) < BOMB.r) this.hitRider()
      }
    }
    this.bombs = this.bombs.filter((bomb) => bomb.t < BOMB.fuse + BOMB.boom)
  }

  private moveTrain(dt: number) {
    const t = this.train
    if (!t) return
    t.t += dt
    const head = this.trainHead()
    if (t.t > TRAIN.warn && this.rider.x > head && this.rider.x < head + TRAIN.length && Math.abs(this.rider.y - t.y) < TRAIN.half + 8) this.hitRider()
    if (head + TRAIN.length < -40) this.train = null
  }

  private trainHead() {
    return this.layout.w + 40 - Math.max(0, this.train!.t - TRAIN.warn) * TRAIN.speed
  }

  private danger(x: number, y: number, ahead: number): number {
    const z = this.layout.rider
    if (x < z.x0 || x > z.x1 || y < z.y0 || y > z.y1) return 400
    let d = Math.hypot(x - (z.x0 + z.x1) / 2, y - (z.y0 + z.y1) / 2) * 0.03
    for (const s of this.shots)
      for (const t of [0, 0.08, 0.18, 0.3]) {
        const gap = Math.hypot(s.x + s.vx * (ahead + t) - x, s.y + s.vy * (ahead + t) - y)
        if (gap < 27) d += (27 - gap) * 4
      }
    for (const bomb of this.bombs) {
      const gap = Math.hypot(bomb.x - x, bomb.y - y)
      if (!bomb.kicked && bomb.t < BOMB.fuse + 0.1 && gap < BOMB.r + 12) d += (BOMB.r + 12 - gap) * (0.5 + bomb.t)
    }
    if (this.train && Math.abs(this.train.y - y) < TRAIN.half + 18) d += (TRAIN.half + 18 - Math.abs(this.train.y - y)) * 4 + 20
    for (const p of this.pickups) d -= Math.max(0, 40 - Math.hypot(p.x - x, p.y - y) * 0.16)
    return d
  }

  private moveRider(dt: number) {
    const r = this.rider
    const z = this.layout.rider
    r.hurt = Math.max(0, r.hurt - dt)
    r.cool = Math.max(0, r.cool - dt)
    r.gun = Math.max(0, r.gun - dt)
    if (r.dash > 0) r.dash -= dt
    else {
      // Pilih arah paling aman dari sembilan kemungkinan.
      let best = Infinity
      let bx = 0
      let by = 0
      for (let i = 0; i < 9; i++) {
        const a = (i / 8) * TAU
        const dx = i === 8 ? 0 : Math.cos(a)
        const dy = i === 8 ? 0 : Math.sin(a)
        let cost = 0
        for (const t of [0.1, 0.22, 0.36]) cost += this.danger(r.x + dx * 205 * t, r.y + dy * 205 * t, t)
        // Sedikit kelembaman supaya kudanya tidak gemetar.
        cost -= (dx * r.vx + dy * r.vy) * 0.02
        if (cost < best) {
          best = cost
          bx = dx
          by = dy
        }
      }
      const ease = 1 - Math.exp(-dt * 14)
      r.vx += (bx * 205 - r.vx) * ease
      r.vy += (by * 205 - r.vy) * ease
      // Dash: menendang dinamit yang menyala, atau menerobos saat terjepit.
      const bomb = this.bombs.find((o) => !o.kicked && o.t > BOMB.fly + 0.1 && o.t < BOMB.fuse - 0.15 && Math.hypot(o.x - r.x, o.y - r.y) < 88)
      if (bomb && r.cool <= 0 && this.boss.caught === 0) {
        const d = Math.hypot(bomb.x - r.x, bomb.y - r.y) || 1
        this.startDash((bomb.x - r.x) / d, (bomb.y - r.y) / d)
        bomb.kicked = 0.001
        bomb.fromX = bomb.x
        bomb.fromY = bomb.y
        this.say(r.x, r.y - 34, 'Tendang!')
      } else if (best > 320 && r.cool <= 0 && (bx || by)) {
        this.startDash(bx, by)
        this.say(r.x, r.y - 34, 'Dash!', '#fff1d6')
      }
    }
    r.x = clamp(r.x + r.vx * dt, z.x0, z.x1)
    r.y = clamp(r.y + r.vy * dt, z.y0, z.y1)
    if (Math.hypot(r.vx, r.vy) > 30) {
      r.face = Math.abs(r.vx) > 42 ? 'side' : r.vy < 0 ? 'up' : 'down'
      if (Math.abs(r.vx) > 42) r.flip = r.vx < 0
      if (Math.random() < dt * 16) this.sparks.push({ x: r.x - r.vx * 0.08, y: r.y + 16 * this.layout.size, vx: -r.vx * 0.15, vy: -14, t: 0, life: 0.5, color: 'rgba(232, 196, 138, 0.5)', size: 3.5 })
    }
    // Peluru emas
    this.pickupIn -= dt
    if (this.pickupIn <= 0 && this.pickups.length < 2 && this.ammo < 6 && this.boss.caught === 0) {
      this.pickupIn = between(1, 1.7)
      this.pickups.push({ x: between(z.x0 + 10, z.x1 - 10), y: between(z.y0 + 10, z.y1 - 10), t: 0 })
    }
    for (const p of this.pickups) p.t += dt
    this.pickups = this.pickups.filter((p) => {
      if (Math.hypot(p.x - r.x, p.y - r.y) > 24) return p.t < 7
      this.ammo = Math.min(6, this.ammo + 2)
      this.say(r.x, r.y - 34, '+2 peluru')
      this.burst(p.x, p.y, 8, ['#ffd27a', '#fff6dc'], 90)
      return false
    })
  }

  private startDash(dx: number, dy: number) {
    const r = this.rider
    r.dash = 0.15
    r.cool = 1.2
    r.vx = dx * 620
    r.vy = dy * 620
    this.burst(r.x, r.y + 12, 10, ['rgba(232, 196, 138, 0.7)'], 110)
  }

  private gunfire(dt: number) {
    const r = this.rider
    const b = this.boss
    const open = b.caught === 0 && this.fade >= 1 && (b.reload > 0 || this.slow > 0)
    if (this.meter >= 1 && this.ammo >= 3 && b.caught === 0 && b.reload <= 0) {
      this.meter = 0
      this.slow = 2
      this.say(r.x, r.y - 48, 'Mata Elang!', '#ffb35a')
    }
    if (open && this.ammo > 0 && r.gun <= 0 && Math.abs(b.x - r.x) > 40) {
      this.ammo--
      r.gun = 0.28
      this.mine.push({ x: r.x, y: r.y - 10 })
      this.burst(r.x + Math.sign(b.x - r.x) * 16, r.y - 10, 5, ['#fff1b0', '#ffb35a'], 80)
    }
    this.mine = this.mine.filter((m) => {
      const dx = b.x - m.x
      const dy = b.y - 12 - m.y
      const d = Math.hypot(dx, dy)
      if (d < 22) {
        this.hitBoss(1)
        return false
      }
      m.x += (dx / d) * 680 * dt
      m.y += (dy / d) * 680 * dt
      return true
    })
  }

  private hitBoss(damage: number) {
    const b = this.boss
    if (b.caught > 0) return
    b.hp -= damage
    b.hurt = 1
    this.burst(b.x, b.y - 12, 10, ['#ffd27a', '#ff5a3c', '#ffffff'], 150)
    if (b.hp > 0) return
    b.caught = 0.001
    b.reload = 0
    this.clear()
    this.slow = 0
    this.say(b.x, b.y - 132 * this.layout.size, 'Tertangkap!')
  }

  // ---------- Gambar ----------

  private backdrop(id: BossId): HTMLCanvasElement {
    const key = `${this.layout.key}@${this.resolution}`
    if (this.cacheKey !== key) {
      this.cache.clear()
      this.cacheKey = key
    }
    let canvas = this.cache.get(id)
    if (!canvas) {
      canvas = document.createElement('canvas')
      canvas.width = Math.round(this.layout.w * this.resolution)
      canvas.height = Math.round(this.layout.h * this.resolution)
      const ctx = canvas.getContext('2d')!
      ctx.scale(this.resolution, this.resolution)
      paintBackdrop(ctx, id, this.layout)
      this.cache.set(id, canvas)
    }
    return canvas
  }

  draw(ctx: Ctx, scale: number) {
    // Halaman belum punya ukuran (mis. tepat saat berpindah game).
    if (this.layout.w < 1 || this.layout.h < 1) return
    this.resolution = scale
    const { w, h } = this.layout
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    if (this.fade < 1 && this.previous) {
      ctx.drawImage(this.backdrop(this.previous), 0, 0, w, h)
      this.ambience(ctx, this.previous, 1)
    }
    ctx.globalAlpha = this.fade
    ctx.drawImage(this.backdrop(this.bossId), 0, 0, w, h)
    this.ambience(ctx, this.bossId, this.fade)
    ctx.globalAlpha = 1
    this.fence(ctx)
    this.warnings(ctx)
    for (const p of this.pickups) this.pickup(ctx, p)
    if (this.train && this.train.t > TRAIN.warn && this.train.y < this.rider.y) this.drawTrain(ctx)
    this.drawBoss(ctx)
    this.drawRider(ctx)
    if (this.train && this.train.t > TRAIN.warn && this.train.y >= this.rider.y) this.drawTrain(ctx)
    this.drawBombs(ctx)
    for (const s of this.shots) {
      ctx.save()
      ctx.translate(s.x, s.y)
      ctx.scale(1.35, 1.35)
      ctx.translate(-s.x, -s.y)
      drawShot(ctx, s)
      ctx.restore()
    }
    for (const m of this.mine) {
      const a = Math.atan2(this.boss.y - 12 - m.y, this.boss.x - m.x)
      ctx.strokeStyle = 'rgba(255, 210, 122, 0.55)'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(m.x, m.y)
      ctx.lineTo(m.x - Math.cos(a) * 30, m.y - Math.sin(a) * 30)
      ctx.stroke()
      ctx.fillStyle = '#fff6dc'
      ctx.beginPath()
      ctx.arc(m.x, m.y, 4.5, 0, TAU)
      ctx.fill()
    }
    for (const p of this.sparks) {
      ctx.globalAlpha = 1 - p.t / p.life
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.size, 0, TAU)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    if (this.slow > 0) {
      const v = ctx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.62)
      v.addColorStop(0, 'rgba(130, 45, 10, 0)')
      v.addColorStop(1, `rgba(130, 45, 10, ${Math.min(0.5, this.slow)})`)
      ctx.fillStyle = v
      ctx.fillRect(0, 0, w, h)
    }
    this.labels(ctx)
  }

  private ambience(ctx: Ctx, id: BossId, alpha: number) {
    const { w, h, horizon } = this.layout
    const t = this.time
    ctx.globalAlpha = alpha
    if (id === 'elang') {
      // Elang berputar, semak bergulir, dan awan debu
      for (const [k, y] of [[26, 0.3], [17, 0.46]]) {
        const x = ((t * k + y * 900) % (w + 160)) - 80
        const flap = Math.sin(t * 6 + k) * 5
        ctx.strokeStyle = 'rgba(38, 14, 22, 0.85)'
        ctx.lineWidth = 2.6
        ctx.beginPath()
        ctx.moveTo(x - 16, horizon * y - flap)
        ctx.quadraticCurveTo(x - 6, horizon * y - 5, x, horizon * y)
        ctx.quadraticCurveTo(x + 6, horizon * y - 5, x + 16, horizon * y - flap)
        ctx.stroke()
      }
      const tx = ((t * 95) % (w + 400)) - 100
      drawShot(ctx, { x: tx, y: horizon + 26 - Math.abs(Math.sin(t * 3.2)) * 24, vx: 95, vy: 0, r: 15, kind: 'tumbleweed', age: t * 0.6 } as unknown as Shot)
    } else if (id === 'dinamit') {
      for (let i = 0; i < 46; i++) {
        const y = h - ((t * (22 + seeded(i) * 46) + seeded(i * 7) * h) % h)
        ctx.fillStyle = `rgba(255, ${120 + Math.floor(seeded(i * 3) * 90)}, 50, ${0.2 + seeded(i * 5) * 0.5})`
        ctx.fillRect(seeded(i * 11) * w + Math.sin(t + i) * 14, y, 2.4, 2.4)
      }
    } else {
      for (let i = 0; i < 7; i++) {
        const x = ((t * (8 + i * 3) + i * 310) % (w + 600)) - 300
        const y = horizon - 20 + i * ((h - horizon) / 7)
        ctx.save()
        ctx.translate(x, y)
        ctx.scale(1, 0.16)
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 260)
        g.addColorStop(0, 'rgba(170, 225, 215, 0.2)')
        g.addColorStop(1, 'rgba(170, 225, 215, 0)')
        ctx.fillStyle = g
        ctx.fillRect(-260, -260, 520, 520)
        ctx.restore()
      }
    }
    ctx.globalAlpha = 1
  }

  /** Pagar tali arena di sekeliling area koboi, seperti di permainan. */
  private fence(ctx: Ctx) {
    const z = this.layout.rider
    const pad = 22 * this.layout.size
    const x = z.x0 - pad
    const y = z.y0 - pad
    const w = z.x1 - z.x0 + pad * 2
    const h = z.y1 - z.y0 + pad * 2
    ctx.fillStyle = 'rgba(22, 11, 9, 0.5)'
    ctx.fillRect(x, y, w, h)
    ctx.lineWidth = 5
    ctx.strokeStyle = '#c99a5b'
    ctx.strokeRect(x, y, w, h)
    ctx.lineWidth = 1.5
    ctx.strokeStyle = 'rgba(90, 55, 25, 0.8)'
    ctx.setLineDash([3, 5])
    ctx.strokeRect(x, y, w, h)
    ctx.setLineDash([])
    for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
      ctx.fillStyle = '#4a2e1a'
      ctx.fillRect(px - 7, py - 13, 14, 26)
      ctx.fillStyle = '#8d5f36'
      ctx.fillRect(px - 3, py - 13, 5, 26)
    }
  }

  private warnings(ctx: Ctx) {
    const b = this.boss
    if (this.aim) {
      const k = this.aim.t / 0.55
      ctx.strokeStyle = `rgba(255, 90, 60, ${0.2 + k * 0.5})`
      ctx.lineWidth = 1 + k * 2
      ctx.setLineDash([10, 8])
      ctx.beginPath()
      ctx.moveTo(b.x, b.y - 8)
      ctx.lineTo(b.x + Math.cos(this.aim.angle) * 2400, b.y - 8 + Math.sin(this.aim.angle) * 2400)
      ctx.stroke()
      ctx.setLineDash([])
      const r = this.rider
      const size = 34 - k * 12
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(r.x, r.y, size, 0, TAU)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        ctx.moveTo(r.x + dx * (size - 7), r.y + dy * (size - 7))
        ctx.lineTo(r.x + dx * (size + 7), r.y + dy * (size + 7))
      }
      ctx.stroke()
    }
    for (const bomb of this.bombs) {
      if (bomb.kicked || bomb.t > BOMB.fuse) continue
      const k = bomb.t / BOMB.fuse
      ctx.fillStyle = `rgba(255, 90, 60, ${0.1 + k * 0.2})`
      ctx.beginPath()
      ctx.arc(bomb.x, bomb.y, BOMB.r, 0, TAU)
      ctx.fill()
      ctx.strokeStyle = '#ff5a3c'
      ctx.lineWidth = 2
      ctx.setLineDash([6, 5])
      ctx.stroke()
      ctx.setLineDash([])
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(bomb.x, bomb.y, BOMB.r * 0.42, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - k))
      ctx.stroke()
    }
    if (this.train) {
      const y = this.train.y + TRAIN.half * 0.55
      const w = this.layout.w
      ctx.fillStyle = this.train.t < TRAIN.warn ? `rgba(192, 50, 43, ${Math.floor(this.train.t * 8) % 2 ? 0.4 : 0.22})` : 'rgba(80, 255, 200, 0.1)'
      ctx.fillRect(0, y - TRAIN.half, w, TRAIN.half * 2)
      ctx.fillStyle = 'rgba(40, 24, 16, 0.75)'
      for (let x = 0; x < w; x += 26) ctx.fillRect(x, y - 15, 10, 30)
      ctx.fillStyle = '#9fb4b0'
      ctx.fillRect(0, y - 11, w, 3)
      ctx.fillRect(0, y + 8, w, 3)
    }
  }

  private pickup(ctx: Ctx, p: { x: number; y: number; t: number }) {
    const y = p.y + Math.sin(this.time * 4 + p.x) * 3
    const glow = ctx.createRadialGradient(p.x, y, 0, p.x, y, 26)
    glow.addColorStop(0, 'rgba(255, 210, 122, 0.65)')
    glow.addColorStop(1, 'rgba(255, 210, 122, 0)')
    ctx.fillStyle = glow
    ctx.fillRect(p.x - 26, y - 26, 52, 52)
    for (const dx of [-5, 5]) {
      ctx.fillStyle = '#b8791f'
      ctx.fillRect(p.x + dx - 3.5, y + 2, 7, 7)
      ctx.fillStyle = '#ffd27a'
      ctx.beginPath()
      ctx.roundRect(p.x + dx - 3.5, y - 9, 7, 13, [4, 4, 0, 0])
      ctx.fill()
    }
  }

  private drawRider(ctx: Ctx) {
    const r = this.rider
    const s = 1.75 * this.layout.size
    if (r.hurt > 0 && Math.floor(this.time * 14) % 2) return
    ctx.fillStyle = 'rgba(12, 5, 3, 0.4)'
    ctx.beginPath()
    ctx.ellipse(r.x, r.y + 15 * s * 0.6, 19 * s * 0.7, 4 * s, 0, 0, TAU)
    ctx.fill()
    ctx.save()
    if (r.dash > 0) {
      ctx.globalAlpha = 0.3
      ctx.save()
      ctx.translate(r.x - r.vx * 0.06, r.y - r.vy * 0.06)
      ctx.scale(s, s)
      drawRider(ctx, 0, 0, r.face, r.flip, true, this.time)
      ctx.restore()
      ctx.globalAlpha = 1
    }
    ctx.translate(r.x, r.y)
    ctx.scale(s, s)
    drawRider(ctx, 0, 0, r.face, r.flip, Math.hypot(r.vx, r.vy) > 30, this.time)
    ctx.restore()
    // Silinder revolver kecil di atas koboi: jumlah peluru
    if (this.layout.size > 0.8) for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i < this.ammo ? '#ffd27a' : 'rgba(40, 22, 14, 0.75)'
      ctx.beginPath()
      ctx.arc(r.x - 20 + i * 8, r.y + 38, 2.8, 0, TAU)
      ctx.fill()
    }
  }

  private drawBoss(ctx: Ctx) {
    const b = this.boss
    const s = 1.65 * this.layout.size
    ctx.fillStyle = 'rgba(12, 5, 3, 0.4)'
    ctx.beginPath()
    ctx.ellipse(b.x, b.y + 38 * s, 38 * s, 7 * s, 0, 0, TAU)
    ctx.fill()
    ctx.save()
    ctx.globalAlpha = this.fade * (b.caught > 1.8 ? Math.max(0, 1 - (b.caught - 1.8) / 0.8) : 1)
    ctx.translate(b.x + (b.hurt > 0 ? Math.sin(b.hurt * 40) * 5 : 0), b.y)
    // Gambar bos menghadap kanan; dibalik supaya menghadap koboi.
    ctx.scale(b.x > this.rider.x ? -s : s, s)
    const pose = { act: b.hp <= BOSS_HP / 3 ? 2 : 0, draw: b.draw || (this.aim ? 1 : 0), reload: Math.max(0, b.reload) } as Boss
    if (this.bossId === 'elang') drawElang(ctx, pose, this.time)
    else if (this.bossId === 'dinamit') drawDinamit(ctx, pose, this.time)
    else drawMasinis(ctx, pose, this.time)
    ctx.restore()
    if (b.caught > 0) {
      // Laso melilit buronan
      const k = Math.min(1, b.caught / 0.35)
      ctx.strokeStyle = '#e8c48a'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(this.rider.x, this.rider.y - 12)
      ctx.quadraticCurveTo((this.rider.x + b.x) / 2, Math.min(this.rider.y, b.y) - 70 * (1.3 - k), this.rider.x + (b.x - this.rider.x) * k, this.rider.y + (b.y - this.rider.y) * k)
      ctx.stroke()
      if (k >= 1) for (const dy of [-8, 2, 12]) {
        ctx.beginPath()
        ctx.ellipse(b.x, b.y + dy * s, 25 * s, 6 * s, 0, 0, TAU)
        ctx.stroke()
      }
    } else if (this.layout.size > 0.8) {
      const w = 92
      ctx.fillStyle = 'rgba(30, 14, 10, 0.8)'
      ctx.fillRect(b.x - w / 2 - 2, b.y - 70 * s - 2, w + 4, 10)
      ctx.fillStyle = b.reload > 0 ? '#ffd27a' : '#d8432f'
      ctx.fillRect(b.x - w / 2, b.y - 70 * s, (w * Math.max(0, b.hp)) / BOSS_HP, 6)
    }
  }

  private drawBombs(ctx: Ctx) {
    for (const bomb of this.bombs) {
      if (bomb.t >= BOMB.fuse && !bomb.kicked) {
        const k = (bomb.t - BOMB.fuse) / BOMB.boom
        const g = ctx.createRadialGradient(bomb.x, bomb.y, 0, bomb.x, bomb.y, BOMB.r * (0.8 + k * 0.5))
        g.addColorStop(0, `rgba(255, 245, 200, ${Math.max(0, 1 - k)})`)
        g.addColorStop(0.45, `rgba(255, 150, 60, ${Math.max(0, 0.9 - k)})`)
        g.addColorStop(1, 'rgba(160, 40, 20, 0)')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(bomb.x, bomb.y, BOMB.r * 1.3, 0, TAU)
        ctx.fill()
        continue
      }
      const k = bomb.kicked ? Math.min(1, bomb.kicked / 0.5) : Math.min(1, bomb.t / BOMB.fly)
      const toX = bomb.kicked ? this.boss.x : bomb.x
      const toY = bomb.kicked ? this.boss.y : bomb.y
      ctx.save()
      ctx.translate(bomb.fromX + (toX - bomb.fromX) * k, bomb.fromY + (toY - bomb.fromY) * k - Math.sin(k * Math.PI) * 90)
      ctx.rotate(k < 1 ? this.time * 13 : 0.4)
      ctx.scale(1.5, 1.5)
      ctx.fillStyle = '#c0322b'
      ctx.fillRect(-9, -4, 18, 8)
      ctx.fillStyle = '#f3d9a6'
      ctx.fillRect(-3, -4, 3, 8)
      ctx.fillStyle = '#ffe08a'
      ctx.beginPath()
      ctx.arc(13, -2, 2 + Math.random() * 2.2, 0, TAU)
      ctx.fill()
      ctx.restore()
    }
  }

  private drawTrain(ctx: Ctx) {
    const x = this.trainHead()
    const y = this.train!.y + TRAIN.half * 0.55
    ctx.save()
    ctx.globalAlpha = 0.92
    const beam = ctx.createLinearGradient(x, 0, x - 220, 0)
    beam.addColorStop(0, 'rgba(190, 255, 225, 0.6)')
    beam.addColorStop(1, 'rgba(190, 255, 225, 0)')
    ctx.fillStyle = beam
    ctx.beginPath()
    ctx.moveTo(x, y - 24)
    ctx.lineTo(x - 220, y - 54)
    ctx.lineTo(x - 220, y + 14)
    ctx.fill()
    // Lokomotif
    ctx.fillStyle = '#163a3c'
    ctx.beginPath()
    ctx.roundRect(x, y - 44, 92, 40, 10)
    ctx.fill()
    ctx.fillRect(x + 86, y - 66, 50, 62)
    ctx.fillRect(x + 18, y - 66, 16, 26)
    ctx.beginPath()
    ctx.moveTo(x + 6, y - 8)
    ctx.lineTo(x - 22, y + 6)
    ctx.lineTo(x + 20, y + 6)
    ctx.fill()
    ctx.fillStyle = '#b8ffdc'
    ctx.fillRect(x + 98, y - 58, 26, 18)
    ctx.beginPath()
    ctx.arc(x + 4, y - 24, 8, 0, TAU)
    ctx.fill()
    for (const car of [148, 288]) {
      ctx.fillStyle = '#1b4446'
      ctx.beginPath()
      ctx.roundRect(x + car, y - 56, 130, 52, 5)
      ctx.fill()
      ctx.fillStyle = 'rgba(184, 255, 220, 0.85)'
      for (let i = 0; i < 4; i++) ctx.fillRect(x + car + 12 + i * 29, y - 46, 19, 17)
    }
    ctx.fillStyle = '#0a1c20'
    for (let i = 0; i < 12; i++) {
      ctx.beginPath()
      ctx.arc(x + 20 + i * 35, y, 9, 0, TAU)
      ctx.fill()
    }
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = `rgba(190, 245, 225, ${0.34 - i * 0.045})`
      ctx.beginPath()
      ctx.arc(x + 28 + i * 34, y - 74 - i * 7, 9 + i * 4, 0, TAU)
      ctx.fill()
    }
    ctx.restore()
  }

  private labels(ctx: Ctx) {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    for (const f of this.floats) {
      ctx.globalAlpha = Math.min(1, f.t / 0.1, (1.3 - f.t) / 0.4)
      ctx.font = `${Math.round(17 * Math.max(0.85, this.layout.size))}px ${FONT}`
      const half = ctx.measureText(f.text).width / 2 + 8
      const x = clamp(f.x, half, this.layout.w - half)
      ctx.lineWidth = 4
      ctx.strokeStyle = 'rgba(30, 12, 8, 0.85)'
      ctx.strokeText(f.text, x, f.y - f.t * 24)
      ctx.fillStyle = f.color
      ctx.fillText(f.text, x, f.y - f.t * 24)
    }
    ctx.globalAlpha = 1
  }
}

// ---------- Komponen ----------

/** Membagi layar: ruang kosong kiri/kanan poster, atau pita di bawahnya kalau layar sempit. */
function measure(main: HTMLElement, poster: HTMLElement | null): { layout: Layout; unit: number } {
  const pw = main.clientWidth
  const ph = main.clientHeight
  const box = main.getBoundingClientRect()
  const rect = poster?.getBoundingClientRect()
  const left = rect ? rect.left - box.left : pw * 0.3
  const right = rect ? rect.right - box.left : pw * 0.7
  const bottom = rect ? rect.bottom - box.top : ph * 0.8
  const wide = left >= 190
  const unit = wide ? clamp(Math.min(window.innerHeight, ph) / 720, 0.8, 1.5) : 1
  const w = pw / unit
  const h = ph / unit
  const key = [pw, ph, Math.round(left), wide ? 1 : Math.round(bottom)].join('x')
  if (wide) {
    // Poster yang lebih tinggi dari layar bisa digulir; adegan tetap di bagian layar pertama.
    const view = Math.min(h, window.innerHeight / unit)
    const horizon = Math.max(60, view * 0.46)
    const x1 = left / unit
    const x2 = right / unit
    return {
      unit,
      layout: {
        w,
        h,
        horizon,
        size: 1,
        key,
        rider: { x0: 52, x1: x1 - 46, y0: horizon + 48, y1: view - 64 },
        boss: { x0: x2 + 30, x1: w - 30, y0: horizon + 20, y1: Math.max(horizon + 40, view * 0.62) },
      },
    }
  }
  const strip = Math.max(bottom + 30, h - 128)
  return {
    unit,
    layout: { w, h, horizon: Math.max(60, Math.min(strip - 14, h - 150)), size: 0.62, key, rider: { x0: 34, x1: Math.max(70, w * 0.3 - 26), y0: strip, y1: h - 28 }, boss: { x0: w * 0.84, x1: w * 0.92, y0: strip + 14, y1: h - 44 } },
  }
}

export function HomeShowdown({ posterRef, focus }: { posterRef: RefObject<HTMLElement | null>; focus: BossId | null }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const focusRef = useRef(focus)
  focusRef.current = focus
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const main = canvas.parentElement!
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let { layout, unit } = measure(main, posterRef.current)
    const game = new Showdown(layout, focusRef.current ?? ORDER[Math.floor(Math.random() * ORDER.length)])
    const dpr = Math.min(1.5, window.devicePixelRatio || 1)
    const resize = () => {
      ;({ layout, unit } = measure(main, posterRef.current))
      canvas.width = Math.round(main.clientWidth * dpr)
      canvas.height = Math.round(main.clientHeight * dpr)
      game.resize(layout)
      if (still) paint()
    }
    const paint = () => game.draw(ctx, dpr * unit)
    let frame = 0
    let last = performance.now()
    const loop = (now: number) => {
      const dt = clamp((now - last) / 1000, 0, 0.04)
      last = now
      game.forced = focusRef.current
      game.step(dt)
      paint()
      frame = requestAnimationFrame(loop)
    }
    // Pratinjau awal: adegan sudah ramai saat pertama terlihat (dan menjadi gambar diam tanpa animasi).
    for (let i = 0; i < 150; i++) game.step(1 / 60)
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(main)
    if (posterRef.current) observer.observe(posterRef.current)
    if (!still) frame = requestAnimationFrame(loop)
    // Hanya saat pengembangan: dibaca tes browser.
    if (import.meta.env.DEV) (window as unknown as { __koboiHome?: unknown }).__koboiHome = game
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [posterRef])
  return <canvas ref={ref} className="kb-home__scene" aria-hidden="true" />
}
