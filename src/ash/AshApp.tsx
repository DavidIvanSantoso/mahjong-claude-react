import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import ashFavicon from '../assets/ash-favicon.svg'
import { CreatorCredit } from '../components/HomeScreen'
import { MusicSlot } from '../components/MusicPlayer'
import { CODE_LENGTH, normalizeCode } from '../net/online'
import { platformUrl, spriteUrl } from './art'
import { BOT_NAMES, BOTS, COLORS, HEROES, HZ, MAX_PLAYERS, MIN_PLAYERS, POWERS, type BotLevel, type PlatformType } from './config'
import { LocalGame } from './frame'
import { formatTime, GameView } from './GameView'
import { HomeScene } from './HomeScene'
import type { Result, RosterEntry } from './match'
import { useAshGuestRoom, useAshHostRoom, type AshError, type AshRoom } from './net'
import { loadBest, saveBest, updateSettings, useSettings } from './settings'
import { sfx } from './sfx'
import { randomSeed } from './world'

const FONT_HREF = 'https://fonts.googleapis.com/css2?family=Pirata+One&family=Alegreya+Sans:wght@400;500;700;800&display=swap'
const LEVELS = Object.keys(BOTS) as BotLevel[]

/** Tema (ash.css, `:root[data-game='ash']`), font, judul tab, dan ikon tab selama layar ini terbuka. */
function useAshTheme() {
  useEffect(() => {
    const root = document.documentElement
    const title = document.title
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    const previousIcon = icon?.getAttribute('href') ?? null
    root.dataset.game = 'ash'
    document.title = 'Kingdom of Ash - Panjat atau Terbakar'
    icon?.setAttribute('href', ashFavicon)
    if (!document.querySelector(`link[href="${FONT_HREF}"]`)) {
      const font = document.createElement('link')
      font.rel = 'stylesheet'
      font.href = FONT_HREF
      document.head.appendChild(font)
    }
    return () => {
      delete root.dataset.game
      document.title = title
      if (icon && previousIcon !== null) icon.setAttribute('href', previousIcon)
    }
  }, [])
}

/** Kode room dari link undangan (?game=ash&room=KODE). */
function invitedRoom(): string {
  const params = new URLSearchParams(window.location.search)
  return params.get('game') === 'ash' ? normalizeCode(params.get('room') ?? '') : ''
}

function errorMessage(error: AshError | null): string {
  switch (error?.code) {
    case 'id-taken':
      return 'Kode room sudah dipakai. Coba buat room lagi.'
    case 'host-failed':
      return `Gagal membuat room (${error.detail}). Periksa koneksi internet.`
    case 'started':
      return 'Pertandingan di room ini sedang berlangsung. Tunggu sampai selesai, lalu coba lagi.'
    case 'full':
      return `Room sudah penuh (maksimal ${MAX_PLAYERS} pemain).`
    case 'host-lost':
      return 'Koneksi ke host terputus, jadi pertandingan berakhir. Minta host membuat room baru.'
    case 'not-found':
      return 'Room tidak ditemukan. Periksa kodenya dan pastikan host masih membuka room.'
    case 'unreachable':
      return 'Tidak bisa tersambung ke host. Biasanya karena jaringan (data seluler, WiFi kantor/kampus) menghalangi koneksi langsung antarperangkat. Coba jaringan lain, mis. WiFi yang sama dengan host.'
    case 'connect-failed':
      return `Gagal terhubung (${error.detail}). Periksa koneksi internet.`
    case 'version':
      return 'Versi game kamu berbeda dengan host. Muat ulang halaman (Ctrl+F5) di kedua perangkat.'
    default:
      return ''
  }
}

// ---------- Potongan bersama ----------

function Dialog({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])
  return (
    <dialog ref={ref} className="ka-dialog" aria-label={label} onClose={onClose} onClick={(event) => event.target === ref.current && onClose()}>
      <div className="ka-panel ka-dialog__card">{children}</div>
    </dialog>
  )
}

