import gsap from 'gsap'
import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { t } from '../i18n'
import { createBalls, stepBalls, stirBalls, type Ball } from './gachaBalls'
import { GameIcon } from './GameIcon'
import { GAMES, type GameId } from './games'
import './gacha.css'

/**
 * Menu pemilih game berbentuk mesin gacha. Tiap game adalah satu kapsul di dalam kubah kaca; scroll, seret,
 * atau panah mengaduk isinya dan mengangkat kapsul berikutnya ke depan (judulnya tampil di sebelah mesin).
 * Memutar tuas menjatuhkan kapsul terpilih ke lubang keluar, lalu kapsul terbuka dan gamenya dibuka.
 */

const COUNT = GAMES.length
/** Jarak scroll (px) per kapsul, dan jeda supaya momentum touchpad tidak melompat terlalu jauh. */
const WHEEL_STEP = 50
const WHEEL_PAUSE = 90
/** Jarak seret (px) di kubah per kapsul; gerakan di bawah DRAG_SLOP dianggap ketukan. */
const DRAG_STEP = 46
const DRAG_SLOP = 6
/** Tuas yang diputar tangan sejauh ini (derajat) mengeluarkan kapsul. */
const CRANK = 100
/** Kapsul misteri (tombol Acak): warnanya sama semua supaya isinya baru ketahuan saat terbuka. */
const MYSTERY = '#f2c24b'
const CONFETTI = 28

