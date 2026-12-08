export const formatBytes = (bytes: number | null | undefined): string => {
  if (!bytes || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const digits = unit === 0 ? 0 : value < 10 ? 1 : value < 100 ? 1 : 0
  return `${value.toFixed(digits)} ${units[unit]}`
}

/** wsmedia:// URL that streams a file straight from the phone (Range-capable). */
export const mediaUrl = (udid: string, devicePath: string) =>
  `wsmedia://localhost/${udid}/${encodeURIComponent(devicePath)}`

import { getLang, Lang } from '../i18n'

const MONTH_KEYS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH_NAMES: Record<Lang, string[]> = {
  uz: ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  ru: ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'],
}

/** afcclient `ls -l` dates look like "Nov 06 2026 09:54:01" or "06 Nov 2026 ..." */
export const formatShortDate = (raw: string): string => {
  if (!raw) return ''
  const parts = raw.split(/\s+/)
  const idx = parts.map((p) => MONTH_KEYS.indexOf(p)).find((i) => i >= 0)
  const day = parts.find((p) => /^\d{1,2}$/.test(p))
  if (idx !== undefined && day) {
    const lang = getLang()
    const name = MONTH_NAMES[lang][idx]
    return lang === 'uz' ? `${parseInt(day, 10)}-${name}` : `${parseInt(day, 10)} ${name}`
  }
  return parts.slice(0, 2).join(' ')
}

/** "107APPLE/IMG_7214" — pairs a photo with its .AAE edit file */
export const sidecarKey = (album: string, name: string) => `${album}/${name.replace(/\.[^.]+$/, '').toUpperCase()}`
