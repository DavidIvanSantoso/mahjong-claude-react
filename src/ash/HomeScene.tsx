import { useEffect, useRef } from 'react'
import { BOT_NAMES, HZ } from './config'
import { viewOf } from './frame'
import { Match, type RosterEntry } from './match'
import { Renderer } from './render'
import { randomSeed } from './world'

/** Latar beranda: pertandingan sungguhan antar bot (tanpa suara), diulang dengan dunia baru saat selesai. */
export function HomeScene() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const roster: RosterEntry[] = BOT_NAMES.map((name, i) => ({ name, hero: i, seat: -1, bot: 'sulit' }))
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let match = new Match(randomSeed(), roster)
    let renderer = new Renderer()
    // Mulai di tengah pertandingan supaya latarnya langsung ramai.
    for (let i = 0; i < 12 * HZ; i++) match.advance(0)
    match.drain()
    let frameId = 0
    let last = performance.now()
    let carry = 0
    const draw = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
      last = now
      carry += dt * HZ
      while (!still && carry >= 1) {
        carry--
        match.advance(0)
      }
      if (match.result) {
        match = new Match(randomSeed(), roster)
        renderer = new Renderer()
      }
      const w = Math.max(1, canvas.clientWidth)
      const h = Math.max(1, canvas.clientHeight)
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      const living = match.alive().sort((a, b) => match.bodies[a].y - match.bodies[b].y)
      renderer.draw(
        ctx,
        w,
        h,
        1,
        { world: match.world, tick: match.tick, lava: match.lava, frozen: match.freeze > 0, players: match.bodies.map(viewOf), traps: match.traps, meteors: match.meteors, events: match.drain(), consumed: true },
        roster,
        null,
        living[Math.floor(living.length / 2)] ?? 0,
        now / 1000,
        dt,
        { shake: false, reduceFlash: true, quiet: true },
      )
      if (!still) frameId = requestAnimationFrame(draw)
    }
    frameId = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frameId)
  }, [])
  return <canvas ref={ref} className="ka-home__scene" aria-hidden="true" />
}