function HeroPicker({ value, onChange }: { value: number; onChange: (hero: number) => void }) {
  return (
    <div className="ka-heroes" role="radiogroup" aria-label="Pilih karakter">
      {HEROES.map((hero, i) => (
        <button key={hero.name} type="button" role="radio" aria-checked={i === value} className={i === value ? 'is-active' : ''} onClick={() => onChange(i)}>
          <img src={spriteUrl('hero', i)} alt="" />
          <span>{hero.name}</span>
        </button>
      ))}
    </div>
  )
}

function LevelPicker({ value, onChange, disabled }: { value: BotLevel; onChange: (level: BotLevel) => void; disabled?: boolean }) {
  return (
    <div className="ka-segment" role="radiogroup" aria-label="Tingkat bot">
      {LEVELS.map((level) => (
        <button key={level} type="button" role="radio" aria-checked={level === value} className={level === value ? 'is-active' : ''} disabled={disabled} onClick={() => onChange(level)}>
          {BOTS[level].label}
        </button>
      ))}
    </div>
  )
}

function Stepper({ value, min, max, onChange, label, disabled }: { value: number; min: number; max: number; onChange: (value: number) => void; label: string; disabled?: boolean }) {
  return (
    <div className="ka-stepper" role="group" aria-label={label}>
      <button type="button" className="ka-icon-btn" disabled={disabled || value <= min} onClick={() => onChange(value - 1)} aria-label={`Kurangi ${label}`}>
        −
      </button>
      <strong aria-live="polite">{value}</strong>
      <button type="button" className="ka-icon-btn" disabled={disabled || value >= max} onClick={() => onChange(value + 1)} aria-label={`Tambah ${label}`}>
        +
      </button>
    </div>
  )
}

const PLATFORM_GUIDE: [PlatformType, string, string][] = [
  ['normal', 'Batu', 'Aman dan paling umum.'],
  ['ice', 'Es', 'Licin: rem lebih awal.'],
  ['crumbling', 'Retak', 'Runtuh 1,5 detik setelah diinjak; makin tinggi makin cepat.'],
  ['phase', 'Gaib', 'Muncul dan hilang bergantian; berkedip sebelum hilang.'],
  ['bouncy', 'Genderang', 'Memantulkanmu tinggi ke atas.'],
  ['falling', 'Besi gantung', 'Rantainya putus, lalu jatuh sesaat setelah diinjak.'],
]

function GuideDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} label="Cara main">
      <h2 className="ka-title">Cara Main</h2>
      <p>
        Lava naik dari bawah reruntuhan. Panjat platform demi platform; yang menyentuh lava gugur, dan <strong>pemain terakhir yang hidup menang</strong>.
      </p>
      <ul className="ka-guide__keys">
        <li>
          <kbd>A</kbd> <kbd>D</kbd> atau <kbd>←</kbd> <kbd>→</kbd> bergerak
        </li>
        <li>
          <kbd>Spasi</kbd> / <kbd>W</kbd> lompat (tahan = lebih tinggi)
        </li>
        <li>
          <kbd>E</kbd> memakai power-up
        </li>
        <li>
          <kbd>Esc</kbd> menu
        </li>
      </ul>
      <p className="ka-muted">Di HP/tablet pakai tombol di layar. Platform bisa ditembus dari bawah. Mendarat di kepala lawan membuatmu memantul dan mendorongnya turun.</p>
      <h3>Platform</h3>
      <ul className="ka-guide__list">
        {PLATFORM_GUIDE.map(([type, name, text]) => (
          <li key={type}>
            <img className="ka-guide__plat" src={platformUrl(type)} alt="" />
            <span>
              <strong>{name}.</strong> {text}
            </span>
          </li>
        ))}
      </ul>
      <h3>Makin tinggi, makin kejam</h3>
      <p>
        Platform mengecil, lebih cepat runtuh, dan mulai <strong>berduri</strong>. Duri abu-abu selalu tajam; duri berpangkal merah keluar-masuk dan mengintip dulu sebelum keluar. Kena duri membuatmu terpental dan pusing; Perisai menahannya. Selalu ada jalan yang bebas duri.
      </p>
      <h3>Power-up (bawa satu)</h3>
      <ul className="ka-guide__list">
        {POWERS.map((power, i) =>
          i === 0 ? null : (
            <li key={power.name}>
              <img src={spriteUrl('power', i)} alt="" />
              <span>
                <strong>{power.name}.</strong> {power.desc}
              </span>
            </li>
          ),
        )}
      </ul>
      <h3>Bencana</h3>
      <p>Kerajaan murka berkala, makin sering dan makin kuat, dengan peringatan 2,5 detik: letupan lava (naik 2× lebih cepat atau lebih), hujan meteor (hindari kolom merah), atau badai abu (angin mendorongmu di udara).</p>
      <button type="button" className="ka-btn ka-btn--primary" onClick={onClose}>
        Mengerti
      </button>
    </Dialog>
  )
}

function SettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const settings = useSettings()
  return (
    <Dialog open={open} onClose={onClose} label="Pengaturan">
      <h2 className="ka-title">Pengaturan</h2>
      <label className="ka-field">
        <span>Volume efek suara: {Math.round(settings.volume * 100)}%</span>
        <input type="range" min={0} max={1} step={0.05} value={settings.volume} onChange={(event) => updateSettings({ volume: Number(event.target.value) })} onPointerUp={() => sfx.pick()} />
      </label>
      <label className="ka-check">
        <input type="checkbox" checked={settings.shake} onChange={(event) => updateSettings({ shake: event.target.checked })} />
        Getaran layar
      </label>
      <label className="ka-check">
        <input type="checkbox" checked={settings.reduceFlash} onChange={(event) => updateSettings({ reduceFlash: event.target.checked })} />
        Kurangi kilatan dan bara
      </label>
      <p className="ka-muted">Volume musik diatur lewat tombol not musik.</p>
      <button type="button" className="ka-btn ka-btn--primary" onClick={onClose}>
        Selesai
      </button>
    </Dialog>
  )
}

// ---------- Beranda dan persiapan ----------

function Home({ nav, onSolo, onClimb, onCreate, onJoin, onGuide, onSettings }: { nav: ReactNode; onSolo: () => void; onClimb: () => void; onCreate: () => void; onJoin: () => void; onGuide: () => void; onSettings: () => void }) {
  const best = useMemo(loadBest, [])
  return (
    <main className="ka-home">
      <HomeScene />
      {nav}
      <div className="home__tools">
        <MusicSlot />
      </div>
      <section className="ka-home__card" aria-labelledby="ka-logo">
        <h1 id="ka-logo" className="ka-logo">
          <span>Kingdom of</span>
          <strong>Ash</strong>
        </h1>
        <p className="ka-tagline">Kerajaan telah jatuh. Panjat, atau terbakar bersamanya.</p>
        <div className="ka-home__actions">
          <button type="button" className="ka-btn ka-btn--primary ka-btn--big" onClick={onCreate}>
            Buat Room
          </button>
          <button type="button" className="ka-btn ka-btn--big" onClick={onJoin}>
            Gabung Room
          </button>
          <button type="button" className="ka-btn" onClick={onSolo}>
            Lawan Bot
          </button>
          <button type="button" className="ka-btn" onClick={onClimb}>
            Pendakian
            <small>{best ? `rekor ${best} m` : 'sendirian'}</small>
          </button>
        </div>
        <div className="ka-home__links">
          <button type="button" className="ka-link" onClick={onGuide}>
            Cara main
          </button>
          <button type="button" className="ka-link" onClick={onSettings}>
            Pengaturan
          </button>
        </div>
        <p className="ka-muted ka-home__note">
          Online {MIN_PLAYERS}–{MAX_PLAYERS} pemain · bisa ditambah bot · keyboard atau sentuh
        </p>
      </section>
      <CreatorCredit />
    </main>
  )
}

type SetupMode = 'create' | 'join' | 'solo' | 'climb'
const SETUP_TITLE: Record<SetupMode, string> = { create: 'Buat Room', join: 'Gabung Room', solo: 'Lawan Bot', climb: 'Pendakian' }

