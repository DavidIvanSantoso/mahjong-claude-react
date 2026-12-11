import { t } from '../i18n'

export type GameId = 'mahjong' | 'uno' | 'capsa' | 'bomkata' | 'armada' | 'asbun' | 'palung' | 'labirin' | 'koboi' | 'ash'

export interface GameInfo {
  id: GameId
  label: string
  /** Warna kapsul game ini di menu gacha. */
  accent: string
  players: () => string
  about: () => string
  /** Path SVG 16 × 16. */
  icon: string
}

const players = (range: string) => () => t(`${range} pemain`, range === '1' ? '1 player' : `${range} players`)

/** Semua game di situs ini, urut seperti di menu. Menambah game cukup menambah satu entri (jumlahnya tidak dibatasi). */
export const GAMES: GameInfo[] = [
  // Ubin tegak dengan lingkaran (ubin bulat)
  {
    id: 'mahjong',
    label: 'Mahjong',
    accent: '#3fd18e',
    players: players('2–4'),
    about: () => t('Kumpulkan 4 set dan 1 pair.', 'Collect 4 sets and 1 pair.'),
    icon: 'M4.5 1h7A1.5 1.5 0 0 1 13 2.5v11a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 13.5v-11A1.5 1.5 0 0 1 4.5 1ZM8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm0 1.6a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8Z',
  },
  // Kartu miring dengan oval di tengah
  {
    id: 'uno',
    label: 'UNO',
    accent: '#ff4d5e',
    players: players('2–6'),
    about: () => t('Habiskan kartumu lebih dulu.', 'Be the first to empty your hand.'),
    icon: 'M4 1h8a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 12 15H4a1.5 1.5 0 0 1-1.5-1.5v-11A1.5 1.5 0 0 1 4 1Zm6.3 3.2c-1-.6-2.9.3-4.1 2.2-1.2 1.9-1.4 3.9-.5 4.4 1 .6 2.9-.3 4.1-2.2 1.2-1.9 1.4-3.9.5-4.4Z',
  },
  // Sekop
  {
    id: 'capsa',
    label: 'Capsa',
    accent: '#ffd23f',
    players: players('2–4'),
    about: () => t('Banting kombinasi kartu terkuat.', 'Slam down the strongest combo.'),
    icon: 'M8 1.5C6.2 4.3 2 6.3 2 9.8a3 3 0 0 0 5.1 2.15L6.3 15h3.4l-.8-3.05A3 3 0 0 0 14 9.8c0-3.5-4.2-5.5-6-8.3Z',
  },
  // Bom dengan sumbu
  {
    id: 'bomkata',
    label: 'KA-BOOM!',
    accent: '#ff5fb8',
    players: players('2–8'),
    about: () => t('Ketik kata sebelum bom meledak.', 'Type a word before the bomb blows.'),
    icon: 'M7 5a5 5 0 1 0 .01 0ZM5 8a1 1 0 1 1 0 2 1 1 0 0 1 0-2ZM8.5 4.6l1.6-1.6 1 1-1.6 1.6ZM11.5 1h1.5v1.5h-1.5Z',
  },
  // Kapal dengan anjungan dan bendera
  {
    id: 'armada',
    label: 'Armada Royale',
    accent: '#6b7bff',
    players: players('2–6'),
    about: () => t('Tenggelamkan semua armada lawan.', 'Sink every rival fleet.'),
    icon: 'M1 9h14l-2.5 4h-9ZM5 6.5h5V9H5ZM7 2h1v4.5H7ZM8 2l3.5 1.5L8 5Z',
  },
  // Kaca pembesar
  {
    id: 'asbun',
    label: 'ASBUN',
    accent: '#c86bf0',
    players: players('4–10'),
    about: () => t('Temukan penyusup lewat kata.', 'Expose the impostor through words.'),
    icon: 'M6.5 1a5.5 5.5 0 1 0 3.4 9.8l3.6 3.6 1.4-1.4-3.6-3.6A5.5 5.5 0 0 0 6.5 1Zm0 2a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z',
  },
  // Ikan dengan mata
  {
    id: 'palung',
    label: 'PALUNG',
    accent: '#4fb8ff',
    players: players('1'),
    about: () => t('Ketik cepat, selami palung.', 'Type fast, dive the trench.'),
    icon: 'M1 8.5C3 5 7 4 10 6l4-3v10l-4-3c-3 2-7 1-9-1.5ZM4.6 7.1a.9.9 0 1 0 0 1.8.9.9 0 0 0 0-1.8Z',
  },
  // Labirin kotak dengan jalan masuk
  {
    id: 'labirin',
    label: 'LABIRIN',
    accent: '#b4f03c',
    players: players('1–8'),
    about: () => t('Balapan keluar dari kegelapan.', 'Race your way out of the dark.'),
    icon: 'M1 1h14v14H9v-2h4V3H3v10h4v2H1ZM5 5h6v2H7v2h2v2H5Z',
  },
  // Topi koboi
  {
    id: 'koboi',
    label: 'KOBOI',
    accent: '#2ec9be',
    players: players('1'),
    about: () => t('Hindari peluru, balas tembak.', 'Dodge the bullets, shoot back.'),
    icon: 'M5 3.5c1-.8 1.7.6 3 .6s2-1.4 3-.6c.8.6 1 3 1 5H4c0-2 .2-4.4 1-5ZM1 9.5c1 .9 3.6 1.5 7 1.5s6-.6 7-1.5c.3 1.6-2.5 3-7 3s-7.3-1.4-7-3Z',
  },
  // Menara kastel di atas lava
  {
    id: 'ash',
    label: 'Kingdom of Ash',
    accent: '#ff8a3d',
    players: players('1–6'),
    about: () => t('Panjat reruntuhan, kalahkan lava.', 'Climb the ruins, outrun the lava.'),
    icon: 'M3 1h2.5v2h1.3V1h2.4v2h1.3V1H13v9H9.5V7.5a1.5 1.5 0 0 0-3 0V10H3ZM1 11.5c1.2-1 2.3-1 3.5 0s2.3 1 3.5 0 2.3-1 3.5 0 2.3 1 3.5 0V15H1Z',
  },
]
