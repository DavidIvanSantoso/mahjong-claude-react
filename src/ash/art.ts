import { HEROES, type PlatformType } from './config'
import { random } from './world'

/** Semua gambar Kingdom of Ash, dibuat piksel demi piksel di kode (1 piksel seni = 2 satuan dunia). */

type Ctx = CanvasRenderingContext2D
const cache = new Map<string, HTMLCanvasElement>()

function sprite(key: string, w: number, h: number, paint: (ctx: Ctx) => void): HTMLCanvasElement {
  let canvas = cache.get(key)
  if (canvas) return canvas
  canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  paint(canvas.getContext('2d')!)
  cache.set(key, canvas)
  return canvas
}

// ---------- Karakter ----------

export type Pose = 'idle0' | 'idle1' | 'run0' | 'run1' | 'run2' | 'run3' | 'jump' | 'fall' | 'land' | 'out'
export const HERO_W = 26
export const HERO_H = 28
const INK = '#120d14'
const SKIN = '#e0b08c'

/** Karakter menghadap kanan; kaki di y = 27, tengah di x = 13. */
export function heroSprite(hero: number, pose: Pose): HTMLCanvasElement {
  return sprite(`hero-${hero}-${pose}`, HERO_W, HERO_H, (ctx) => {
    const { main, dark, trim } = HEROES[hero]
    const px = (x: number, y: number, w: number, h: number, color: string) => {
      ctx.fillStyle = color
      ctx.fillRect(x, y, w, h)
    }
    const drop = pose === 'land' ? 3 : pose === 'idle1' || pose === 'run1' || pose === 'run3' ? 1 : 0
    const t = 13 + drop
    const h = 5 + drop
    const airborne = pose === 'jump' || pose === 'fall' || pose === 'out'

    // Jubah / syal di belakang badan
    const back = { jump: [4, 9], fall: [2, 4], run0: [2, 8], run1: [1, 8], run2: [2, 8], run3: [1, 7], idle0: [5, 10], idle1: [5, 10], land: [4, 9], out: [3, 5] }[pose]
    if (hero === 0 || hero === 4 || hero === 5) {
      for (let i = 0; i < 4; i++) px(back[0] + i + (i > 1 ? 1 : 0), t + (back[1] < 6 ? -4 + i : i * 0.5), 4, back[1] < 6 ? 9 - i : 10 - i, i === 0 ? dark : hero === 4 ? '#8b3940' : hero === 0 ? '#7a2c38' : '#54402f')
    } else if (hero === 3) {
      px(back[0], t + (back[1] < 6 ? -4 : 0), 8, 2, trim)
      px(back[0] - 1, t + (back[1] < 6 ? -6 : 2), 5, 2, trim)
    }

    // Kaki
    const legs: Record<string, [number, number, number, number][]> = {
      idle0: [[9, 21, 4, 6], [14, 21, 4, 6]],
      idle1: [[9, 22, 4, 5], [14, 22, 4, 5]],
      run0: [[7, 21, 4, 5], [15, 21, 4, 6]],
      run1: [[9, 22, 4, 5], [13, 22, 4, 4]],
      run2: [[15, 21, 4, 5], [8, 21, 4, 6]],
      run3: [[13, 22, 4, 5], [9, 22, 4, 4]],
      jump: [[8, 21, 4, 5], [15, 20, 4, 4]],
      fall: [[8, 21, 4, 4], [15, 21, 4, 6]],
      land: [[7, 24, 5, 3], [15, 24, 5, 3]],
      out: [[8, 21, 4, 4], [14, 21, 4, 4]],
    }
    for (const [i, [x, y, w, hh]] of legs[pose].entries()) {
      px(x - 1, y - 1, w + 2, hh + 2, INK)
      px(x, y, w, hh, i ? main : dark)
      px(x, y + hh - 2, w + 1, 2, '#33252a')
    }

    // Badan
    px(7, t - 1, 12, 10, INK)
    px(8, t, 10, 8, main)
    px(8, t, 3, 8, dark)
    px(8, t + 5, 10, 2, hero === 1 ? trim : '#4a3430')
    if (hero === 1) {
      // Jubah penyihir melebar
      px(6, t + 6, 14, 5, INK)
      px(7, t + 6, 12, 4, main)
      px(7, t + 6, 4, 4, dark)
      px(12, t + 1, 2, 9, trim)
    } else if (hero === 0 || hero === 4) {
      px(12, t + 1, 5, 4, hero === 4 ? '#f6dc8e' : '#c2ccde')
      px(14, t + 1, 1, 4, trim)
      px(13, t + 2, 3, 1, trim)
    } else if (hero === 2) {
      for (const y of [1, 3]) px(12, t + y, 5, 1, '#6f6857')
    } else px(8, t + 1, 10, 1, trim)

    // Lengan
    const arm = airborne ? t - 3 : pose === 'run1' || pose === 'run2' ? t + 2 : t + 1
    const armX = airborne ? 18 : pose === 'run0' ? 16 : 15
    px(armX - 1, arm - 1, 5, 8, INK)
    px(armX, arm, 3, 6, main)
    px(armX, airborne ? arm : arm + 4, 3, 2, hero === 0 || hero === 4 ? trim : SKIN)
    // Senjata
    if (hero === 0) {
      px(armX + 3, arm - 5, 2, 9, '#dfe6f2')
      px(armX + 2, arm + 3, 4, 1, '#8a5a30')
    } else if (hero === 1) {
      px(armX + 3, arm - 6, 1, 15, '#7a5636')
      px(armX + 2, arm - 8, 3, 3, trim)
      px(armX + 3, arm - 8, 1, 1, '#ffffff')
    } else if (hero === 3) px(armX + 3, arm + 3, 3, 1, '#dfe6f2')
    else if (hero === 4) {
      px(armX + 2, arm, 4, 6, INK)
      px(armX + 3, arm + 1, 2, 4, '#f6dc8e')
    } else if (hero === 5) {
      px(armX + 3, arm - 3, 1, 10, '#8a5a30')
      px(armX + 4, arm - 4, 1, 2, '#8a5a30')
      px(armX + 4, arm + 6, 1, 2, '#8a5a30')
      px(armX + 5, arm - 2, 1, 8, '#d8c8a8')
    }

    // Kepala
    px(7, h - 1, 12, 10, INK)
    if (hero === 0) {
      px(8, h, 10, 8, main)
      px(8, h, 3, 8, dark)
      px(12, h + 3, 6, 2, INK)
      px(15, h + 3, 2, 1, '#ffb25e')
      px(14, h + 5, 1, 3, dark)
      px(8, h - 4, 3, 4, trim)
      px(5, h - 3, 4, 3, trim)
    } else if (hero === 1) {
      px(10, h + 2, 8, 6, '#1c1230')
      px(13, h + 4, 2, 2, trim)
      px(16, h + 4, 2, 2, trim)
      px(5, h, 16, 2, dark)
      px(8, h - 2, 10, 2, main)
      px(8, h - 2, 10, 1, trim)
      px(9, h - 4, 7, 2, main)
      px(8, h - 5, 5, 2, main)
      px(6, h - 5, 3, 1, dark)
    } else if (hero === 2) {
      px(8, h, 10, 7, main)
      px(8, h, 2, 7, dark)
      px(11, h + 3, 3, 3, INK)
      px(15, h + 3, 3, 3, INK)
      px(12, h + 4, 1, 1, trim)
      px(16, h + 4, 1, 1, trim)
      px(11, h + 7, 7, 1, dark)
      px(12, h + 7, 1, 1, INK)
      px(15, h + 7, 1, 1, INK)
    } else if (hero === 3) {
      px(8, h, 10, 8, main)
      px(7, h - 2, 8, 3, main)
      px(8, h, 3, 8, dark)
      px(12, h + 2, 6, 3, SKIN)
      px(15, h + 2, 2, 2, INK)
      px(11, h + 5, 7, 3, trim)
    } else if (hero === 4) {
      px(8, h, 10, 8, main)
      px(8, h, 3, 8, dark)
      px(12, h + 3, 6, 2, INK)
      px(15, h + 3, 2, 1, '#ff6a5a')
      px(5, h - 2, 4, 3, trim)
      px(4, h - 4, 2, 3, trim)
      px(12, h - 2, 3, 2, trim)
    } else {
      px(9, h + 2, 9, 6, SKIN)
      px(15, h + 3, 2, 2, INK)
      px(9, h + 6, 9, 2, '#6d3f28')
      px(6, h + 1, 14, 2, dark)
      px(8, h - 2, 9, 3, main)
      px(7, h - 5, 2, 5, trim)
      px(6, h - 6, 2, 3, trim)
    }
  })
}