function Setup({ mode, onSubmit, onBack }: { mode: SetupMode; onSubmit: (value: { name: string; hero: number; code: string; bots: number; level: BotLevel }) => void; onBack: () => void }) {
  const settings = useSettings()
  const [name, setName] = useState(settings.name)
  const [code, setCode] = useState(invitedRoom)
  const [bots, setBots] = useState(3)
  const [level, setLevel] = useState<BotLevel>('sedang')
  const online = mode === 'create' || mode === 'join'
  const valid = (!online || name.trim()) && (mode !== 'join' || code.length === CODE_LENGTH)
  function submit(event: FormEvent) {
    event.preventDefault()
    if (!valid) return
    if (online) updateSettings({ name: name.trim() })
    onSubmit({ name: name.trim() || 'Kamu', hero: settings.hero, code, bots: mode === 'climb' ? 0 : bots, level })
  }
  return (
    <main className="ka-page">
      <form className="ka-panel ka-setup" onSubmit={submit}>
        <button type="button" className="ka-link ka-setup__back" onClick={onBack}>
          ← Kembali
        </button>
        <h1 className="ka-title">{SETUP_TITLE[mode]}</h1>
        {mode === 'climb' && <p className="ka-muted">Sendirian melawan lava. Seberapa tinggi kamu bisa memanjat?</p>}
        {online && (
          <label className="ka-field">
            <span>Nama kamu</span>
            <input type="text" maxLength={16} placeholder="Nama" value={name} autoFocus onChange={(event) => setName(event.target.value)} />
          </label>
        )}
        {mode === 'join' && (
          <label className="ka-field">
            <span>Kode room</span>
            <input type="text" className="ka-code-input" placeholder="KODE" autoCapitalize="characters" autoComplete="off" value={code} onChange={(event) => setCode(normalizeCode(event.target.value))} />
          </label>
        )}
        <div className="ka-field">
          <span>Karakter (kemampuannya sama)</span>
          <HeroPicker value={settings.hero} onChange={(hero) => updateSettings({ hero })} />
        </div>
        {mode === 'solo' && (
          <div className="ka-row">
            <div className="ka-field">
              <span>Jumlah bot</span>
              <Stepper value={bots} min={1} max={MAX_PLAYERS - 1} onChange={setBots} label="jumlah bot" />
            </div>
            <div className="ka-field">
              <span>Tingkat</span>
              <LevelPicker value={level} onChange={setLevel} />
            </div>
          </div>
        )}
        <button type="submit" className="ka-btn ka-btn--primary ka-btn--big" disabled={!valid}>
          {mode === 'create' ? 'Buat Room' : mode === 'join' ? 'Gabung' : 'Mulai'}
        </button>
      </form>
    </main>
  )
}

// ---------- Hasil ----------

