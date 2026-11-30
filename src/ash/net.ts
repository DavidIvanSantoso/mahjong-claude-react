import Peer, { type DataConnection } from 'peerjs'
import { useEffect, useRef, useState } from 'react'
import { CONNECT_TIMEOUT_MS, iceDetail, PEER_OPTIONS } from '../net/ice'
import { randomCode, type RoomError } from '../net/online'
import { BOT_NAMES, HEROES, HZ, LAVA, LAYER, MAX_PLAYERS, MIN_PLAYERS, type BotLevel } from './config'
import { Interpolator, packViews, unpackView, viewOf, type Frame } from './frame'
import { EV, HIT, Match, meteorY, type GameEvent, type Meteor, type Result, type RosterEntry, type Trap } from './match'
import { isBits, packBody, spawnBody, stepBody, unpackBody, type Body } from './sim'
import { randomSeed, World } from './world'

/**
 * Room online Kingdom of Ash (topologi bintang, host berwenang), dengan pola yang sama seperti LABIRIN.
 *
 * - Tamu hanya mengirim tombol per langkah (`input`), tidak pernah posisi. Host menjalankannya dengan sim.ts,
 *   dibatasi jam host supaya tidak bisa dipercepat.
 * - `state` (20× per detik): posisi semua pemain, lava, dan kejadian (platform diinjak, power-up, serangan,
 *   gugur). Salurannya andal dan berurutan, jadi kejadian tidak hilang. Platform sendiri dibuat dari seed.
 * - Tamu memprediksi geraknya sendiri lalu menyamakan dengan host; pemain lain diinterpolasi.
 * - Terputus saat bertanding = gugur. Host hilang = pertandingan berakhir.
 */

export const PROTOCOL = 2
const NAME_MAX = 16
const COUNTDOWN_MS = 4000
const STATE_MS = 50
const INPUT_MS = 33
/** Tamu boleh mendahului jam host sebanyak ini (langkah). */
const STEP_SLACK = 20
/** Pemain yang inputnya tertinggal lebih dari ini digerakkan tanpa tombol. */
const MAX_LAG = 45
const INTERP_DELAY_MS = 110
const MAX_BATCH = 120
const PING_MS = 2000
const GUEST_TIMEOUT_MS = 6000
const HOST_TIMEOUT_MS = 8000

export interface LobbyPlayer {
  name: string
  hero: number
  connected: boolean
  ready: boolean
  wins: number
}
export interface LobbyInfo {
  players: LobbyPlayer[]
  bots: number
  botLevel: BotLevel
}
export interface MatchInfo {
  id: number
  seed: number
  roster: RosterEntry[]
  phase: 'countdown' | 'play' | 'over'
  countdownLeft: number
  elapsed: number
  result: Result | null
  /** Keadaan dinamis untuk pemain yang menyambung ulang di tengah pertandingan. */
  touched: [number, number][]
  taken: number[]
  traps: Trap[]
}

export type HostMessage =
  | { v: number; type: 'sync'; seat: number; lobby: LobbyInfo; match: MatchInfo | null }
  | { v: number; type: 'state'; id: number; tick: number; lava: number; speed: number; frozen: boolean; pos: number[]; me: number[] | null; ack: number; ev: GameEvent[] }
  | { v: number; type: 'rejected'; reason: 'started' | 'full' | 'version' }
  | { v: number; type: 'ping' }
export type GuestMessage =
  | { v: number; type: 'join'; name: string; hero: number; token: string }
  | { v: number; type: 'ready'; ready: boolean }
  | { v: number; type: 'hero'; hero: number }
  | { v: number; type: 'input'; id: number; seq: number; bits: number[] }
  | { v: number; type: 'ping' }

export type AshError = RoomError | { code: 'version' }

export interface RoomSnapshot {
  status: 'connecting' | 'ready' | 'error'
  error: AshError | null
  code: string
  lobby: LobbyInfo
  seat: number
  match: MatchInfo | null
  /** Pemain perangkat ini dalam pertandingan (null = menonton). */
  player: number | null
  /** Kapan mulai menurut jam perangkat ini (performance.now). */
  goAt: number | null
}
export interface AshRoom extends RoomSnapshot {
  isHost: boolean
  sample: (now: number, bits: number) => Frame | null
  setReady: (ready: boolean) => void
  setHero: (hero: number) => void
  configure: (bots: number, level: BotLevel) => void
  canStart: boolean
  start: () => void
  toLobby: () => void
  retry: () => void
}

