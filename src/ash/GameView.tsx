import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { MusicSlot } from '../components/MusicPlayer'
import { spriteUrl } from './art'
import { BIOMES, COLORS, HZ, POWERS } from './config'
import type { Frame, Sampler } from './frame'
import { EV, heightOf, type RosterEntry } from './match'
import { Renderer } from './render'
import { getSettings } from './settings'
import { sfx } from './sfx'
import { JUMP, LEFT, RIGHT, USE } from './sim'
import { biomeOf, disasterAt } from './world'

/** Layar permainan (lokal maupun online): tombol, kanvas, dan HUD. Posisi dihitung pemanggil lewat `sample`. */

const KEYS: Record<string, number> = { KeyA: LEFT, ArrowLeft: LEFT, KeyD: RIGHT, ArrowRight: RIGHT, Space: JUMP, KeyW: JUMP, ArrowUp: JUMP, KeyE: USE, KeyF: USE, ShiftLeft: USE, ShiftRight: USE }

const DISASTER_TEXT = {
  surge: ['Letupan lava!', 'Lava naik jauh lebih cepat'],
  meteor: ['Hujan meteor!', 'Hindari kolom merah'],
  wind: ['Badai abu!', 'Angin mendorongmu saat di udara'],
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

interface Hud {
  time: string
  alive: number
  height: number
  biome: string
  held: number
  gap: number
  disaster: string
  disasterHint: string
  danger: boolean
  watching: number
  dead: boolean
}
const EMPTY_HUD: Hud = { time: '0:00', alive: 0, height: 0, biome: BIOMES[0], held: 0, gap: 999, disaster: '', disasterHint: '', danger: false, watching: 0, dead: false }

interface Props {
  sample: Sampler
  roster: RosterEntry[]
  /** Pemain di perangkat ini; null = menonton. */
  local: number | null
  goAt: number
  over: boolean
  /** Menu Esc: permainan online tidak berhenti. */
  online: boolean
  onSettings: () => void
  onExit: () => void
  children?: ReactNode
}

export function GameView({ sample, roster, local, goAt, over, online, onSettings, onExit, children }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const keys = useRef(0)
  const touch = useRef(0)
  /** Tombol yang ditekan sejak langkah terakhir, supaya ketukan singkat tidak terlewat. */
  const latch = useRef(0)
  const watch = useRef(0)
  const [hud, setHud] = useState(EMPTY_HUD)
  const [feed, setFeed] = useState<{ id: number; text: string; color: string }[]>([])
  const [count, setCount] = useState('')
  const [menu, setMenu] = useState(false)
  const [touchUi, setTouchUi] = useState(() => window.matchMedia('(any-pointer: coarse)').matches)
  const live = useRef({ sample, roster, local, goAt, over, menu })
  live.current = { sample, roster, local, goAt, over, menu }

  const cycle = (step: number) => {
    watch.current += step
  }
  const cycleRef = useRef(cycle)
  cycleRef.current = cycle

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if ((event.target as HTMLElement | null)?.closest('input, textarea, select')) return
      if (document.querySelector('dialog[open]')) return
      if (event.code === 'Escape') {
        event.preventDefault()
        if (!live.current.over) setMenu((open) => !open)
        return
      }
      const bit = KEYS[event.code]
      if (!bit || live.current.over || live.current.menu) return
      event.preventDefault()
      if (!event.repeat) {
        latch.current |= bit
        if (bit === LEFT) cycleRef.current(-1)
        if (bit === RIGHT) cycleRef.current(1)
      }
      keys.current |= bit
    }
    const up = (event: KeyboardEvent) => {
      const bit = KEYS[event.code]
      if (bit) keys.current &= ~bit
    }
    const clear = () => (keys.current = 0)
    const seen = (event: PointerEvent) => event.pointerType === 'touch' && setTouchUi(true)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    window.addEventListener('pointerdown', seen)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
      window.removeEventListener('pointerdown', seen)
    }
  }, [])

  useEffect(() => {
    const wrap = wrapRef.current!
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!
    const renderer = new Renderer()
    let frameId = 0
    let last = performance.now()
    let lastHud = 0
    let lastCount = ''
    let feedId = 0
    const addFeed = (text: string, color: string) => {
      const id = ++feedId
      setFeed((list) => [...list.slice(-3), { id, text, color }])
      setTimeout(() => setFeed((list) => list.filter((item) => item.id !== id)), 3800)
    }
    const announce = (frame: Frame) => {
      const { roster: list, local: mine } = live.current
      const name = (i: number) => (i === mine ? 'Kamu' : (list[i]?.name ?? 'Pemain'))
      for (const [code, a, b] of frame.events) {
        if (code === EV.out) addFeed(b >= 0 ? `${name(a)} dijatuhkan ${name(b)}` : `${name(a)} ditelan lava`, COLORS[a])
        else if (code === EV.use && POWERS[b]?.kind === 'attack' && a !== mine) addFeed(`${name(a)} memakai ${POWERS[b].name}`, COLORS[a])
      }
    }
    const loop = (now: number) => {
      frameId = requestAnimationFrame(loop)
      const p = live.current
      const w = Math.max(1, wrap.clientWidth)
      const h = Math.max(1, wrap.clientHeight)
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      const locked = now < p.goAt || p.over || p.menu
      const frame = p.sample(now, locked ? 0 : keys.current | touch.current | latch.current)
      if (!frame) return
      if (frame.consumed || locked) latch.current = 0
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
      last = now
      // Pemain yang gugur menonton: mulai dari pemain tertinggi, kiri/kanan untuk berganti.
      const living = frame.players.flatMap((view, i) => (view.alive ? [i] : [])).sort((a, b) => frame.players[a].y - frame.players[b].y)
      const dead = p.local === null || !frame.players[p.local]?.alive
      if (!dead) watch.current = 0
      const focus = !dead ? p.local! : living.length ? living[((watch.current % living.length) + living.length) % living.length] : (p.local ?? 0)
      const settings = getSettings()
      renderer.draw(ctx, w, h, dpr, frame, p.roster, p.local, focus, now / 1000, dt, settings)
      if (import.meta.env.DEV) (window as unknown as { __ash?: unknown }).__ash = { frame, local: p.local, focus, dt }
      announce(frame)

      const left = p.goAt - now
      const label = p.over ? '' : left > 0 ? String(Math.min(3, Math.ceil(left / 1000))) : left > -700 ? 'LARI!' : ''
      if (label !== lastCount) {
        if (label === 'LARI!') sfx.go()
        else if (label) sfx.tick()
        lastCount = label
        setCount(label)
      }
      if (now - lastHud < 100) return
      lastHud = now
      const view = frame.players[focus]
      const disaster = disasterAt(frame.world.seed, frame.tick)
      const gap = view ? Math.max(0, Math.round((frame.lava - view.y) / 10)) : 999
      setHud({
        time: formatTime(frame.tick / HZ),
        alive: living.length,
        height: view ? heightOf(view.y) : 0,
        biome: BIOMES[biomeOf(frame.world.indexAt(view?.y ?? 0))],
        held: dead ? 0 : (view?.held ?? 0),
        gap,
        disaster: disaster ? DISASTER_TEXT[disaster.kind][0] : frame.frozen ? 'Lava membeku' : '',
        disasterHint: disaster ? (disaster.active ? DISASTER_TEXT[disaster.kind][1] : 'Bersiap…') : '',
        danger: Boolean(disaster?.active),
        watching: focus,
        dead,
      })
    }
    frameId = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frameId)
  }, [])

  const press = (bit: number) => ({
    onPointerDown: (event: ReactPointerEvent) => {
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      touch.current |= bit
      latch.current |= bit
    },
    onPointerUp: () => (touch.current &= ~bit),
    onPointerCancel: () => (touch.current &= ~bit),
    onLostPointerCapture: () => (touch.current &= ~bit),
    onContextMenu: (event: { preventDefault: () => void }) => event.preventDefault(),
  })

  const power = POWERS[hud.held]
  return (
    <div className="ka-game">
      <div className="ka-game__stage" ref={wrapRef}>
        <canvas ref={canvasRef} className="ka-game__canvas" aria-label="Kingdom of Ash: A/D bergerak, Spasi lompat, E memakai power-up" />

        <div className="ka-hud">
          <div className="ka-hud__box">
            <strong className="ka-hud__time">{hud.time}</strong>
            <span>
              {roster.length > 1 ? `${hud.alive}/${roster.length} bertahan · ` : ''}
              {hud.height} m
            </span>
          </div>
          <div className="ka-hud__place">{hud.biome}</div>
          <div className={`ka-hud__box ka-hud__lava ${hud.gap < 24 ? 'is-near' : ''}`}>
            <span>Lava</span>
            <strong>{hud.gap} m</strong>
          </div>
          <div className="ka-hud__tools">
            <MusicSlot />
            <button type="button" className="ka-icon-btn" onClick={() => setMenu(true)} aria-label="Menu (Esc)" title="Menu (Esc)">
              ☰
            </button>
          </div>
        </div>

        {hud.disaster && !over && (
          <div className={`ka-alert ${hud.danger ? 'is-active' : ''}`} role="status">
            <strong>{hud.disaster}</strong>
            {hud.disasterHint && <span>{hud.disasterHint}</span>}
          </div>
        )}

        <ul className="ka-feed" aria-live="polite">
          {feed.map((item) => (
            <li key={item.id} style={{ borderColor: item.color }}>
              {item.text}
            </li>
          ))}
        </ul>

        {!hud.dead && !over && (
          <div className={`ka-slot ${hud.held ? 'is-full' : ''}`}>
            <span className="ka-slot__icon">{hud.held > 0 && <img src={spriteUrl('power', hud.held)} alt="" />}</span>
            <span className="ka-slot__text">
              <strong>{hud.held ? power.name : 'Belum ada power-up'}</strong>
              <small>{hud.held ? (touchUi ? 'Ketuk tombol pakai' : 'Tekan E untuk memakai') : 'Sentuh kotak bercahaya'}</small>
            </span>
          </div>
        )}

        {hud.dead && !over && hud.alive > 0 && (
          <div className="ka-watch">
            <button type="button" className="ka-icon-btn" onClick={() => cycle(-1)} aria-label="Pemain sebelumnya">
              ‹
            </button>
            <span>
              Menonton <strong style={{ color: COLORS[hud.watching] }}>{roster[hud.watching]?.name}</strong>
            </span>
            <button type="button" className="ka-icon-btn" onClick={() => cycle(1)} aria-label="Pemain berikutnya">
              ›
            </button>
          </div>
        )}

        {touchUi && !hud.dead && !over && (
          <div className="ka-touch">
            <div>
              <button type="button" aria-label="Kiri" {...press(LEFT)}>
                ◀
              </button>
              <button type="button" aria-label="Kanan" {...press(RIGHT)}>
                ▶
              </button>
            </div>
            <div>
              <button type="button" aria-label="Pakai power-up" className={`ka-touch__use ${hud.held ? 'is-full' : ''}`} {...press(USE)}>
                {hud.held ? <img src={spriteUrl('power', hud.held)} alt="" /> : '✦'}
              </button>
              <button type="button" aria-label="Lompat" className="ka-touch__jump" {...press(JUMP)}>
                ▲
              </button>
            </div>
          </div>
        )}

        {count && (
          <div key={count} className="ka-count" aria-live="assertive">
            {count}
          </div>
        )}

        {menu && !over && (
          <div className="ka-overlay" role="dialog" aria-modal="true" aria-label="Menu">
            <div className="ka-panel ka-menu">
              <h2 className="ka-title">Menu</h2>
              <p className="ka-muted">{online ? 'Pertandingan online tetap berjalan.' : 'Lava tetap naik selama menu terbuka.'}</p>
              <button type="button" className="ka-btn ka-btn--primary" autoFocus onClick={() => setMenu(false)}>
                Lanjut
              </button>
              <button type="button" className="ka-btn" onClick={onSettings}>
                Pengaturan
              </button>
              <button type="button" className="ka-btn" onClick={onExit}>
                {online ? 'Keluar dari room' : 'Menu utama'}
              </button>
            </div>
          </div>
        )}
        {children}
      </div>
    </div>
  )
}