// ---------- Platform ----------

export const PLATFORM_H = 16

const STONE: [string, string, string, string][] = [
  ['#8d7b80', '#62525c', '#483b46', '#2e2630'],
  ['#78809a', '#4e5672', '#383f58', '#242a3e'],
  ['#94859c', '#665a74', '#4a4058', '#2e2839'],
  ['#9c7a70', '#6e4f4d', '#4f3739', '#322327'],
]

/** Platform selebar `w` piksel seni; tepi atas (tempat berpijak) di y = 2. */
export function platformSprite(type: PlatformType, w: number, biome: number, variant: number): HTMLCanvasElement {
  return sprite(`plat-${type}-${w}-${biome}-${variant}`, w, PLATFORM_H + 12, (ctx) => {
    const rand = random(w * 31 + variant * 977 + biome * 7)
    const px = (x: number, y: number, pw: number, ph: number, color: string) => {
      ctx.fillStyle = color
      ctx.fillRect(Math.round(x), Math.round(y), pw, ph)
    }
    const [light, mid, low, deep] = STONE[biome]
    if (type === 'phase') {
      // Lempeng rune tembus pandang
      px(0, 2, w, 11, 'rgba(98, 58, 168, 0.55)')
      px(0, 2, w, 2, '#d9bfff')
      px(0, 12, w, 1, '#7c4fc4')
      for (let x = 5; x < w - 6; x += 9) {
        px(x, 6, 1, 5, '#c79bff')
        px(x + 1, 6 + Math.floor(rand() * 3), 3, 1, '#c79bff')
        if (rand() < 0.5) px(x + 2, 10, 2, 1, '#e8d4ff')
      }
      px(0, 2, 1, 11, '#b58aff')
      px(w - 1, 2, 1, 11, '#b58aff')
      return
    }
    if (type === 'bouncy') {
      // Genderang perang dengan kulit jingga
      px(4, 8, w - 8, 8, '#3a2230')
      for (let x = 6; x < w - 8; x += 8) {
        px(x, 8, 2, 8, '#d6a04a')
        px(x + 2, 10, 2, 2, '#8e6524')
      }
      px(2, 7, w - 4, 2, '#8e6524')
      px(1, 2, w - 2, 5, '#e2552f')
      px(1, 2, w - 2, 2, '#ffb066')
      px(4, 14, w - 8, 2, '#8e6524')
      for (let x = 8; x < w - 8; x += 14) {
        px(x, 5, 4, 1, '#ffd89a')
        px(x + 1, 4, 2, 1, '#ffd89a')
      }
      return
    }
    // Balok batu bersusun dengan tepi bawah yang rontok
    const depth = (x: number) => 11 + Math.round((Math.sin(x * 0.23 + variant) + Math.sin(x * 0.11 + variant * 2)) * 1.4)
    for (let x = 0; x < w; x++) {
      const edge = Math.min(x, w - 1 - x)
      const d = edge < 4 ? depth(x) - 4 + edge : depth(x)
      px(x, 2, 1, d, mid)
      px(x, d, 1, 2, deep)
    }
    for (let row = 0; row < 2; row++)
      for (let x = row * 7 - 4; x < w; x += 14) {
        px(Math.max(1, x), 4 + row * 5, 1, 5, low)
        if (rand() < 0.6) px(x + 3, 5 + row * 5, 3 + rand() * 5, 2, rand() < 0.5 ? low : light)
      }
    px(1, 8, w - 2, 1, low)
    px(0, 2, w, 2, light)
    for (let x = 2; x < w; x += 5 + Math.floor(rand() * 9)) px(x, 3, 2, 1, mid)
    if (type === 'ice') {
      px(0, 1, w, 4, '#a9e2fa')
      px(0, 1, w, 1, '#f1fcff')
      for (let x = 1; x < w - 2; x += 4 + Math.floor(rand() * 4)) {
        const drip = 2 + Math.floor(rand() * 8)
        px(x, 5, 3, drip, '#79bde0')
        px(x + 1, 5, 1, drip + 2, '#cdeefb')
      }
      for (let x = 6; x < w - 8; x += 13) px(x, 2, 5, 1, '#ffffff')
    } else if (type === 'crumbling') {
      px(0, 2, w, 2, '#d8a679')
      ctx.globalAlpha = 0.35
      px(0, 4, w, 8, '#a3663a')
      ctx.globalAlpha = 1
      for (let x = 7; x < w - 5; x += 11 + Math.floor(rand() * 5)) {
        px(x, 2, 1, 4, INK)
        px(x + 1, 5, 1, 3, INK)
        px(x - 1, 8, 1, 3, INK)
        px(x + 2, 7, 3, 1, INK)
      }
    } else if (type === 'falling') {
      // Besi berkarat bergantung rantai
      px(0, 2, w, 9, '#5a4540')
      px(0, 2, w, 2, '#c07b52')
      px(0, 10, w, 2, '#2b1d1f')
      for (let x = 4; x < w; x += 10) px(x, 5, 2, 2, '#a0664a')
      for (let x = Math.round(w / 2) - 12; x <= w / 2 + 12; x += 12) {
        px(x - 3, 6, 7, 1, '#ffc27a')
        px(x - 2, 7, 5, 1, '#ffc27a')
        px(x - 1, 8, 3, 1, '#ffc27a')
        px(x, 9, 1, 1, '#ffc27a')
      }
    } else {
      // Hiasan wilayah
      for (let i = 0; i < w / 14; i++) {
        const x = 2 + Math.floor(rand() * (w - 6))
        if (biome === 0) {
          px(x, 1, 3, 2, '#66804e')
          px(x + 1, 3, 1, 2 + rand() * 4, '#4a6240')
        } else if (biome === 1 && rand() < 0.5) {
          px(x, 11, 2, 4, '#5fd0e8')
          px(x + 1, 11, 1, 2, '#d8fbff')
        } else if (biome === 2 && rand() < 0.4) {
          px(x, 5, 3, 4, '#caa65a')
          px(x + 1, 6, 1, 2, deep)
        } else if (biome === 3 && rand() < 0.5) {
          px(x, 6, 4, 1, '#ff7a3c')
          px(x + 2, 7, 1, 3, '#d65a32')
        }
      }
    }
  })
}