const EMPTY_LOBBY: LobbyInfo = { players: [], bots: 0, botLevel: 'sedang' }
const emptySnapshot = (code: string): RoomSnapshot => ({ status: 'connecting', error: null, code, lobby: EMPTY_LOBBY, seat: 0, match: null, player: null, goAt: null })
const peerId = (code: string) => `ash-claude-room-${code}`
const playerOf = (roster: RosterEntry[], seat: number) => {
  const i = roster.findIndex((entry) => entry.seat === seat)
  return i < 0 ? null : i
}

/** Pemain + bot cukup untuk mulai, dan semua tamu siap (setelah pertandingan tidak perlu menunggu Siap). */
export function readyToStart(lobby: LobbyInfo, match: { phase: string } | null): boolean {
  if (match && match.phase !== 'over') return false
  const present = lobby.players.filter((player) => player.connected)
  return present.length + lobby.bots >= MIN_PLAYERS && (match !== null || present.every((player) => player.ready))
}

// ---------- Host ----------

interface Seat {
  name: string
  hero: number
  token: string
  conn: DataConnection | null
  ready: boolean
  wins: number
  seen: number
}

class HostRoom {
  private peer: Peer
  private seats: Seat[]
  private bots = 0
  private botLevel: BotLevel = 'sedang'
  private game: { id: number; match: Match; goAt: number; started: boolean; interp: Interpolator; unsent: GameEvent[]; local: GameEvent[] } | null = null
  private matchId = 0
  private bits = 0
  private loop: ReturnType<typeof setInterval>
  private lastState = 0
  private lastPing = 0
  private announced = ''
  private status: RoomSnapshot['status'] = 'connecting'
  private error: AshError | null = null

  constructor(
    private code: string,
    name: string,
    hero: number,
    private onChange: (snapshot: RoomSnapshot) => void,
  ) {
    this.seats = [{ name, hero, token: '', conn: null, ready: true, wins: 0, seen: 0 }]
    this.peer = new Peer(peerId(code), PEER_OPTIONS)
    this.peer.on('open', () => {
      this.status = 'ready'
      this.publish()
    })
    this.peer.on('connection', (conn) => this.accept(conn))
    this.peer.on('disconnected', () => {
      if (!this.peer.destroyed) this.peer.reconnect()
    })
    this.peer.on('error', (err) => {
      if (this.status !== 'connecting') return
      this.status = 'error'
      this.error = err.type === 'unavailable-id' ? { code: 'id-taken' } : { code: 'host-failed', detail: err.type }
      this.publish()
    })
    this.loop = setInterval(() => this.tick(), 1000 / 60)
    this.publish()
  }

  private playing() {
    return this.game !== null && !this.game.match.result
  }

  private accept(conn: DataConnection) {
    conn.on('data', (raw) => {
      const message = raw as GuestMessage
      if (!message || typeof message !== 'object') return
      if (message.v !== PROTOCOL) {
        if (message.type === 'join') conn.send({ v: PROTOCOL, type: 'rejected', reason: 'version' } satisfies HostMessage)
        return
      }
      const seat = this.seats.findIndex((s) => s.conn === conn)
      if (seat > 0) this.seats[seat].seen = performance.now()
      if (message.type === 'join') this.join(conn, message)
      else if (seat < 1) return
      else if (message.type === 'ready' && !this.playing()) {
        this.seats[seat].ready = message.ready === true
        this.publish()
      } else if (message.type === 'hero') this.setHero(message.hero, seat)
      else if (message.type === 'input') this.input(seat, message)
    })
    conn.on('close', () => this.drop(conn))
    conn.on('error', () => this.drop(conn))
  }

