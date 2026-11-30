/**
 * Fisika kapsul di kubah mesin gacha. Satuannya jari-jari kubah (pusat 0,0; y ke bawah), langkah tetap 1/120 detik,
 * memakai posisi sekarang dan sebelumnya (Verlet). Kapsul terpilih ditarik ke `slot` dan tidak terdorong kapsul lain.
 */
export interface Ball {
  x: number
  y: number
  px: number
  py: number
  r: number
  zoom: number
  turn: number
}

/** Lantai datar di dasar kubah, tepat di atas badan mesin. */
const FLOOR = 0.66
const GRAVITY = 5 / (120 * 120)
const DRAG = 0.994

export function createBalls(count: number): Ball[] {
  // Makin banyak game, makin kecil kapsulnya, sehingga isi kubah tetap sekitar setengah penuh.
  const r = Math.min(0.2, Math.sqrt(0.36 / count))
  return Array.from({ length: count }, (_, i) => {
    const angle = i * 2.4
    const far = (1 - r) * Math.sqrt((i + 0.5) / count)
    const x = Math.cos(angle) * far
    const y = Math.min(FLOOR - r, Math.sin(angle) * far)
    return { x, y, px: x, py: y, r, zoom: 1, turn: 0 }
  })
}

/** Mengaduk isi kubah: dorongan memutar ditambah lompatan acak. */
export function stirBalls(balls: Ball[], direction: number) {
  for (const ball of balls) {
    ball.px = ball.x + direction * ball.y * 0.012 - (Math.random() - 0.5) * 0.014
    ball.py = ball.y - direction * ball.x * 0.012 + 0.006 + Math.random() * 0.014
  }
}

export function stepBalls(balls: Ball[], active: number, slot: { x: number; y: number; zoom: number; open: boolean }) {
  balls.forEach((ball, i) => {
    if (i === active) {
      const pull = slot.open ? 0.5 : 0.07
      ball.px = ball.x
      ball.py = ball.y
      ball.x += (slot.x - ball.x) * pull
      ball.y += (slot.y - ball.y) * pull
      ball.zoom += (slot.zoom - ball.zoom) * 0.06
      // Tegak lagi lewat arah terpendek supaya ikonnya terbaca.
      ball.turn -= Math.atan2(Math.sin(ball.turn), Math.cos(ball.turn)) * 0.07
      return
    }
    const vx = (ball.x - ball.px) * DRAG
    const vy = (ball.y - ball.py) * DRAG
    ball.px = ball.x
    ball.py = ball.y
    ball.x += vx
    ball.y += vy + GRAVITY
    ball.zoom += (1 - ball.zoom) * 0.08
    ball.turn += (vx / ball.r) * 0.8
  })

  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i]
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j]
        const dx = b.x - a.x
        const dy = b.y - a.y
        const gap = a.r * a.zoom + b.r * b.zoom
        const d = Math.hypot(dx, dy) || 1e-4
        if (d >= gap) continue
        const push = (gap - d) / d
        const share = i === active ? 0 : j === active ? 1 : 0.5
        a.x -= dx * push * share
        a.y -= dy * push * share
        b.x += dx * push * (1 - share)
        b.y += dy * push * (1 - share)
      }
    }
    balls.forEach((ball, i) => {
      if (i === active) return
      const far = Math.hypot(ball.x, ball.y)
      const limit = 1 - ball.r * ball.zoom
      if (far > limit) {
        ball.x *= limit / far
        ball.y *= limit / far
      }
      const floor = FLOOR - ball.r * ball.zoom
      if (ball.y > floor) {
        ball.y = floor
        // Gesekan lantai supaya tumpukan cepat tenang.
        ball.px += (ball.x - ball.px) * 0.05
      }
    })
  }
  // Batas kecepatan: koreksi tumpang tindih yang besar tidak melontarkan kapsul.
  for (const ball of balls) {
    const speed = Math.hypot(ball.x - ball.px, ball.y - ball.py)
    if (speed > 0.035) {
      ball.px = ball.x - ((ball.x - ball.px) / speed) * 0.035
      ball.py = ball.y - ((ball.y - ball.py) / speed) * 0.035
    }
  }
}
