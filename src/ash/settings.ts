import { useSyncExternalStore } from 'react'

/** Pengaturan dan rekor Kingdom of Ash, disimpan di perangkat ini. Musik memakai pemutar musik situs. */
export interface Settings {
  /** Volume efek suara 0–1. */
  volume: number
  shake: boolean
  reduceFlash: boolean
  name: string
  hero: number
}

const KEY = 'ash-settings'
const BEST_KEY = 'ash-best'

function load(): Settings {
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const base: Settings = { volume: 0.7, shake: !reduced, reduceFlash: reduced, name: '', hero: 0 }
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return {
      volume: typeof raw.volume === 'number' ? Math.max(0, Math.min(1, raw.volume)) : base.volume,
      shake: typeof raw.shake === 'boolean' ? raw.shake : base.shake,
      reduceFlash: typeof raw.reduceFlash === 'boolean' ? raw.reduceFlash : base.reduceFlash,
      name: typeof raw.name === 'string' ? raw.name.slice(0, 16) : '',
      hero: Number.isInteger(raw.hero) && raw.hero >= 0 && raw.hero < 6 ? raw.hero : 0,
    }
  } catch {
    return base
  }
}

let current = load()
const listeners = new Set<() => void>()

export const getSettings = () => current

export function updateSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // localStorage bisa diblokir; pengaturan berlaku selama halaman terbuka.
  }
  listeners.forEach((listener) => listener())
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
  )
}

/** Rekor mode Pendakian (sendirian): ketinggian terbaik (meter). */
export function loadBest(): number {
  try {
    return Math.max(0, Number(localStorage.getItem(BEST_KEY)) || 0)
  } catch {
    return 0
  }
}
export function saveBest(height: number) {
  try {
    localStorage.setItem(BEST_KEY, String(height))
  } catch {
    // Rekor tidak tersimpan kalau localStorage diblokir.
  }
}