const wrap = (i: number) => ((i % COUNT) + COUNT) % COUNT
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function GachaMenu({ game, onPick, onClose }: { game: GameId; onPick: (game: GameId) => void; onClose: () => void }) {
  const [active, setActive] = useState(() => Math.max(0, GAMES.findIndex((option) => option.id === game)))
  const [mystery, setMystery] = useState(false)
  const selected = useRef(active)
  const tumbling = useRef(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const domeRef = useRef<HTMLDivElement>(null)
  const knobRef = useRef<HTMLButtonElement>(null)
  const titleRef = useRef<HTMLDivElement>(null)
  const balls = useRef<Ball[]>(null!)
  balls.current ??= createBalls(COUNT)
  /** Tempat kapsul terpilih di kubah; saat dikeluarkan titik ini turun ke corong. */
  const slot = useRef({ x: 0, y: -0.05, zoom: 1.45, open: false })
  const phase = useRef<'idle' | 'dispensing' | 'leaving'>('idle')
  const dispense = useRef<gsap.core.Timeline | null>(null)
  const drag = useRef<{ id: number; x: number; y: number; moved: number; sum: number } | null>(null)
  const crank = useRef<{ id: number; angle: number; turn: number; moved: boolean } | null>(null)
  const suppressClick = useRef(false)
  const callbacks = useRef({ onPick, onClose })
  callbacks.current = { onPick, onClose }

  /** Menempatkan kapsul langsung di DOM (tanpa render ulang React tiap frame). */
  const draw = () => {
    const dome = domeRef.current
    if (!dome) return
    const half = dome.clientWidth / 2
    balls.current.forEach((ball, i) => {
      const el = dome.children[i] as HTMLElement
      el.style.width = el.style.height = `${ball.r * 2 * half}px`
      el.style.transform = `translate(${ball.x * half}px, ${ball.y * half}px) translate(-50%, -50%) scale(${ball.zoom}) rotate(${ball.turn}rad)`
    })
  }
  const settle = () => {
    for (let i = 0; i < 360; i++) stepBalls(balls.current, selected.current, slot.current)
    draw()
  }

  const select = (next: number, direction = 1) => {
    if (phase.current !== 'idle') return
    selected.current = wrap(next)
    setActive(selected.current)
    if (calm()) return settle()
    stirBalls(balls.current, direction)
    gsap.fromTo('.gacha__machine', { rotation: direction * 1.3 }, { rotation: 0, duration: 0.5, ease: 'elastic.out(1.4, 0.35)', overwrite: 'auto' })
  }
  const move = (step: number) => select(selected.current + step, Math.sign(step))

  const leave = (after: () => void) => {
    if (phase.current === 'leaving') return
    phase.current = 'leaving'
    dispense.current?.kill()
    if (calm()) return after()
    gsap.to(dialogRef.current, { opacity: 0, duration: 0.18, onComplete: after })
  }
  const close = () => leave(() => callbacks.current.onClose())
  const finish = () => {
    const { id } = GAMES[selected.current]
    leave(() => (id === game ? callbacks.current.onClose() : callbacks.current.onPick(id)))
  }

  /** Ketukan ganda yang tidak sengaja tidak boleh langsung melewati animasi. */
  const skip = () => {
    if ((dispense.current?.time() ?? 0) > 0.4) finish()
  }

  /** Putar tuas: kapsul jatuh ke corong, keluar dari lubang, lalu terbuka. Klik/Enter lagi melewati animasinya. */
  const pick = () => {
    if (phase.current === 'dispensing') return skip()
    if (phase.current !== 'idle') return
    if (GAMES[selected.current].id === game || calm()) return finish()
    release()
  }

  /** Mesin memilihkan game selain yang sedang dibuka; semua kapsul jadi misteri sampai hadiahnya terbuka. */
  const random = () => {
    if (phase.current === 'dispensing') return skip()
    if (phase.current !== 'idle') return
    const others = GAMES.map((_, i) => i).filter((i) => GAMES[i].id !== game)
    selected.current = others[Math.floor(Math.random() * others.length)]
    if (calm()) return finish()
    setMystery(true)
    setActive(selected.current)
    release(true)
  }

  const release = (shuffle = false) => {
    phase.current = 'dispensing'
    const dialog = dialogRef.current!
    dialog.classList.add('is-dispensing')
    gsap.killTweensOf('.gacha__machine')
    const hole = dialog.querySelector('.gacha__hole')!.getBoundingClientRect()
    const prize = dialog.querySelector<HTMLElement>('.gacha__prize')!
    const size = prize.offsetWidth
    const x = hole.left + hole.width / 2 - dialog.clientWidth / 2
    const y = hole.top + hole.height / 2 - dialog.clientHeight / 2
    const small = (hole.height * 0.8) / size

    const tl = gsap.timeline({ onComplete: finish })
    dispense.current = tl
    const from = shuffle ? 1.5 : 0
    if (shuffle) {
      tumbling.current = true
      for (let i = 0; i < 5; i++) tl.call(() => stirBalls(balls.current, i % 2 ? -1 : 1), [], i * 0.28)
      tl.to('.gacha__machine', { keyframes: { rotation: [0, -2, 2, -2.4, 2.4, -2, 2, -1, 0] }, duration: 1.4, ease: 'none' }, 0)
        .to(knobRef.current, { rotation: 720, duration: 1.4, ease: 'power1.inOut' }, 0)
        .call(() => (tumbling.current = false), [], from - 0.15)
    }
    const open = from + 1.9
    tl.to(knobRef.current, { rotation: shuffle ? 1080 : 360, duration: 0.6, ease: 'power2.inOut' }, from)
      .to('.gacha__machine', { keyframes: { rotation: [0, -1.4, 1.6, -1.2, 0.8, 0] }, duration: 0.6, ease: 'none' }, from)
      .call(() => stirBalls(balls.current, 1), [], from + 0.1)
      .call(() => (slot.current.open = true), [], from + 0.3)
      .to(slot.current, { y: 1.25, zoom: 1, duration: 0.4, ease: 'power2.in' }, from + 0.3)
      .to('.gacha__flap', { rotationX: 80, duration: 0.14 }, from + 0.72)
      .set(prize, { visibility: 'visible' }, from + 0.74)
      .fromTo(prize, { x, y: y - hole.height * 0.35, scale: small * 0.5, rotation: -70 }, { x, y, scale: small, rotation: 0, duration: 0.36, ease: 'bounce.out', immediateRender: false }, from + 0.74)
      .to('.gacha__dim', { opacity: 1, duration: 0.35 }, from + 1.1)
      .to(prize, { x: 0, duration: 0.42, ease: 'power1.inOut' }, from + 1.1)
      .to(prize, { y: 0, scale: 1, rotation: 360, duration: 0.42, ease: 'back.out(1.3)' }, from + 1.1)
      .to('.gacha__shell', { keyframes: { rotation: [0, -9, 9, -7, 5, 0] }, duration: 0.3, ease: 'none' }, from + 1.56)
      // Terbuka: warna game membanjiri layar, kepingnya naik dari cangkang bawah, konfeti menyembur.
      .to('.gacha__badge', { scale: 0, opacity: 0, duration: 0.12 }, open - 0.04)
      .fromTo('.gacha__flood', { clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(150% at 50% 50%)', duration: 0.7, ease: 'power2.inOut' }, open - 0.08)
      .fromTo('.gacha__ring', { scale: 0.3, opacity: 1 }, { scale: 2.6, opacity: 0, duration: 0.9, ease: 'power2.out', stagger: 0.12 }, open)
      .to(prize, { yPercent: -16, duration: 0.5, ease: 'power3.out' }, open)
      .to('.gacha__half--top', { xPercent: 46, yPercent: -116, rotation: 34, scale: 0.8, duration: 0.6, ease: 'back.out(1.4)' }, open)
      .fromTo('.gacha__token', { opacity: 0, scale: 0.3, y: 0, rotation: -14 }, { opacity: 1, scale: 1, y: -size * 0.22, rotation: -4, duration: 0.65, ease: 'back.out(2)' }, open + 0.04)
      .to('.gacha__half--bottom', { rotation: 4, duration: 0.5, ease: 'elastic.out(1, 0.4)' }, open)
      .fromTo('.gacha__caption > *', { opacity: 0, y: 34 }, { opacity: 1, y: 0, duration: 0.4, ease: 'back.out(1.6)', stagger: 0.07 }, open + 0.22)
    const reach = Math.hypot(dialog.clientWidth, dialog.clientHeight) * 0.5
    dialog.querySelectorAll('.gacha__confetti i').forEach((el, i) => {
      const angle = (i / CONFETTI) * Math.PI * 2 + Math.random() * 0.2
      const far = reach * (0.45 + Math.random() * 0.5)
      tl.fromTo(
        el,
        { x: 0, y: 0, scale: 0.2, opacity: 1, rotation: 0 },
        { x: Math.cos(angle) * far, y: Math.sin(angle) * far, scale: 0.8 + Math.random() * 0.7, rotation: Math.random() * 540 - 270, duration: 0.9, ease: 'power3.out', immediateRender: false },
        open + 0.02,
      )
      tl.to(el, { y: `+=${40 + Math.random() * 60}`, duration: 0.45, ease: 'power1.in' }, open + 0.92)
    })
    tl.to('.gacha__token', { y: -size * 0.25, rotation: 3, duration: 0.5, ease: 'sine.inOut' }, open + 0.75).to({}, { duration: 0.35 })
  }

  useLayoutEffect(() => {
    const dialog = dialogRef.current!
    if (!dialog.open) dialog.showModal()
    domeRef.current?.focus({ preventScroll: true })
    settle()

    let owed = 0
    const tick = (_time: number, delta: number) => {
      owed = Math.min(owed + delta / 1000, 0.05)
      for (; owed >= 1 / 120; owed -= 1 / 120) stepBalls(balls.current, tumbling.current ? -1 : selected.current, slot.current)
      draw()
    }
    const context = gsap.context(() => {
      if (calm()) return
      stirBalls(balls.current, 1)
      gsap
        .timeline()
        .fromTo('.gacha__shade', { opacity: 0 }, { opacity: 1, duration: 0.25 }, 0)
        .fromTo('.gacha__machine', { y: '60vh', scale: 0.7, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.6, ease: 'back.out(1.3)' }, 0)
        .fromTo('.gacha__title, .gacha__help, .gacha__close', { opacity: 0, x: 28 }, { opacity: 1, x: 0, duration: 0.35, ease: 'power3.out', stagger: 0.06 }, 0.25)
    }, dialog)
    const resize = new ResizeObserver(draw)
    resize.observe(domeRef.current!)
    if (!calm()) gsap.ticker.add(tick)

    // Scroll harus bisa dibatalkan, jadi dipasang manual (React memasang wheel sebagai passive).
    const wheel = { sum: 0, at: 0 }
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const now = performance.now()
      const unit = event.deltaMode === 1 ? 18 : 1
      const delta = (Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : event.deltaX) * unit
      if (now - wheel.at > 300) wheel.sum = 0
      wheel.sum += delta
      if (Math.abs(wheel.sum) < WHEEL_STEP || now - wheel.at < WHEEL_PAUSE) return
      const step = Math.sign(wheel.sum)
      wheel.sum = 0
      wheel.at = now
      move(step)
    }
    dialog.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      dialog.removeEventListener('wheel', onWheel)
      resize.disconnect()
      gsap.ticker.remove(tick)
      dispense.current?.kill()
      gsap.killTweensOf([dialog, slot.current])
      context.revert()
    }
  }, [])

  useLayoutEffect(() => {
    if (!titleRef.current || calm()) return
    const tween = gsap.fromTo(titleRef.current, { y: 18, opacity: 0.1 }, { y: 0, opacity: 1, duration: 0.28, ease: 'power3.out' })
    return () => {
      tween.kill()
    }
  }, [active])

  const onPointerDown = (event: ReactPointerEvent) => {
    if (drag.current || (event.pointerType === 'mouse' && event.button !== 0)) return
    suppressClick.current = false
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0, sum: 0 }
  }
  const onPointerMove = (event: ReactPointerEvent) => {
    const d = drag.current
    if (!d || d.id !== event.pointerId) return
    const dx = event.clientX - d.x
    const dy = event.clientY - d.y
    d.x = event.clientX
    d.y = event.clientY
    d.moved += Math.hypot(dx, dy)
    if (d.moved < DRAG_SLOP) return
    if (!suppressClick.current) {
      suppressClick.current = true
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    // Geser ke atas atau ke kiri = kapsul berikutnya.
    d.sum -= Math.abs(dy) > Math.abs(dx) ? dy : dx
    if (Math.abs(d.sum) < DRAG_STEP) return
    const step = Math.sign(d.sum)
    d.sum -= step * DRAG_STEP
    move(step)
  }
  const onPointerUp = (event: ReactPointerEvent) => {
    if (drag.current?.id === event.pointerId) drag.current = null
  }

  /** Sudut jari terhadap poros tuas, dalam derajat. */
  const angleOf = (event: ReactPointerEvent) => {
    const box = knobRef.current!.getBoundingClientRect()
    return (Math.atan2(event.clientY - box.top - box.height / 2, event.clientX - box.left - box.width / 2) * 180) / Math.PI
  }
  const onCrankDown = (event: ReactPointerEvent) => {
    if (phase.current !== 'idle' || (event.pointerType === 'mouse' && event.button !== 0)) return
    gsap.killTweensOf(knobRef.current)
    event.currentTarget.setPointerCapture(event.pointerId)
    crank.current = { id: event.pointerId, angle: angleOf(event), turn: 0, moved: false }
  }
  const onCrankMove = (event: ReactPointerEvent) => {
    const c = crank.current
    if (!c || c.id !== event.pointerId) return
    const now = angleOf(event)
    let turn = now - c.angle
    if (turn > 180) turn -= 360
    if (turn < -180) turn += 360
    c.angle = now
    c.turn = Math.max(-25, Math.min(200, c.turn + turn))
    if (Math.abs(c.turn) > 8) c.moved = true
    if (c.moved) gsap.set(knobRef.current, { rotation: c.turn })
    if (c.turn >= CRANK) {
      crank.current = null
      suppressClick.current = true
      pick()
    }
  }
  const onCrankUp = (event: ReactPointerEvent) => {
    const c = crank.current
    if (!c || c.id !== event.pointerId) return
    crank.current = null
    suppressClick.current = c.moved
    if (c.moved) gsap.to(knobRef.current, { rotation: 0, duration: 0.5, ease: 'elastic.out(1, 0.5)' })
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowRight: 1, PageDown: 3, ArrowUp: -1, ArrowLeft: -1, PageUp: -3 }[event.key]
    if (step) {
      event.preventDefault()
      move(step)
    } else if ((event.key === 'Enter' || event.key === ' ') && event.target === domeRef.current && !event.repeat) {
      event.preventDefault()
      pick()
    }
  }

  const info = GAMES[active]
  const accent = mystery ? MYSTERY : info.accent
  return createPortal(
    <dialog
      ref={dialogRef}
      className="gacha"
      aria-label={t('Pilih game', 'Choose a game')}
      data-mystery={mystery || undefined}
      style={{ '--accent': accent, '--prize': info.accent } as CSSProperties}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onKeyDown={onKeyDown}
    >
      <div className="gacha__shade" onClick={close} />
      <div className="gacha__machine">
        <div className="gacha__cap" />
        <div className="gacha__glass" />
        <div
          ref={domeRef}
          className="gacha__dome"
          role="listbox"
          tabIndex={0}
          aria-label={t('Daftar game', 'Games')}
          aria-activedescendant={`gacha-${info.id}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {GAMES.map((option, i) => (
            <div
              key={option.id}
              id={`gacha-${option.id}`}
              role="option"
              aria-selected={i === active}
              aria-label={option.label}
              className={`gacha__ball ${i === active ? 'is-active' : ''} ${option.id === game ? 'is-current' : ''}`}
              style={{ '--ball': option.accent } as CSSProperties}
              onClick={() => {
                if (suppressClick.current) return
                if (i === selected.current) pick()
                else select(i, i > selected.current ? 1 : -1)
              }}
            >
              <span>
                <GameIcon path={option.icon} />
              </span>
            </div>
          ))}
        </div>
        <div className="gacha__shine" />
        <div className="gacha__body">
          <div className="gacha__plate">
            <button
              ref={knobRef}
              type="button"
              className="gacha__knob"
              aria-label={t('Putar tuas', 'Turn the crank')}
              onPointerDown={onCrankDown}
              onPointerMove={onCrankMove}
              onPointerUp={onCrankUp}
              onPointerCancel={onCrankUp}
              onClick={(event) => {
                // Klik dari keyboard (detail 0) tidak pernah berasal dari putaran tuas.
                if (event.detail === 0 || !suppressClick.current) pick()
                suppressClick.current = false
              }}
            />
          </div>
          <div className="gacha__slot" />
          <div className="gacha__hole">
            <div className="gacha__flap" />
          </div>
        </div>
        <div className="gacha__foot" />
      </div>
      <div className="gacha__side">
        <div className="gacha__title">
          <div ref={titleRef} aria-live="polite">
            <strong>{mystery ? '???' : info.label}</strong>
            <p>{mystery ? t('Game apa yang keluar?', 'Which game will it be?') : info.about()}</p>
            <small>{mystery ? t('Mengacak…', 'Shuffling…') : info.players()}</small>
          </div>
          <div className="gacha__actions">
            <button type="button" className="gacha__play" onClick={pick}>
              {info.id === game ? t('Sedang dibuka', 'Now open') : t('Putar & buka', 'Turn & open')}
            </button>
            <button type="button" className="gacha__random" onClick={random}>
              <svg viewBox="0 0 16 16" fill="currentColor" fillRule="evenodd" aria-hidden="true">
                <path d="M3.5 1h9A2.5 2.5 0 0 1 15 3.5v9a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 1 12.5v-9A2.5 2.5 0 0 1 3.5 1ZM5 3.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6ZM11 3.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6ZM8 6.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6ZM5 9.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6ZM11 9.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Z" />
              </svg>
              {t('Acak', 'Random')}
            </button>
          </div>
        </div>
        <p className="gacha__help">
          {mystery ? '?' : active + 1}/{COUNT} · {window.matchMedia('(pointer: coarse)').matches ? t('geser kubahnya, putar tuasnya', 'swipe the globe, turn the crank') : t('scroll, seret, atau ↑ ↓', 'scroll, drag, or ↑ ↓')}
        </p>
      </div>
      <button type="button" className="gacha__close" onClick={close} aria-label={t('Tutup', 'Close')}>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 3l10 10M13 3 3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      {/* Menutupi menu selama kapsul dikeluarkan: klik di mana pun melewati animasinya. */}
      <div className="gacha__stage" onClick={skip}>
        <div className="gacha__dim" />
        <div className="gacha__flood">
          <div className="gacha__ring" />
          <div className="gacha__ring" />
        </div>
        <div className="gacha__confetti" aria-hidden="true">
          {Array.from({ length: CONFETTI }, (_, i) => (
            <i key={i} />
          ))}
        </div>
        <div className="gacha__prize" aria-hidden="true">
          <div className="gacha__shell">
            <div className="gacha__half gacha__half--top" />
            <div className="gacha__token">
              <GameIcon path={info.icon} />
            </div>
            <div className="gacha__half gacha__half--bottom" />
            <div className="gacha__badge">{mystery ? '?' : <GameIcon path={info.icon} />}</div>
          </div>
        </div>
        <div className="gacha__caption" aria-hidden="true">
          <strong>{info.label}</strong>
          <p>{info.about()}</p>
          <small>{info.players()}</small>
        </div>
      </div>
    </dialog>,
    document.body,
  )
}