// ---------- Ikon power-up (16 × 16) ----------

export function powerIcon(power: number): HTMLCanvasElement {
  return sprite(`power-${power}`, 16, 16, (ctx) => {
    const px = (x: number, y: number, w: number, h: number, color: string) => {
      ctx.fillStyle = color
      ctx.fillRect(x, y, w, h)
    }
    const rows = (art: string[], colors: Record<string, string>) => art.forEach((row, y) => [...row].forEach((c, x) => colors[c] && px(x, y, 1, 1, colors[c])))
    switch (power) {
      case 1:
        for (const y of [2, 8]) for (let i = 0; i < 5; i++) px(7 - i, y + i, 2 + i * 2, i === 4 ? 1 : 2, i < 2 ? '#e8ffd0' : '#8fd64f')
        break
      case 2:
        rows(['', '.....yyyyy', '....yyyyy', '...yyyyy', '..yyyyy', '.yyyyyyyyyy', '.yyyyyyyyy', '.....yyyy', '....wyyy', '....yyy', '...yyy', '...yy', '..yy', '..y'], { y: '#ffd84a', w: '#fff6c8' })
        break
      case 3:
        rows(['', '.....pppp', '...pppppppp', '..pppppppppp', '..pppppppppp', '..ppwwppwwpp', '..ppwkppwkpp', '..pppppppppp', '...pppppppp', '..pppppppppp', '.pp.pp.pp.pp', '.p..p..p...p', '.pp.pp..p.pp', '.....p..pp'], { p: '#5a3f8a', w: '#ffffff', k: '#120d14' })
        break
      case 4:
        ctx.strokeStyle = '#ff9a4a'
        ctx.lineWidth = 2
        for (const r of [3, 6.5]) {
          ctx.beginPath()
          ctx.arc(8, 8, r, 0, Math.PI * 2)
          ctx.stroke()
        }
        px(7, 7, 2, 2, '#fff1c8')
        break
      case 5:
        rows(['', '..bbbbbbbbbbbb', '..bwwwwwbbbbdb', '..bwbbbbwbbbdb', '..bwbbbbwbbbdb', '..bwwwwwwwwwdb', '..bbbbbbwbbbdb', '..bbbbbbwbbbdb', '...bbbbbwbbdb', '...bbbbbwbbdb', '....bbbbwbdb', '.....bbbbdb', '......bbdb', '.......bb'], { b: '#5aa0e8', w: '#d8f0ff', d: '#2f62a8' })
        break
      case 6:
        rows(['', '.......w', '......www', '.....wwwww', '....wwwwwww', '...wwwwwwwww', '......ooo', '......ooo', '......ooo', '......rrr', '.....rr.rr', '.....r.r.r', '......r.r', '.....r.r.r'], { w: '#fff1c8', o: '#f4a34b', r: '#d65a32' })
        break
      case 7:
        rows(['', '...ggg', '..g...g', '..g...g', '...ggg', '....gg', '.....ggg', '......g.g', '.......ggg', '..........g', '.w.....w..gg', '.w.....w...g', '.ww...ww..gg', '..wwwww..gg', '...www'], { g: '#b8b4c4', w: '#f0ecff' })
        break
      case 8:
        rows(['', '........bb', '........yy', '.......yyw', '......yyyw', '......yyww', '.....yyyy', '....yyyyyy', '..yyyyyyyyy', '.yyywyyywyyy', 'yyyw.yyy.wyyy', 'yyw..yyw..wyy', '.y...yy....y', '......y'], { y: '#ffdc48', w: '#fff6c0', b: '#6a4420' })
        break
      case 9:
        ctx.strokeStyle = '#c99bff'
        ctx.lineWidth = 2
        ctx.beginPath()
        for (let a = 0; a < 12; a += 0.2) ctx.lineTo(8 + Math.cos(a) * a * 0.58, 8 + Math.sin(a) * a * 0.58)
        ctx.stroke()
        px(7, 7, 2, 2, '#ffffff')
        break
      case 10:
        rows(['', '.....cccccc', '....cccccccc', '...cckkkkkkcc', '...ckkkkkkkkc', '...ckwkkkwkkc', '...ckkkkkkkkc', '...cckkkkkkcc', '..cccckkkkccc', '..cccccccccccc', '.ccccdccccdccc', '.ccccdccccdccc', '.ccc.dcccc.dcc', '.cc...cc....c'], { c: '#4d5a78', k: '#141824', w: '#9fd8ff', d: '#343f5a' })
        break
      case 11:
        for (const [x, y, w, h] of [[7, 1, 2, 14], [1, 7, 14, 2], [3, 3, 2, 2], [11, 3, 2, 2], [3, 11, 2, 2], [11, 11, 2, 2], [5, 5, 2, 2], [9, 5, 2, 2], [5, 9, 2, 2], [9, 9, 2, 2], [5, 2, 6, 1], [5, 13, 6, 1], [2, 5, 1, 6], [13, 5, 1, 6]]) px(x, y, w, h, '#bdeeff')
        px(7, 7, 2, 2, '#ffffff')
    }
  })
}

