/**
 * Icons: Material Symbols Rounded at weight 700, drawn as SVG (design/symbols.ts). `<Icon name="play_arrow" />`
 * takes any name in that file; the older short names (playF, heart, gear…) are mapped below. The drawing is 1em
 * square, so `.x .ms { font-size }` rules size it. New screens use `Sym` from mm/kit.tsx.
 */
import type { CSSProperties } from 'react'
import { SYMBOLS } from './symbols'

/** old name → [Material Symbols name, filled by default] */
const ALIASES = {
  playF: ['play_arrow', true],
  pauseF: ['pause', true],
  prev: ['skip_previous', true],
  next: ['skip_next', true],
  shuffle: ['shuffle'],
  repeat: ['repeat'],
  repeatOne: ['repeat_one'],
  home: ['home'],
  library: ['library_music'],
  search: ['search'],
  newr: ['explore'],
  upload: ['upload'],
  download: ['download'],
  check: ['check'],
  cloud: ['cloud'],
  queue: ['queue_music'],
  lyrics: ['lyrics'],
  volume: ['volume_up'],
  mute: ['volume_off'],
  heart: ['favorite'],
  heartF: ['favorite', true],
  more: ['more_vert'],
  moreH: ['more_horiz'],
  chevD: ['expand_more'],
  chevU: ['expand_less'],
  chevL: ['chevron_left'],
  chevR: ['chevron_right'],
  plus: ['add'],
  clock: ['schedule'],
  smart: ['auto_awesome'],
  playlist: ['queue_music'],
  offline: ['cloud_off'],
  x: ['close'],
  drag: ['drag_indicator'],
  dragHandle: ['drag_handle'],
  grid: ['grid_view'],
  refresh: ['refresh'],
  bell: ['notifications'],
  bellF: ['notifications', true],
  ext: ['open_in_new'],
  eye: ['visibility'],
  gear: ['settings'],
  alert: ['error'],
  dj: ['auto_awesome'],
  radio: ['radio'],
  saveList: ['playlist_add'],
  spark: ['auto_awesome', true],
  back: ['arrow_back'],
  forward: ['arrow_forward'],
  arrowR: ['arrow_forward'],
  reorder: ['reorder'],
  nowPlaying: ['graphic_eq'],
  timeline: ['timeline'],
  radar: ['radar'],
  upcoming: ['upcoming'],
  notifActive: ['notifications_active'],
  notifActiveF: ['notifications_active', true],
  album: ['album'],
  artist: ['person'],
  song: ['music_note'],
  sort: ['sort'],
  tune: ['tune'],
  done: ['done'],
  downloaded: ['download_done'],
  offlinePin: ['offline_pin', true],
  edit: ['edit'],
  delete: ['delete'],
  playNext: ['playlist_play'],
  addQueue: ['queue_music'],
  folder: ['folder'],
  folderClosed: ['folder'],
  folderOff: ['folder_off'],
  logout: ['logout'],
  account: ['account_circle'],
  install: ['install_desktop'],
  update: ['system_update'],
  postponed: ['event_upcoming'],
  bookmark: ['bookmark'],
  bookmarked: ['bookmark_added', true],
  wish: ['bookmark'],
  wished: ['bookmark_added', true],
  wifi: ['wifi'],
  storage: ['storage'],
  sdStorage: ['sd_storage'],
  keyboard: ['keyboard'],
  stats: ['bar_chart'],
  health: ['health_and_safety'],
  mic: ['mic'],
  info: ['info'],
  unfold: ['unfold_more'],
  today: ['today'],
  calendar: ['calendar_month'],
  event: ['event'],
  editCalendar: ['edit_calendar'],
  eventRepeat: ['event_repeat'],
  eventBusy: ['event_busy'],
  explore: ['explore'],
  history: ['history'],
  lock: ['lock'],
  lockClock: ['lock_clock'],
  autorenew: ['autorenew'],
  sync: ['sync'],
  sensors: ['sensors'],
  searchOff: ['search_off'],
  checkCircle: ['check_circle', true],
  arrowDrop: ['arrow_drop_down'],
  following: ['notifications_active'],
  timer: ['timer'],
  filter: ['filter_list'],
  label: ['sell'],
  podcasts: ['podcasts'],
  stopCircle: ['stop_circle'],
  uploadFile: ['upload_file'],
  imageOff: ['hide_image'],
  block: ['block'],
  hide: ['visibility_off'],
  share: ['ios_share'],
  thumbDown: ['thumb_down'],
  warning: ['warning'],
  palette: ['palette'],
  recordVoiceOver: ['record_voice_over'],
  psychology: ['psychology'],
  graphicEq: ['graphic_eq'],
  highQuality: ['high_quality'],
  cloudDownload: ['cloud_download'],
  deleteSweep: ['delete_sweep'],
  concerts: ['confirmation_number'],
  ticket: ['confirmation_number'],
  key: ['key'],
  location: ['location_on', true],
  city: ['location_city'],
  festival: ['festival'],
  globe: ['public'],
  stadium: ['stadium'],
  link: ['link'],
  devices: ['devices'],
  computer: ['computer'],
  smartphone: ['smartphone'],
  speaker: ['speaker'],
} as const satisfies Record<string, readonly [string] | readonly [string, boolean]>

export type IconAlias = keyof typeof ALIASES
/** an old short name or any Material Symbols name */
export type IconName = IconAlias | (string & {})
export const ICON_NAMES = Object.keys(ALIASES) as IconAlias[]

/** the Material Symbols ligature an icon name draws */
export function symbolOf(name: IconName): string {
  const a = (ALIASES as Record<string, readonly [string, boolean?]>)[name]
  return a ? a[0] : name
}

/** names the set has no drawing for */
const STAND_IN: Record<string, string> = { gps_off: 'location_on', insights: 'bar_chart', new_releases: 'album', remove_circle_outline: 'close', sd_storage: 'storage', system_update: 'download' }

export interface IconProps {
  name: IconName
  /** px or CSS length; defaults to the context's size */
  size?: number | string
  className?: string
  style?: CSSProperties
  /** filled glyph (on states); transport glyphs are filled anyway */
  filled?: boolean
  /** accessible label; omit for decorative icons */
  title?: string
}

export function Icon({ name, size, className, style, filled, title }: IconProps) {
  const a = (ALIASES as Record<string, readonly [string, boolean?]>)[name]
  const glyph = a ? a[0] : name
  const fill = filled ?? (a ? !!a[1] : false)
  const p = SYMBOLS[glyph] ?? SYMBOLS[STAND_IN[glyph] ?? 'help']
  return (
    <span
      className={'sn-icon ms' + (fill ? '' : ' sn-icon--line') + (className ? ' ' + className : '')}
      style={size !== undefined ? { fontSize: size, ...style } : style}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <svg width="1em" height="1em" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true">
        <path d={p?.[fill ? 1 : 0]} />
      </svg>
    </span>
  )
}
