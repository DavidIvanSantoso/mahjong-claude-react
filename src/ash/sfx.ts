import { getSettings } from './settings'

/** Efek suara Kingdom of Ash lewat Web Audio (tanpa file suara). */
let context: AudioContext | null = null
let noiseBuffer: AudioBuffer | null = null
let muted = false

/** Latar beranda (pertandingan bot) digambar tanpa suara. */
export function setMuted(value: boolean) {
  muted = value
}

function audio(): AudioContext | null {
  if (muted || getSettings().volume <= 0) return null
  try {
    context ??= new AudioContext()
    if (context.state === 'suspended') void context.resume()
    return context
  } catch {
    return null
  }
}

function envelope(ctx: AudioContext, volume: number, at: number, duration: number) {
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume * getSettings().volume), at + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
  gain.connect(ctx.destination)
  return gain
}

function tone(freq: number, to: number, duration: number, volume: number, type: OscillatorType = 'square', delay = 0) {
  const ctx = audio()
  if (!ctx) return
  const at = ctx.currentTime + delay
  const osc = ctx.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(freq, at)
  osc.frequency.exponentialRampToValueAtTime(Math.max(25, to), at + duration)
  osc.connect(envelope(ctx, volume, at, duration))
  osc.start(at)
  osc.stop(at + duration + 0.03)
}

function noise(freq: number, duration: number, volume: number, delay = 0) {
  const ctx = audio()
  if (!ctx) return
  if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  const at = ctx.currentTime + delay
  const source = ctx.createBufferSource()
  source.buffer = noiseBuffer
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = freq
  source.connect(filter).connect(envelope(ctx, volume, at, duration))
  source.start(at, Math.random() * 0.4, duration + 0.03)
}

const chord = (notes: number[], gap: number, length: number, volume: number) => notes.forEach((note, i) => tone(note, note, length, volume, 'triangle', i * gap))

export const sfx = {
  jump: () => tone(260, 460, 0.13, 0.05),
  land: () => noise(500, 0.08, 0.07),
  bounce: () => tone(180, 720, 0.26, 0.07, 'triangle'),
  crack: () => noise(1800, 0.16, 0.09),
  collapse: () => noise(380, 0.4, 0.14),
  pick: () => chord([660, 880, 1175], 0.05, 0.14, 0.05),
  use: () => tone(420, 900, 0.2, 0.06, 'sawtooth'),
  shock: () => {
    tone(160, 40, 0.4, 0.14, 'sawtooth')
    noise(900, 0.35, 0.12)
  },
  pull: () => tone(700, 90, 0.45, 0.08, 'sawtooth'),
  ink: () => noise(700, 0.5, 0.14),
  freeze: () => chord([1400, 1760, 2100], 0.06, 0.4, 0.04),
  hit: () => {
    tone(220, 70, 0.2, 0.1)
    noise(1200, 0.12, 0.08)
  },
  block: () => chord([1250, 1870], 0.02, 0.22, 0.06),
  out: () => {
    noise(1400, 0.6, 0.16)
    tone(330, 45, 0.7, 0.09, 'sawtooth')
  },
  warn: () => [0, 0.16].forEach((delay) => tone(150, 130, 0.12, 0.08, 'sawtooth', delay)),
  disaster: () => {
    tone(70, 45, 1.2, 0.16, 'sawtooth')
    noise(260, 1.2, 0.14)
  },
  meteor: () => tone(1100, 200, 0.5, 0.03, 'sawtooth'),
  tick: () => tone(440, 440, 0.12, 0.06),
  go: () => chord([660, 990], 0.07, 0.3, 0.07),
  join: () => tone(420, 640, 0.14, 0.05, 'triangle'),
  win: () => chord([392, 494, 587, 784, 988], 0.11, 0.35, 0.08),
  lose: () => chord([330, 294, 247, 196], 0.17, 0.4, 0.07),
}
