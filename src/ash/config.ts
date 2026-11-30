/** Semua angka keseimbangan Kingdom of Ash. Satuan: piksel dunia, detik, kecuali disebut langkah (1/60 detik). */

export const HZ = 60
export const STEP = 1 / HZ
/** Detik → langkah simulasi. */
export const ticks = (seconds: number) => Math.round(seconds * HZ)

export const MAX_PLAYERS = 6
export const MIN_PLAYERS = 2

export const WORLD_W = 1440

export const BODY = { w: 24, h: 38 }

export const MOVE = {
  speed: 230,
  groundAccel: 1800,
  airAccel: 1000,
  friction: 2000,
  iceAccel: 620,
  iceFriction: 130,
  /** Dokumen: 520, tetapi dengan gravitasi 1100 itu hanya setinggi 123 px (di bawah jarak lapisan). */
  jump: 640,
  gravity: 1100,
  maxFall: 750,
  coyote: ticks(0.1),
  buffer: ticks(0.12),
  /** Tombol lompat dilepas saat naik: kecepatan naik dikali ini (lompatan pendek). */
  cut: 0.5,
  bounce: 930,
}

export const LAYER = {
  /** Jarak antar lapisan (px). Tinggi lompatan normal ±186 px. */
  gapMin: 100,
  gapMax: 150,
  /** Tambahan jarak dan pengali lebar saat kesulitan penuh. */
  hardGap: 14,
  hardWidth: 0.62,
  widthMin: 110,
  widthMax: 180,
  height: 28,
  retries: 10,
  /** Lapisan dibuat sampai sejauh ini di atas pemain tertinggi. */
  ahead: 1700,
  /** Lapisan per wilayah kerajaan. */
  perBiome: 22,
}

export const PLATFORM = {
  /** [kesulitan 0, kesulitan 1] */
  crumble: [ticks(1.5), ticks(0.75)],
  fallDelay: [ticks(0.5), ticks(0.22)],
  fallLife: ticks(1.6),
  fallAccel: 900,
  phaseOn: ticks(3.4),
  phaseOff: ticks(1.6),
  phaseWarn: ticks(0.8),
}

/** Kesulitan 0–1 dari nomor lapisan: mulai naik di lapisan 5, penuh di lapisan 80 (±1.000 m). */
export const hardness = (layer: number) => Math.max(0, Math.min(1, (layer - 5) / 75))

/** Duri: mulai lapisan `from`; kena = terpental dan pusing (tidak langsung mati, tapi lava mengejar). */
export const SPIKE = {
  from: 7,
  /** Peluang platform berduri di kesulitan 0 dan 1; platform rute aman memakai sebagian saja. */
  chance: [0.18, 0.62],
  safe: 0.7,
  /** Bagian lebar platform yang tertutup duri. */
  cover: [0.3, 0.5],
  /** Duri keluar-masuk muncul mulai lapisan ini. */
  timedFrom: 16,
  timed: 0.45,
  on: ticks(1.7),
  off: ticks(1.5),
  warn: ticks(0.5),
  up: 330,
  side: 250,
  hurt: ticks(1),
  stun: ticks(0.4),
}

export type PlatformType = 'normal' | 'ice' | 'crumbling' | 'phase' | 'bouncy' | 'falling'

/** Peluang tipe platform per wilayah (dijumlahkan = 1). Platform normal selalu paling umum. */
export const MIX: [PlatformType, number][][] = [
  [['normal', 0.64], ['crumbling', 0.14], ['bouncy', 0.1], ['ice', 0.04], ['phase', 0.04], ['falling', 0.04]],
  [['normal', 0.5], ['ice', 0.24], ['crumbling', 0.12], ['bouncy', 0.06], ['phase', 0.04], ['falling', 0.04]],
  [['normal', 0.46], ['phase', 0.2], ['crumbling', 0.13], ['bouncy', 0.09], ['ice', 0.06], ['falling', 0.06]],
  [['normal', 0.4], ['falling', 0.17], ['crumbling', 0.15], ['phase', 0.12], ['ice', 0.08], ['bouncy', 0.08]],
]

export const BIOMES = ['Gerbang Runtuh', 'Gua Kristal', 'Katedral Sunyi', 'Menara Takhta']

export const LAVA = {
  start: 330,
  /** [sejak detik, kecepatan px/s] */
  speeds: [[0, 38], [12, 46], [26, 56], [42, 66], [60, 76], [80, 87], [100, 98]] as [number, number][],
  /** Setelah itu terus dipercepat, supaya permainan pasti berakhir. */
  lateGain: 0.4,
  /** Lava mengejar kalau tertinggal lebih dari ini di bawah pemain tengah (median). */
  chaseGap: 430,
  chaseRate: 0.2,
  chaseMax: 30,
  /** Lebih jauh lagi: kejaran kedua yang lebih kuat, supaya lava tidak pernah terlupakan. */
  rushGap: 640,
  rushRate: 0.25,
  rushMax: 70,
  freeze: 0.12,
  surge: 2.2,
  /** Kedalaman kaki di dalam lava sebelum mati. */
  forgive: 6,
}