  private join(conn: DataConnection, message: { name: unknown; hero: unknown; token: unknown }) {
    const token = typeof message.token === 'string' ? message.token.slice(0, 64) : ''
    const returning = token ? this.seats.findIndex((seat, i) => i > 0 && seat.token === token) : -1
    if (returning > 0) {
      this.seats[returning].conn = conn
      this.seats[returning].seen = performance.now()
    } else if (!token || this.playing() || this.seats.length >= MAX_PLAYERS) {
      conn.send({ v: PROTOCOL, type: 'rejected', reason: this.playing() ? 'started' : 'full' } satisfies HostMessage)
      return
    } else {
      const name = String(message.name ?? '').trim().slice(0, NAME_MAX)
      const used = this.seats.map((seat) => seat.hero)
      // Karakter pilihan tamu kalau masih bebas, supaya pemain mudah dibedakan; di lobi boleh diganti apa saja.
      const wish = typeof message.hero === 'number' && HEROES[message.hero] && !used.includes(message.hero) ? message.hero : -1
      const hero = wish >= 0 ? wish : Math.max(0, HEROES.findIndex((_, i) => !used.includes(i)))
      this.seats.push({ name: name || `Pemain ${this.seats.length + 1}`, hero, token, conn, ready: false, wins: 0, seen: performance.now() })
    }
    this.trimBots()
    this.publish()
  }

  private drop(conn: DataConnection) {
    const index = this.seats.findIndex((seat) => seat.conn === conn)
    if (index < 1) return
    if (this.game) {
      this.seats[index].conn = null
      this.forfeit(index)
    } else this.seats.splice(index, 1)
    this.publish()
  }

  private forfeit(seat: number) {
    const player = this.game ? playerOf(this.game.match.roster, seat) : null
    if (player !== null && this.playing()) this.game!.match.forfeit(player)
  }

  private connected(seat: number): boolean {
    const entry = this.seats[seat]
    return seat === 0 || (Boolean(entry?.conn?.open) && performance.now() - entry.seen < GUEST_TIMEOUT_MS)
  }

  private prune() {
    this.seats = this.seats.filter((seat, i) => {
      if (this.connected(i)) return true
      seat.conn?.close()
      return false
    })
  }

  private trimBots() {
    this.bots = Math.max(0, Math.min(this.bots, MAX_PLAYERS - this.seats.length))
  }

  setHero(hero: unknown, seat = 0) {
    if (this.playing() || typeof hero !== 'number' || !HEROES[hero]) return
    this.seats[seat].hero = hero
    this.publish()
  }

  configure(bots: number, level: BotLevel) {
    if (this.playing()) return
    this.bots = bots
    this.botLevel = level
    this.trimBots()
    this.publish()
  }

  start() {
    if (!readyToStart(this.lobby(), this.info())) return
    this.prune()
    this.trimBots()
    const roster: RosterEntry[] = this.seats.map((seat, i) => ({ name: seat.name, hero: seat.hero, seat: i }))
    for (let i = 0; i < this.bots; i++) {
      const free = HEROES.findIndex((_, hero) => !roster.some((entry) => entry.hero === hero))
      roster.push({ name: BOT_NAMES[i], hero: Math.max(0, free), seat: -1, bot: this.botLevel })
    }
    if (roster.length < MIN_PLAYERS) return this.publish()
    this.game = { id: ++this.matchId, match: new Match(randomSeed(), roster), goAt: performance.now() + COUNTDOWN_MS, started: false, interp: new Interpolator(INTERP_DELAY_MS), unsent: [], local: [] }
    this.publish()
  }

  toLobby() {
    if (!this.game?.match.result) return
    this.game = null
    this.prune()
    this.seats.forEach((seat, i) => (seat.ready = i === 0))
    this.publish()
  }

  private input(seat: number, message: { id: unknown; seq: unknown; bits: unknown }) {
    const game = this.game
    const now = performance.now()
    if (!game || message.id !== game.id || game.match.result || now < game.goAt) return
    const player = playerOf(game.match.roster, seat)
    if (player === null || !Number.isInteger(message.seq) || (message.seq as number) < 0) return
    if (!Array.isArray(message.bits) || message.bits.length > MAX_BATCH || !message.bits.every(isBits)) return
    const limit = Math.floor(((now - game.goAt) / 1000) * HZ) + STEP_SLACK
    const { match } = game
    message.bits.forEach((bits: number, k) => {
      const at = (message.seq as number) + k
      // Langkah yang sudah lewat diabaikan; yang terlewat dianggap diam.
      if (at < match.next[player] || at >= limit) return
      while (match.next[player] < at) match.stepPlayer(player, 0)
      match.stepPlayer(player, bits)
    })
  }

  /** Menjalankan dunia sampai waktu sekarang. */
  private advance(now: number) {
    const game = this.game
    if (!game || now < game.goAt) return
    const { match } = game
    const due = Math.floor(((now - game.goAt) / 1000) * HZ)
    while (!match.result && match.tick < due) {
      if (match.bodies[0].alive) match.stepPlayer(0, this.bits)
      match.advance(MAX_LAG)
    }
    const events = match.drain()
    game.unsent.push(...events)
    game.local.push(...events)
  }

