export type Day = {
  words: number
  millis: number
  dictations: number
  hours?: Record<number, number>
}
export type Days = Record<string, Day>
export const periods = ['today', 'yesterday', 'week', 'month', 'allTime'] as const
export type Period = (typeof periods)[number]
type Unit = 'hour' | 'day' | 'month' | 'year'

const hourMs = 3_600_000
const dayMs = 24 * hourMs
const iso = (stamp: number) => new Date(stamp).toISOString().slice(0, 10)

export function localDay(now: Date) {
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
}

function interval(days: Days, period: Period, today: number) {
  const end = period === 'yesterday' ? today - dayMs : today
  let start = end
  if (period === 'week') start -= 6 * dayMs
  if (period === 'month') start -= 29 * dayMs
  if (period === 'allTime') {
    const first = Object.keys(days).sort()[0]
    if (first) start = Math.min(Date.parse(first), end)
  }
  const earliest = new Date(start)
  const latest = new Date(end)
  const years = latest.getUTCFullYear() - earliest.getUTCFullYear()
  const months = years * 12 + latest.getUTCMonth() - earliest.getUTCMonth() + 1
  let unit: Unit = 'day'
  if (start === end) unit = 'hour'
  else if (end - start > 30 * dayMs) unit = months <= 24 ? 'month' : 'year'
  return { start, end, unit }
}

function bucket(stamp: number, unit: Unit) {
  const date = new Date(stamp)
  if (unit === 'year') return Date.UTC(date.getUTCFullYear(), 0)
  if (unit === 'month') return Date.UTC(date.getUTCFullYear(), date.getUTCMonth())
  return stamp
}

function advance(stamp: number, unit: Unit) {
  if (unit === 'day') return stamp + dayMs
  const date = new Date(stamp)
  return date.setUTCMonth(date.getUTCMonth() + (unit === 'month' ? 1 : 12))
}

export function summarize(days: Days, period: Period, today: number) {
  const { start, end, unit } = interval(days, period, today)
  const amounts = new Map<number, number>()
  let words = 0
  let millis = 0
  let dictations = 0
  for (const [key, day] of Object.entries(days)) {
    const stamp = Date.parse(key)
    if (stamp < start || stamp > end) continue
    words += day.words
    millis += day.millis
    dictations += day.dictations
    const group = bucket(stamp, unit)
    amounts.set(group, (amounts.get(group) ?? 0) + day.words)
  }
  const bins: { stamp: number; words: number }[] = []
  if (unit === 'hour') {
    const hours = days[iso(start)]?.hours
    for (let i = 0; i < 24; i++) bins.push({ stamp: start + i * hourMs, words: hours?.[i] ?? 0 })
  } else {
    for (let stamp = bucket(start, unit); stamp <= end; stamp = advance(stamp, unit)) {
      bins.push({ stamp, words: amounts.get(stamp) ?? 0 })
    }
  }
  const speed = millis ? Math.round((words * 60000) / millis) : null
  return { start, end, unit, bins, words, millis, dictations, speed }
}

export function clockTime(millis: number) {
  const seconds = millis ? Math.max(1, Math.round(millis / 1000)) : 0
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60]
  if (seconds >= 3600) parts.unshift(Math.floor(seconds / 3600))
  return parts.map((n) => String(n).padStart(2, '0')).join(':')
}

export function timeSaved(words: number, millis: number, typingSpeed: number) {
  return Math.max(0, (words * 60_000) / typingSpeed - millis)
}

export function savedDuration(millis: number, locale: string) {
  const seconds = Math.round(millis / 1000)
  const format = (value: number, unit: string) =>
    new Intl.NumberFormat([locale, 'en'], { style: 'unit', unit, unitDisplay: 'short' }).format(
      value,
    )
  if (seconds < 60) return format(seconds, 'second')
  const minutes = Math.floor(seconds / 60)
  const parts =
    minutes < 60
      ? [format(minutes, 'minute'), seconds % 60 ? format(seconds % 60, 'second') : '']
      : [
          format(Math.floor(minutes / 60), 'hour'),
          minutes % 60 ? format(minutes % 60, 'minute') : '',
        ]
  return parts.join(' ').trim()
}
