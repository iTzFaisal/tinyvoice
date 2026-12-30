import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  summarize,
  localDay,
  clockTime,
  periods,
  timeSaved,
  savedDuration,
} from '../src/statistics.ts'

const day = (words, millis = 60000, hour = 13) => ({
  words,
  millis,
  dictations: 1,
  hours: { [hour]: words },
})

test('Calendar ranges include today, fill silent days and respect leap years', () => {
  const today = localDay(new Date(2024, 2, 1, 0, 1))
  const days = {
    '2024-03-01': day(150, 60000, 0),
    '2024-02-29': day(80, 30000, 23),
    '2024-02-24': day(40),
    '2024-02-23': day(100),
    '2024-02-01': day(20),
    '2024-01-31': day(10),
  }
  const ranges = periods.map((p) => summarize(days, p, today))
  assert.deepEqual(
    ranges.map((r) => r.words),
    [150, 80, 270, 390, 400],
  )
  assert.equal(ranges[0].bins[0].words, 150)
  assert.equal(ranges[1].bins[23].words, 80)
  assert.deepEqual(
    ranges[2].bins.map((b) => b.words),
    [40, 0, 0, 0, 0, 80, 150],
  )
  assert.equal(ranges[3].bins.length, 30)
  for (const range of ranges)
    assert.equal(
      range.bins.reduce((n, b) => n + b.words, 0),
      range.words,
    )
})

test('Speech rate uses total time and precise milliseconds, including short dictations', () => {
  const today = Date.UTC(2026, 11, 30)
  const days = { '2026-12-30': day(3, 1500), '2026-12-29': day(300, 90000) }
  const week = summarize(days, 'week', today)
  assert.equal(week.speed, 199)
  assert.equal(week.dictations, 2)
  assert.equal(summarize(days, 'today', today).speed, 120)
  assert.equal(summarize({}, 'allTime', today).speed, null)
  assert.equal(clockTime(0), '00:00')
  assert.equal(clockTime(150), '00:01')
  assert.equal(clockTime(59999), '01:00')
  assert.equal(clockTime(90061000), '25:01:01')
})

test('Lifetime charts group long spans into calendar months and years', () => {
  const today = Date.UTC(2026, 0, 1)
  const days = { '2025-11-20': day(300), '2025-11-30': day(45), '2026-01-01': day(100) }
  const months = summarize(days, 'allTime', today)
  assert.equal(months.unit, 'month')
  assert.deepEqual(
    months.bins.map((b) => b.words),
    [345, 0, 100],
  )
  const years = summarize({ ...days, '2023-12-31': day(80) }, 'allTime', today)
  assert.equal(years.unit, 'year')
  assert.deepEqual(
    years.bins.map((b) => b.words),
    [80, 0, 345, 100],
  )
})

test('Saved time compares the selected typing speed with the entire recording time', () => {
  assert.equal(timeSaved(120, 60000, 40), 120000)
  assert.equal(timeSaved(120, 60000, 80), 30000)
  assert.equal(timeSaved(120, 60000, 150), 0)
  assert.equal(timeSaved(0, 0, 40), 0)
  assert.equal(savedDuration(2241000, 'ru'), '37 мин 21 с')
  assert.equal(savedDuration(5400000, 'en'), '1 hr 30 min')
})