  sample(now: number, bits: number): Frame | null {
    this.bits = bits
    const game = this.game
    if (!game) return null
    const { match } = game
    const from = match.tick
    this.advance(now)
    const events = game.local
    game.local = []
    return {
      world: match.world,
      tick: match.tick || Math.min(0, Math.floor(((now - game.goAt) / 1000) * HZ)),
      lava: match.lava,
      frozen: match.freeze > 0,
      players: match.bodies.map((b, i) => (match.roster[i].seat > 0 && !match.result && b.alive ? (game.interp.sample(now, i) ?? viewOf(b)) : viewOf(b))),
      traps: match.traps,
      meteors: match.meteors,
      events,
      consumed: match.tick > from,
    }
  }

  private tick() {
    const now = performance.now()
    if (now - this.lastPing >= 1000) {
      this.lastPing = now
      this.seats.forEach((seat, i) => {
        if (i > 0 && !this.connected(i)) this.forfeit(i)
        else if (seat.conn?.open && !this.playing()) seat.conn.send({ v: PROTOCOL, type: 'ping' } satisfies HostMessage)
      })
      if (this.status2() !== this.announced) this.publish()
    }
    const game = this.game
    if (!game) return
    const wasOver = this.lastResult === game.match.result && game.match.result !== null
    if (wasOver) return
    this.advance(now)
    if (!game.started && now >= game.goAt) {
      game.started = true
      this.publish()
    }
    if (now - this.lastState >= STATE_MS || game.match.result) this.broadcast(now)
    if (game.match.result) {
      this.lastResult = game.match.result
      const winner = game.match.result.winner
      const seat = winner < 0 ? undefined : this.seats[game.match.roster[winner].seat]
      if (seat) seat.wins++
      this.publish()
    }
  }
  private lastResult: Result | null = null
  private status2() {
    return this.seats.map((_, i) => (this.connected(i) ? 1 : 0)).join('')
  }

  private broadcast(now: number) {
    const game = this.game!
    const { match } = game
    this.lastState = now
    const pos = packViews(match.bodies)
    game.interp.push(now, pos)
    const ev = game.unsent
    game.unsent = []
    this.seats.forEach((seat, i) => {
      if (i === 0 || !seat.conn?.open) return
      const player = playerOf(match.roster, i)
      seat.conn.send({
        v: PROTOCOL,
        type: 'state',
        id: game.id,
        tick: match.tick,
        lava: Math.round(match.lava * 10) / 10,
        speed: Math.round(match.lavaSpeed * 10) / 10,
        frozen: match.freeze > 0,
        pos,
        me: player === null ? null : packBody(match.bodies[player]),
        ack: player === null ? -1 : match.next[player] - 1,
        ev,
      } satisfies HostMessage)
    })
  }

  private lobby(): LobbyInfo {
    return {
      players: this.seats.map((seat, i) => ({ name: seat.name, hero: seat.hero, connected: this.connected(i), ready: seat.ready, wins: seat.wins })),
      bots: this.bots,
      botLevel: this.botLevel,
    }
  }

  private info(): MatchInfo | null {
    const game = this.game
    if (!game) return null
    const now = performance.now()
    const { match } = game
    return {
      id: game.id,
      seed: match.seed,
      roster: match.roster,
      phase: match.result ? 'over' : game.started ? 'play' : 'countdown',
      countdownLeft: Math.max(0, game.goAt - now),
      elapsed: Math.max(0, now - game.goAt),
      result: match.result,
      touched: [...match.world.touched].filter(([id]) => (match.world.get(id)?.y ?? 0) < match.lava + 900),
      taken: [...match.world.taken],
      traps: match.traps.map(({ id, platform, dx }) => ({ id, platform, dx })),
    }
  }

  private publish() {
    const lobby = this.lobby()
    const match = this.info()
    this.announced = this.status2()
    this.seats.forEach((seat, i) => {
      if (i > 0 && seat.conn?.open) seat.conn.send({ v: PROTOCOL, type: 'sync', seat: i, lobby, match } satisfies HostMessage)
    })
    this.onChange({ status: this.status, error: this.error, code: this.code, lobby, seat: 0, match, player: this.game ? 0 : null, goAt: this.game?.goAt ?? null })
  }