function Standings({ result, roster, local, offline }: { result: Result; roster: RosterEntry[]; local: number | null; offline?: (i: number) => boolean }) {
  return (
    <div className="ka-standings">
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Pemain</th>
            <th>Tinggi</th>
            <th>Bertahan</th>
            <th title="Lawan yang gugur dalam 4 detik setelah seranganmu">Jatuhkan</th>
            <th>Power-up</th>
          </tr>
        </thead>
        <tbody>
          {result.standings.map((row) => (
            <tr key={row.player} className={row.player === local ? 'is-me' : ''}>
              <td>{row.rank}</td>
              <td className="ka-standings__name">
                <img src={spriteUrl('hero', roster[row.player].hero)} alt="" />
                <span style={{ color: COLORS[row.player] }}>{roster[row.player].name}</span>
                {roster[row.player].bot && <small>bot</small>}
                {offline?.(row.player) && <small>terputus</small>}
              </td>
              <td>{row.height} m</td>
              <td>{formatTime(row.ticks / HZ)}</td>
              <td>{row.knocks}</td>
              <td>{row.picks}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ResultPanel({ result, roster, local, children, offline }: { result: Result; roster: RosterEntry[]; local: number | null; children: ReactNode; offline?: (i: number) => boolean }) {
  const winner = result.winner < 0 ? null : roster[result.winner]
  const title = !winner ? 'Seri! Semua ditelan lava' : result.winner === local ? 'Kamu bertahan!' : `${winner.name} bertahan!`
  return (
    <div className="ka-overlay" role="dialog" aria-label="Hasil pertandingan">
      <div className="ka-panel ka-result">
        <p className="ka-eyebrow">Pertandingan selesai · {formatTime(result.ticks / HZ)}</p>
        {winner && <img className="ka-result__hero" src={spriteUrl('hero', winner.hero)} alt="" />}
        <h2 className="ka-title">{title}</h2>
        <Standings result={result} roster={roster} local={local} offline={offline} />
        {children}
      </div>
    </div>
  )
}

// ---------- Permainan di satu perangkat ----------

function SoloGame({ name, hero, bots, level, onExit, onSettings }: { name: string; hero: number; bots: number; level: BotLevel; onExit: () => void; onSettings: () => void }) {
  const [run, setRun] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  const [best, setBest] = useState(loadBest)
  const [record, setRecord] = useState(false)
  const game = useMemo(() => {
    const others = HEROES.map((_, i) => i).filter((i) => i !== hero)
    const roster: RosterEntry[] = [{ name, hero, seat: 0 }, ...Array.from({ length: bots }, (_, i) => ({ name: BOT_NAMES[i], hero: others[i], seat: -1, bot: level }))]
    return new LocalGame(randomSeed(), roster, (done) => {
      setResult(done)
      const mine = done.standings.find((row) => row.player === 0)!
      if (done.winner === 0) sfx.win()
      else sfx.lose()
      if (bots === 0 && mine.height > loadBest()) {
        saveBest(mine.height)
        setBest(mine.height)
        setRecord(true)
      }
    })
    // `run` = permainan baru dengan pengaturan yang sama.
  }, [name, hero, bots, level, run])
  const again = () => {
    setResult(null)
    setRecord(false)
    setRun((n) => n + 1)
  }
  const actions = (
    <div className="ka-actions">
      <button type="button" className="ka-btn ka-btn--primary" autoFocus onClick={again}>
        Main lagi
      </button>
      <button type="button" className="ka-btn" onClick={onExit}>
        Menu utama
      </button>
    </div>
  )
  return (
    <GameView key={run} sample={game.sample} roster={game.roster} local={0} goAt={game.goAt} over={result !== null} online={false} onSettings={onSettings} onExit={onExit}>
      {result &&
        (bots === 0 ? (
          <div className="ka-overlay" role="dialog" aria-label="Hasil pendakian">
            <div className="ka-panel ka-result">
              <p className="ka-eyebrow">Pendakian · {formatTime(result.ticks / HZ)}</p>
              <h2 className="ka-title">{record ? 'Rekor baru!' : 'Ditelan lava'}</h2>
              <p className="ka-result__height">{result.standings[0].height} m</p>
              <p className="ka-muted">
                Rekor {best} m · {result.standings[0].picks} power-up
              </p>
              {actions}
            </div>
          </div>
        ) : (
          <ResultPanel result={result} roster={game.roster} local={0}>
            {actions}
          </ResultPanel>
        ))}
    </GameView>
  )
}

// ---------- Online ----------

function Lobby({ room, onExit }: { room: AshRoom; onExit: () => void }) {
  const [copied, setCopied] = useState('')
  const { players, bots, botLevel } = room.lobby
  const me = players[room.seat]
  const present = players.filter((player) => player.connected).length
  const invite = `${window.location.origin}${window.location.pathname}?game=ash&room=${room.code}`
  const copy = (text: string, what: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(what)
      setTimeout(() => setCopied(''), 1500)
    })
  }
  const setHero = (hero: number) => {
    updateSettings({ hero })
    room.setHero(hero)
  }
  const waiting =
    present + bots < MIN_PLAYERS ? `Butuh minimal ${MIN_PLAYERS} peserta: tunggu pemain lain atau tambah bot.` : players.some((player, i) => i > 0 && player.connected && !player.ready) ? 'Menunggu semua pemain siap.' : ''
  return (
    <main className="ka-page">
      <section className="ka-panel ka-lobby" aria-labelledby="ka-lobby-title">
        <header className="ka-lobby__head">
          <h1 id="ka-lobby-title" className="ka-title">
            Room <span className="ka-code">{room.code}</span>
          </h1>
          <div className="ka-lobby__share">
            <button type="button" className="ka-btn ka-btn--small" onClick={() => copy(room.code, 'kode')}>
              {copied === 'kode' ? 'Tersalin!' : 'Salin kode'}
            </button>
            <button type="button" className="ka-btn ka-btn--small" onClick={() => copy(invite, 'link')}>
              {copied === 'link' ? 'Tersalin!' : 'Salin link'}
            </button>
          </div>
        </header>
        <ul className="ka-slots" aria-label={`Pemain (${players.length}/${MAX_PLAYERS})`}>
          {Array.from({ length: MAX_PLAYERS }, (_, i) => {
            const player = players[i]
            if (!player)
              return (
                <li key={i} className="ka-slot-card is-empty">
                  {i < players.length + bots ? `Bot ${BOTS[botLevel].label}` : 'Slot kosong'}
                </li>
              )
            const status = !player.connected ? 'Terputus' : i === 0 ? 'Host' : player.ready ? 'Siap' : 'Belum siap'
            return (
              <li key={i} className={`ka-slot-card ${player.connected ? '' : 'is-offline'} ${i === room.seat ? 'is-me' : ''}`} style={{ ['--player' as string]: COLORS[i] }}>
                <img src={spriteUrl('hero', player.hero)} alt={HEROES[player.hero].name} />
                <strong>
                  {player.name}
                  {i === room.seat && ' (kamu)'}
                </strong>
                <span className={player.ready && player.connected ? 'is-ready' : ''}>
                  {status}
                  {player.wins > 0 && ` · ♛ ${player.wins}`}
                </span>
              </li>
            )
          })}
        </ul>
        <div className="ka-field">
          <span>Karaktermu</span>
          <HeroPicker value={me?.hero ?? 0} onChange={setHero} />
        </div>
        <div className="ka-row">
          <div className="ka-field">
            <span>Bot tambahan</span>
            <Stepper value={bots} min={0} max={MAX_PLAYERS - players.length} disabled={!room.isHost} onChange={(n) => room.configure(n, botLevel)} label="bot" />
          </div>
          <div className="ka-field">
            <span>Tingkat bot</span>
            <LevelPicker value={botLevel} disabled={!room.isHost} onChange={(level) => room.configure(bots, level)} />
          </div>
        </div>
        <footer className="ka-lobby__foot">
          {room.isHost ? (
            <button type="button" className="ka-btn ka-btn--primary ka-btn--big" disabled={!room.canStart} onClick={room.start}>
              Mulai pertandingan
            </button>
          ) : (
            <button type="button" className={`ka-btn ka-btn--big ${me?.ready ? '' : 'ka-btn--primary'}`} onClick={() => room.setReady(!me?.ready)}>
              {me?.ready ? 'Batal siap' : 'Siap!'}
            </button>
          )}
          <p className="ka-muted" aria-live="polite">
            {room.isHost ? waiting || 'Semua siap. Mulai kapan saja!' : me?.ready ? 'Menunggu host memulai…' : 'Tekan Siap kalau sudah siap.'}
          </p>
          <button type="button" className="ka-link" onClick={onExit}>
            Keluar dari room
          </button>
        </footer>
      </section>
    </main>
  )
}

function OnlineMatch({ room, onExit, onSettings }: { room: AshRoom; onExit: () => void; onSettings: () => void }) {
  const { roster, result, phase } = room.match!
  useEffect(() => {
    if (phase !== 'over' || !result) return
    if (result.winner === room.player) sfx.win()
    else sfx.lose()
  }, [phase, result?.ticks, room.player])
  return (
    <GameView sample={room.sample} roster={roster} local={room.player} goAt={room.goAt ?? 0} over={phase === 'over'} online onSettings={onSettings} onExit={onExit}>
      {phase === 'over' && result && (
        <ResultPanel result={result} roster={roster} local={room.player} offline={(i) => roster[i].seat >= 0 && room.lobby.players[roster[i].seat]?.connected === false}>
          {room.isHost ? (
            <>
              <div className="ka-actions">
                <button type="button" className="ka-btn ka-btn--primary" disabled={!room.canStart} onClick={room.start}>
                  Main lagi
                </button>
                <button type="button" className="ka-btn" onClick={room.toLobby}>
                  Kembali ke lobi
                </button>
              </div>
              {!room.canStart && <p className="ka-muted">Butuh minimal {MIN_PLAYERS} peserta untuk main lagi.</p>}
            </>
          ) : (
            <p className="ka-muted">Menunggu host memulai lagi atau kembali ke lobi…</p>
          )}
          <button type="button" className="ka-link" onClick={onExit}>
            Keluar dari room
          </button>
        </ResultPanel>
      )}
    </GameView>
  )
}

function RoomView({ room, onExit, onSettings }: { room: AshRoom; onExit: () => void; onSettings: () => void }) {
  const joined = room.lobby.players.length
  const previous = useRef(joined)
  useEffect(() => {
    if (joined > previous.current) sfx.join()
    previous.current = joined
  }, [joined])
  if (room.status === 'error')
    return (
      <main className="ka-page">
        <div className="ka-panel ka-setup" role="alert">
          <h1 className="ka-title">Tidak terhubung</h1>
          <p>{errorMessage(room.error)}</p>
          {room.error?.code === 'unreachable' && room.error.detail && <p className="ka-muted">Detail teknis: {room.error.detail}</p>}
          {!room.isHost && (
            <button type="button" className="ka-btn ka-btn--primary" onClick={room.retry}>
              Coba lagi
            </button>
          )}
          <button type="button" className="ka-btn" onClick={onExit}>
            Kembali ke menu
          </button>
        </div>
      </main>
    )
  if (room.status === 'connecting')
    return (
      <main className="ka-page">
        <div className="ka-panel ka-setup" aria-live="polite">
          <h1 className="ka-title">{room.isHost ? 'Membuka room…' : `Mencari room ${room.code}…`}</h1>
          <button type="button" className="ka-btn" onClick={onExit}>
            Batal
          </button>
        </div>
      </main>
    )
  if (room.match) return <OnlineMatch key={room.match.id} room={room} onExit={onExit} onSettings={onSettings} />
  return <Lobby room={room} onExit={onExit} />
}

interface RoomProps {
  name: string
  hero: number
  onExit: () => void
  onSettings: () => void
}
function HostGame({ name, hero, ...rest }: RoomProps) {
  return <RoomView room={useAshHostRoom(name, hero)} {...rest} />
}
function GuestGame({ name, hero, code, ...rest }: RoomProps & { code: string }) {
  return <RoomView room={useAshGuestRoom(code, name, hero)} {...rest} />
}

// ---------- Akar ----------

type Screen =
  | { kind: 'home' }
  | { kind: 'setup'; mode: SetupMode }
  | { kind: 'solo'; name: string; hero: number; bots: number; level: BotLevel }
  | { kind: 'host'; name: string; hero: number }
  | { kind: 'guest'; name: string; hero: number; code: string }

export function AshApp({ nav }: { nav: ReactNode }) {
  useAshTheme()
  const [screen, setScreen] = useState<Screen>(() => (invitedRoom() ? { kind: 'setup', mode: 'join' } : { kind: 'home' }))
  const [dialog, setDialog] = useState<'guide' | 'settings' | null>(null)
  const goHome = () => setScreen({ kind: 'home' })
  const openSettings = () => setDialog('settings')
  const setup = (mode: SetupMode) => setScreen({ kind: 'setup', mode })
  function view() {
    switch (screen.kind) {
      case 'home':
        return <Home nav={nav} onSolo={() => setup('solo')} onClimb={() => setup('climb')} onCreate={() => setup('create')} onJoin={() => setup('join')} onGuide={() => setDialog('guide')} onSettings={openSettings} />
      case 'setup':
        return (
          <Setup
            mode={screen.mode}
            onBack={goHome}
            onSubmit={({ name, hero, code, bots, level }) =>
              setScreen(screen.mode === 'create' ? { kind: 'host', name, hero } : screen.mode === 'join' ? { kind: 'guest', name, hero, code } : { kind: 'solo', name: 'Kamu', hero, bots, level })
            }
          />
        )
      case 'solo':
        return <SoloGame name={screen.name} hero={screen.hero} bots={screen.bots} level={screen.level} onExit={goHome} onSettings={openSettings} />
      case 'host':
        return <HostGame name={screen.name} hero={screen.hero} onExit={goHome} onSettings={openSettings} />
      case 'guest':
        return <GuestGame name={screen.name} hero={screen.hero} code={screen.code} onExit={goHome} onSettings={openSettings} />
    }
  }
  return (
    <>
      {view()}
      <GuideDialog open={dialog === 'guide'} onClose={() => setDialog(null)} />
      <SettingsDialog open={dialog === 'settings'} onClose={() => setDialog(null)} />
    </>
  )
}