const urls = new Map<string, string>()
/** Gambar untuk elemen <img> (HUD, panduan, pilihan karakter). */
export function spriteUrl(kind: 'power' | 'hero', index: number): string {
  const key = `${kind}${index}`
  if (!urls.has(key)) urls.set(key, (kind === 'power' ? powerIcon(index) : heroSprite(index, 'idle0')).toDataURL())
  return urls.get(key)!
}
export function platformUrl(type: PlatformType): string {
  if (!urls.has(type)) urls.set(type, platformSprite(type, 64, 0, 1).toDataURL())
  return urls.get(type)!
}

// ---------- Latar paralaks per wilayah ----------

export const TILE_W = 480
export const TILE_H = 400

export const SKY: [string, string, string][] = [
  ['#1a1722', '#33232e', '#5f2f33'],
  ['#0c1220', '#14213a', '#1f3350'],
  ['#17102a', '#2a1a44', '#482a58'],
  ['#1b0e16', '#3d1620', '#7a2c28'],
]

/** Lapisan jauh (0) dan dekat (1). Keduanya bisa disambung ke segala arah. */
export function backdrop(biome: number, depth: 0 | 1): HTMLCanvasElement {
  return sprite(`bg-${biome}-${depth}`, TILE_W, TILE_H, (ctx) => {
    const rand = random(biome * 101 + depth * 17 + 5)
    const px = (x: number, y: number, w: number, h: number, color: string) => {
      ctx.fillStyle = color
      // Gambar ulang di sisi seberang supaya sambungannya mulus.
      for (const ox of [0, -TILE_W, TILE_W]) for (const oy of [0, -TILE_H, TILE_H]) ctx.fillRect(Math.round(x + ox), Math.round(y + oy), Math.ceil(w), Math.ceil(h))
    }
    /** Lengkung runcing gotik; (x, y) = kiri atas. */
    const arch = (x: number, y: number, w: number, h: number, color: string) => {
      for (let i = 0; i < w / 2; i++) {
        const top = Math.round(Math.pow(1 - i / (w / 2), 1.7) * w * 0.8)
        px(x + i, y + top, 1, h - top, color)
        px(x + w - 1 - i, y + top, 1, h - top, color)
      }
    }
    const bricks = (x: number, y: number, w: number, h: number, color: string, chance: number) => {
      for (let by = y; by < y + h; by += 8) for (let bx = x + ((by / 8) % 2) * 8; bx < x + w - 8; bx += 16) if (rand() < chance) px(bx, by, 13, 6, color)
    }
    const chain = (x: number, y: number, n: number, color: string) => {
      for (let i = 0; i < n; i++) px(x + (i % 2 ? 1 : 0), y + i * 4, i % 2 ? 1 : 3, 4, color)
    }
    if (biome === 0) {
      if (!depth) {
        // Menara kejauhan dengan jendela menyala
        for (const [x, w, c] of [[20, 70, '#2a212c'], [150, 46, '#271e2a'], [235, 92, '#2d232d'], [375, 60, '#281f2a']] as const) {
          px(x, 0, w, TILE_H, c)
          px(x, 0, 4, TILE_H, '#3a2c36')
          for (let y = 12; y < TILE_H; y += 66) {
            px(x - 5, y, w + 10, 7, '#3a2c36')
            for (let k = 10; k < w - 12; k += 24) {
              const lit = rand() < 0.35
              arch(x + k, y + 16, 10, 24, lit ? '#b0602f' : '#150f18')
              if (lit) px(x + k + 3, y + 28, 4, 8, '#f4a34b')
            }
          }
        }
      } else {
        // Tembok kastel runtuh dengan lengkung besar
        for (const [x, y] of [[0, 0], [250, 170]]) {
          px(x, y, 150, 190, '#231b26')
          bricks(x, y, 150, 190, '#2e2430', 0.6)
          arch(x + 40, y + 30, 66, 160, '#171220')
          px(x, y - 6, 152, 8, '#40323e')
          for (let k = 0; k < 150; k += 30) px(x + k, y - 18, 16, 14, '#32273a')
          for (let k = 0; k < 8; k++) px(x + 138 + k * 2, y + 10 + k * 22 + rand() * 10, 14 - k, 20, '#231b26')
          chain(x + 70, y + 40, 14, '#4b3b45')
          px(x + 12, y + 50, 18, 60, '#7a2c38')
          px(x + 12, y + 108, 6, 8, '#7a2c38')
          px(x + 24, y + 108, 6, 8, '#7a2c38')
          px(x + 18, y + 66, 6, 18, '#c9974a')
        }
      }
    } else if (biome === 1) {
      const rock = (x: number, y: number, r: number, color: string) => {
        for (let i = -r; i < r; i++) {
          const half = Math.sqrt(r * r - i * i) * (0.8 + rand() * 0.2)
          px(x - half, y + i, half * 2, 1, color)
        }
      }
      for (let i = 0; i < (depth ? 16 : 26); i++) rock(rand() * TILE_W, rand() * TILE_H, 18 + rand() * 42, depth ? (i % 2 ? '#0e1728' : '#132036') : i % 2 ? '#13203a' : '#182844')
      for (let i = 0; i < (depth ? 13 : 8); i++) {
        // Gugus kristal bercahaya
        const x = rand() * TILE_W
        const y = rand() * TILE_H
        const colors = [['#2d8ba8', '#7ce4f5', '#e0fdff'], ['#5a4ab0', '#a58cff', '#ece2ff'], ['#2a7f7a', '#63dcc0', '#dffff4']][i % 3]
        for (const [dx, h] of [[-9, 14], [0, 26], [8, 18], [15, 9]]) {
          const tall = depth ? h : h * 0.6
          for (let k = 0; k < tall; k++) {
            const w = Math.min(6, k * 0.8 + 1)
            px(x + dx - w / 2, y - tall + k, w, 1, colors[0])
            px(x + dx - w / 2, y - tall + k, w / 2, 1, colors[1])
          }
          px(x + dx - 1, y - tall + 3, 1, tall * 0.4, colors[2])
        }
      }
      if (depth)
        for (let i = 0; i < 12; i++) {
          const x = rand() * TILE_W
          const y = rand() * TILE_H
          const long = 40 + rand() * 50
          for (let k = 0; k < long; k++) px(x - (long - k) / 9, y + k, (long - k) / 4.5, 1, '#1b2b46')
        }
    } else if (biome === 2) {
      if (!depth) {
        // Kaca patri tinggi
        px(0, 0, TILE_W, TILE_H, '#1d1430')
        for (const x of [30, 190, 350]) {
          arch(x - 8, 20, 106, 350, '#37274e')
          arch(x, 32, 90, 330, '#120b20')
          const hues = [['#8a3a5c', '#c96a4a', '#e2a553'], ['#3a4f9c', '#5a8ac9', '#8fd0e0'], ['#5a3a94', '#9a5ac0', '#d89ae0']][(x - 30) / 160]
          for (let y = 64; y < 356; y += 17)
            for (let k = 0; k < 5; k++)
              if (rand() < 0.85) px(x + 6 + k * 16, y, 13, 14, hues[Math.floor(rand() * 3)] + (rand() < 0.5 ? '99' : 'cc'))
          px(x + 43, 40, 4, 320, '#37274e')
          px(x, 200, 90, 4, '#37274e')
        }
      } else {
        for (const x of [0, 240]) {
          // Pilar beralur dan lilin gantung
          px(x, 0, 46, TILE_H, '#221837')
          for (let k = 5; k < 44; k += 9) px(x + k, 0, 3, TILE_H, '#31244c')
          for (const y of [60, 260]) {
            px(x - 8, y, 62, 12, '#443363')
            px(x - 5, y + 12, 56, 6, '#31244c')
          }
          chain(x + 140, 0, 34, '#54406f')
          px(x + 112, 136, 60, 4, '#8a6a3a')
          for (let k = 0; k < 4; k++) {
            px(x + 116 + k * 17, 126, 3, 10, '#d8ccb0')
            px(x + 116 + k * 17, 121, 3, 5, '#ffc25e')
          }
        }
      }
    } else if (!depth) {
      // Awan badai dan menara runcing
      for (let i = 0; i < 26; i++) {
        const x = rand() * TILE_W
        const y = rand() * TILE_H
        for (let k = 0; k < 4; k++) px(x + k * 12 - rand() * 20, y + k * 4, 50 + rand() * 50, 6, i % 2 ? '#4a1c26' : '#38151f')
      }
      for (const [x, w] of [[60, 34], [210, 50], [380, 40]]) {
        px(x, 0, w, TILE_H, '#26101a')
        px(x, 0, 4, TILE_H, '#4a2028')
        for (let y = 30; y < TILE_H; y += 74) {
          arch(x + w / 2 - 5, y, 10, 26, '#ff7a3c')
          px(x - 4, y + 40, w + 8, 5, '#3a1822')
        }
      }
    } else {
      for (const x of [0, 260]) {
        // Pilar takhta dengan panji dan emas
        px(x, 0, 60, TILE_H, '#2a121c')
        bricks(x, 0, 60, TILE_H, '#3a1a24', 0.7)
        px(x, 0, 5, TILE_H, '#5a2a2c')
        for (const y of [20, 220]) {
          px(x - 8, y, 76, 10, '#8a5a30')
          px(x - 8, y, 76, 2, '#d8a04a')
          px(x + 14, y + 24, 32, 110, '#8b2230')
          px(x + 14, y + 24, 3, 110, '#c9974a')
          px(x + 43, y + 24, 3, 110, '#c9974a')
          for (let k = 0; k < 8; k++) px(x + 14 + k, y + 134, 1, 8 - k, '#8b2230')
          for (let k = 0; k < 8; k++) px(x + 45 - k, y + 134, 1, 8 - k, '#8b2230')
          // Mahkota
          px(x + 22, y + 66, 16, 8, '#e0b24c')
          for (const k of [0, 6, 12]) px(x + 22 + k, y + 59, 4, 8, '#e0b24c')
          px(x + 29, y + 69, 2, 2, '#8b2230')
        }
      }
    }
  })
}