/** Bencana kerajaan: jaraknya `every` detik, makin rapat `closer` tiap kali sampai `least`; kekuatannya ikut naik. */
export const DISASTER = { first: 18, every: 20, closer: 1.5, least: 11, stronger: 0.1, strongest: 1.7, warn: 2.5, last: 5, meteorEvery: 0.55, meteorWarn: 0.9, meteorSpeed: 640, meteorR: 18, wind: 260 }
export type DisasterKind = 'surge' | 'meteor' | 'wind'

/** Indeks = kode power-up (0 = kosong). Ikonnya digambar di art.ts. */
export const POWERS: { name: string; desc: string; weight: number; kind: 'move' | 'attack' | 'guard' }[] = [
  { name: '', desc: '', weight: 0, kind: 'move' },
  { name: 'Lompat Ganda', desc: 'Satu lompatan ekstra di udara selama 12 detik.', weight: 14, kind: 'move' },
  { name: 'Lari Kilat', desc: 'Bergerak 45% lebih cepat selama 5 detik.', weight: 12, kind: 'move' },
  { name: 'Tinta Kutukan', desc: 'Layar semua lawan tertutup noda tinta 3 detik.', weight: 10, kind: 'attack' },
  { name: 'Gelombang Kejut', desc: 'Mementalkan lawan di sekitarmu.', weight: 11, kind: 'attack' },
  { name: 'Perisai', desc: 'Menahan satu serangan selama 12 detik.', weight: 11, kind: 'guard' },
  { name: 'Lompat Darurat', desc: 'Melesat ke atas seketika, juga di udara.', weight: 12, kind: 'move' },
  { name: 'Kait Rantai', desc: 'Terlempar ke platform di atasmu.', weight: 9, kind: 'move' },
  { name: 'Kulit Pisang', desc: 'Jebakan licin di tempatmu berdiri.', weight: 8, kind: 'attack' },
  { name: 'Tarikan Gaib', desc: 'Menarik lawan di sekitar ke arahmu.', weight: 7, kind: 'attack' },
  { name: 'Jubah Bayangan', desc: 'Hampir tak terlihat oleh lawan selama 6 detik.', weight: 6, kind: 'guard' },
  { name: 'Beku Lava', desc: 'Lava hampir berhenti 4 detik, untuk semua pemain.', weight: 6, kind: 'guard' },
]
export const P = { double: 1, speed: 2, ink: 3, shock: 4, shield: 5, leap: 6, hook: 7, trap: 8, pull: 9, invis: 10, freeze: 11 }

export const POWER = {
  /** Peluang sebuah lapisan punya power-up. */
  chance: 0.42,
  pickup: 26,
  double: ticks(12),
  speed: ticks(5),
  speedScale: 1.45,
  ink: 3,
  shield: ticks(12),
  invis: ticks(6),
  freeze: ticks(4),
  leap: 900,
  hookRange: 360,
  shockRange: 270,
  shockX: 520,
  shockY: 330,
  pullRange: 380,
  pullX: 430,
  trapLife: ticks(14),
  trapArm: ticks(0.25),
  /** Pemasang aman dari jebakannya sendiri selama ini. */
  trapOwner: ticks(2.5),
  slip: ticks(0.9),
  slipSpeed: 330,
  stun: ticks(0.35),
}

/** Menginjak kepala lawan: pelaku memantul, korban terdorong turun. */
export const STOMP = { bounce: 520, push: 320, cooldown: ticks(0.6) }

export interface Hero {
  name: string
  main: string
  dark: string
  trim: string
}
/** Penampilan saja; kemampuan semua karakter sama. */
export const HEROES: Hero[] = [
  { name: 'Ksatria Gugur', main: '#9aa7bd', dark: '#566078', trim: '#d65a5a' },
  { name: 'Penyihir Kelam', main: '#7d5bd0', dark: '#46307f', trim: '#6ff0ff' },
  { name: 'Prajurit Hampa', main: '#d8d2c0', dark: '#8f8873', trim: '#57d98b' },
  { name: 'Pengelana', main: '#3fae82', dark: '#1f6350', trim: '#f5d36b' },
  { name: 'Paladin Terkutuk', main: '#e0b24c', dark: '#8e6524', trim: '#fff3cf' },
  { name: 'Pemburu Abu', main: '#d06a3c', dark: '#7d3a22', trim: '#ffc27a' },
]
/** Warna penanda pemain (nama, panah, papan skor), berbeda untuk tiap urutan pemain. */
export const COLORS = ['#ff9d57', '#6fc8ff', '#b7e36a', '#ff7fa8', '#c9a2ff', '#ffe27a']

export type BotLevel = 'mudah' | 'sedang' | 'sulit'
/** react: jeda sebelum melompat (langkah); miss: peluang salah langkah per lompatan. */
export const BOTS: Record<BotLevel, { label: string; react: [number, number]; miss: number; use: number }> = {
  mudah: { label: 'Mudah', react: [24, 60], miss: 0.16, use: 0.03 },
  sedang: { label: 'Sedang', react: [10, 32], miss: 0.08, use: 0.06 },
  sulit: { label: 'Sulit', react: [2, 12], miss: 0.03, use: 0.12 },
}
export const BOT_NAMES = ['Aldric', 'Morwen', 'Cedric', 'Isolde', 'Garrick', 'Rowena']