  destroy() {
    clearInterval(this.loop)
    this.onChange = () => {}
    this.peer.destroy()
  }
}

// ---------- Tamu ----------

/** Token acak per room, disimpan per tab supaya refresh bisa kembali ke kursi yang sama. */
function guestToken(code: string): string {
  const key = `ash-token:${code}`
  const fresh = Math.random().toString(36).slice(2) + Date.now().toString(36)
  try {
    const saved = sessionStorage.getItem(key)
    if (saved) return saved
    sessionStorage.setItem(key, fresh)
  } catch {
    // sessionStorage bisa diblokir; token tetap berlaku selama tab tidak di-refresh.
  }
  return fresh
}

interface GuestGame {
  id: number
  world: World
  player: number | null
  count: number
  goAt: number
  /** Hasil prediksi gerak sendiri. */
  body: Body | null
  next: number
  /** Input yang sudah dijalankan tapi belum diakui host. */
  pending: Map<number, number>
  unsent: number[]
  unsentFrom: number
  lastSend: number
  /** Platform yang menurut prediksi sudah diinjak, menunggu kepastian host. */
  guessed: Map<number, number>
  offset: { x: number; y: number }
  lastFrame: number
  interp: Interpolator
  lava: { y: number; speed: number; at: number; shown: number }
  frozen: boolean
  traps: Trap[]
  meteors: Meteor[]
  events: GameEvent[]
  over: boolean
}

class GuestRoom {
  private peer: Peer
  private conn: DataConnection | null = null
  private connectTimer: ReturnType<typeof setTimeout>
  private snapshot: RoomSnapshot
  private game: GuestGame | null = null
  private heard = performance.now()
  private sent = 0
  private pulse: ReturnType<typeof setInterval> | undefined

  constructor(
    code: string,
    name: string,
    private hero: number,
    private onChange: (snapshot: RoomSnapshot) => void,
  ) {
    this.snapshot = emptySnapshot(code)
    this.connectTimer = setTimeout(() => {
      void iceDetail(this.conn).then((detail) => this.fail({ code: 'unreachable', detail }))
    }, CONNECT_TIMEOUT_MS)
    this.peer = new Peer(PEER_OPTIONS)
    this.peer.on('open', () => {
      const conn = this.peer.connect(peerId(code), { reliable: true, serialization: 'json' })
      this.conn = conn
      conn.on('open', () => {
        clearTimeout(this.connectTimer)
        this.heard = performance.now()
        this.send({ v: PROTOCOL, type: 'join', name, hero: this.hero, token: guestToken(code) })
        this.pulse = setInterval(() => this.heartbeat(), 1000)
      })
      conn.on('data', (raw) => {
        this.heard = performance.now()
        this.receive(raw as HostMessage)
      })
      conn.on('close', () => this.fail({ code: 'host-lost' }))
    })
    this.peer.on('error', (err) => this.fail(err.type === 'peer-unavailable' ? { code: 'not-found' } : { code: 'connect-failed', detail: err.type }))
    this.update({})
  }

  private receive(message: HostMessage) {
    if (!message || typeof message !== 'object') return
    if (message.v !== PROTOCOL) return this.fail({ code: 'version' })
    if (message.type === 'rejected') return this.fail({ code: message.reason })
    if (message.type === 'sync') this.sync(message)
    else if (message.type === 'state') this.state(message)
  }

  private sync({ match: info, seat, lobby }: Extract<HostMessage, { type: 'sync' }>) {
    const now = performance.now()
    if (!info) this.game = null
    else if (this.game?.id !== info.id) {
      const world = new World(info.seed)
      for (const [id, at] of info.touched) world.touched.set(id, at)
      for (const id of info.taken) world.taken.add(id)
      const goAt = info.phase === 'countdown' ? now + info.countdownLeft : now - info.elapsed
      const player = playerOf(info.roster, seat)
      const next = Math.max(0, Math.floor(((now - goAt) / 1000) * HZ))
      this.game = {
        id: info.id,
        world,
        player,
        count: info.roster.length,
        goAt,
        // Masuk di tengah pertandingan = menonton, menunggu keadaan dari host.
        body: player === null ? null : { ...spawnBody(player, info.roster.length), alive: info.phase === 'countdown' ? 1 : 0 },
        next,
        pending: new Map(),
        unsent: [],
        unsentFrom: next,
        lastSend: now,
        guessed: new Map(),
        offset: { x: 0, y: 0 },
        lastFrame: now,
        interp: new Interpolator(INTERP_DELAY_MS),
        lava: { y: LAVA.start, speed: 0, at: now, shown: LAVA.start },
        frozen: false,
        traps: info.traps,
        meteors: [],
        events: [],
        over: false,
      }
      this.update({ player, goAt })
    }
    if (this.game && info) this.game.over = info.phase === 'over'
    this.update({ status: 'ready', error: null, lobby, seat, match: info, ...(info ? {} : { player: null, goAt: null }) })
  }

