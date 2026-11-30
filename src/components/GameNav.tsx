import { useRef, useState } from 'react'
import { t } from '../i18n'
import { GachaMenu } from './GachaMenu'
import { GameIcon } from './GameIcon'
import { GAMES, type GameId } from './games'

export type { GameId } from './games'

/** Tombol pemilih game di pojok kiri atas homescreen tiap game; membuka mesin gacha (GachaMenu). */
export function GameNav({ game, onChange }: { game: GameId; onChange: (game: GameId) => void }) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const info = GAMES.find((option) => option.id === game) ?? GAMES[0]
  return (
    <nav className="game-nav" aria-label={t('Pilih game', 'Choose a game')}>
      <button ref={buttonRef} type="button" className="game-nav__item" aria-haspopup="dialog" aria-expanded={open} title={t('Ganti game', 'Switch game')} onClick={() => setOpen(true)}>
        <GameIcon path={info.icon} />
        <span className="game-nav__label">{info.label}</span>
        {/* Kapsul gacha */}
        <svg className="game-nav__capsule" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path d="M1 8.7h14a7 7 0 0 1-14 0Z" />
          <path d="M1.7 7.3a6.3 6.3 0 0 1 12.6 0Z" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </button>
      {open && (
        <GachaMenu
          game={game}
          onClose={() => {
            setOpen(false)
            // Setelah dialog benar-benar dilepas; sebelumnya halaman di belakangnya tidak bisa difokus.
            requestAnimationFrame(() => buttonRef.current?.focus({ preventScroll: true }))
          }}
          onPick={(next) => {
            setOpen(false)
            onChange(next)
          }}
        />
      )}
    </nav>
  )
}