  private applyEvent(game: GuestGame, event: GameEvent) {
    const [code, a, b, c] = event
    if (code === EV.touch) {
      game.world.touched.set(a, b)
      game.guessed.delete(a)
    } else if (code === EV.pick) game.world.taken.add(a)
    else if (code === EV.trap) game.traps.push({ id: a, platform: b, dx: c })
    else if (code === EV.trapGone) game.traps = game.traps.filter((trap) => trap.id !== a)
    else if (code === EV.meteor) game.meteors.push({ x: a, y: b, tick: c })
    else if (code === EV.hit && b === HIT.meteor) {
      const at = game.interp.sample(performance.now() + INTERP_DELAY_MS, a)
      if (at) game.meteors = game.meteors.filter((m) => Math.abs(m.x - at.x) > 60 || Math.abs((meteorY(m, game.next) ?? -1e9) - at.y) > 260)
    }
    game.events.push(event)
  }

  private state(message: Extract<HostMessage, { type: 'state' }>) {
    const game = this.game
    if (!game || message.id !== game.id || !Array.isArray(message.pos) || !Array.isArray(message.ev)) return
    const now = performance.now()
    for (const event of message.ev) this.applyEvent(game, event)
    game.interp.push(now, message.pos)
    game.lava = { ...game.lava, y: message.lava, speed: message.speed, at: now }
    game.frozen = message.frozen
    const tops = Array.from({ length: game.count }, (_, i) => unpackView(message.pos, i)).filter((v) => v.alive).map((v) => v.y)
    game.world.ensure(Math.min(0, ...tops) - LAYER.ahead)

    const server = message.me && unpackBody(message.me)
    if (!server) return
    const ack = Number(message.ack)
    for (const seq of [...game.pending.keys()]) if (seq <= ack) game.pending.delete(seq)
    // Tebakan "platform diinjak" yang tidak dibenarkan host dibatalkan.
    for (const [id, at] of game.guessed)
      if (ack > at + 12) {
        game.guessed.delete(id)
        game.world.touched.delete(id)
      }
    const before = game.body
    // Ulang input yang belum diakui di atas keadaan dari host.
    for (let seq = ack + 1; seq < game.next; seq++) {
      const bits = game.pending.get(seq)
      if (bits !== undefined) stepBody(game.world, server, bits, seq)
    }
    game.next = Math.max(game.next, ack + 1)
    if (before?.alive) {
      const dx = game.offset.x + before.x - server.x
      const dy = game.offset.y + before.y - server.y
      game.offset = Math.hypot(dx, dy) > 260 ? { x: 0, y: 0 } : { x: dx, y: dy }
    }
    game.body = server
  }

  sample(now: number, bits: number): Frame | null {
    const game = this.game
    if (!game) return null
    const due = Math.floor(((now - game.goAt) / 1000) * HZ)
    let consumed = false
    if (!game.over && now >= game.goAt) {
      // Tab yang sempat tidur tidak boleh "berlari" mengejar: langkah yang terlewat dianggap diam.
      if (due - game.next > 30) {
        game.next = due
        game.unsent = []
      }
      while (game.next < due) {
        if (game.body?.alive) {
          stepBody(game.world, game.body, bits, game.next, {
            touch: (p, at) => {
              game.world.touched.set(p.id, at)
              game.guessed.set(p.id, at)
            },
          })
          game.pending.set(game.next, bits)
          if (!game.unsent.length) game.unsentFrom = game.next
          game.unsent.push(bits)
        }
        game.next++
        consumed = true
      }
      if (game.unsent.length && now - game.lastSend >= INPUT_MS) {
        this.send({ v: PROTOCOL, type: 'input', id: game.id, seq: game.unsentFrom, bits: game.unsent.slice(0, MAX_BATCH) })
        game.unsent = []
        game.lastSend = now
      }
    }
    const dt = Math.max(0, Math.min(0.1, (now - game.lastFrame) / 1000))
    game.lastFrame = now
    const decay = Math.exp(-dt * 13)
    game.offset = { x: game.offset.x * decay, y: game.offset.y * decay }
    const lavaNow = game.over ? game.lava.y : game.lava.y - (game.lava.speed * Math.min(400, now - game.lava.at)) / 1000
    game.lava.shown += (lavaNow - game.lava.shown) * (1 - Math.exp(-dt * 10))
    game.meteors = game.meteors.filter((m) => (meteorY(m, game.next) ?? -1e9) < game.lava.y)
    const events = game.events
    game.events = []
    const players = Array.from({ length: game.count }, (_, i) => {
      if (i === game.player && game.body?.alive) {
        const v = viewOf(game.body)
        return { ...v, x: v.x + game.offset.x, y: v.y + game.offset.y }
      }
      return game.interp.sample(now, i) ?? viewOf(spawnBody(i, game.count))
    })
    return { world: game.world, tick: due < 0 ? due : game.next, lava: game.lava.shown, frozen: game.frozen, players, traps: game.traps, meteors: game.meteors, events, consumed }
  }

  private update(patch: Partial<RoomSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch }
    this.onChange(this.snapshot)
  }

  private heartbeat() {
    const now = performance.now()
    if (this.snapshot.status === 'ready' && now - this.heard > HOST_TIMEOUT_MS) return this.fail({ code: 'host-lost' })
    if (now - this.sent >= PING_MS) this.send({ v: PROTOCOL, type: 'ping' })
  }

  private fail(error: AshError) {
    clearTimeout(this.connectTimer)
    clearInterval(this.pulse)
    if (this.snapshot.status !== 'error') this.update({ status: 'error', error })
    if (error.code === 'version' || error.code === 'host-lost') this.conn?.close()
  }

  send(message: GuestMessage) {
    if (!this.conn?.open) return
    this.conn.send(message)
    this.sent = performance.now()
  }

  destroy() {
    clearTimeout(this.connectTimer)
    clearInterval(this.pulse)
    this.onChange = () => {}
    this.peer.destroy()
  }
}

// ---------- Hook React ----------

export function useAshHostRoom(name: string, hero: number): AshRoom {
  const [snapshot, setSnapshot] = useState(() => emptySnapshot(''))
  const roomRef = useRef<HostRoom | null>(null)
  useEffect(() => {
    const room = new HostRoom(randomCode(), name, hero, setSnapshot)
    roomRef.current = room
    return () => room.destroy()
  }, [name, hero])
  return {
    ...snapshot,
    isHost: true,
    sample: (now, bits) => roomRef.current?.sample(now, bits) ?? null,
    setReady: () => {},
    setHero: (next) => roomRef.current?.setHero(next),
    configure: (bots, level) => roomRef.current?.configure(bots, level),
    canStart: readyToStart(snapshot.lobby, snapshot.match),
    start: () => roomRef.current?.start(),
    toLobby: () => roomRef.current?.toLobby(),
    retry: () => {},
  }
}

export function useAshGuestRoom(code: string, name: string, hero: number): AshRoom {
  const [snapshot, setSnapshot] = useState(() => emptySnapshot(code))
  const [attempt, setAttempt] = useState(0)
  const roomRef = useRef<GuestRoom | null>(null)
  useEffect(() => {
    const room = new GuestRoom(code, name, hero, setSnapshot)
    roomRef.current = room
    // Hanya saat pengembangan: tes browser memakai ini untuk mengirim pesan palsu ke host.
    if (import.meta.env.DEV) (window as unknown as { __ashGuest?: unknown }).__ashGuest = room
    return () => room.destroy()
  }, [code, name, hero, attempt])
  return {
    ...snapshot,
    isHost: false,
    sample: (now, bits) => roomRef.current?.sample(now, bits) ?? null,
    setReady: (ready) => roomRef.current?.send({ v: PROTOCOL, type: 'ready', ready }),
    setHero: (next) => roomRef.current?.send({ v: PROTOCOL, type: 'hero', hero: next }),
    configure: () => {},
    canStart: false,
    start: () => {},
    toLobby: () => {},
    retry: () => setAttempt((n) => n + 1),
  }
}
