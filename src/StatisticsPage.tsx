import { useEffect, useMemo, useState } from 'react'
import {
  CalendarBlankIcon,
  CheckIcon,
  LightningIcon,
  MicrophoneIcon,
  SpeedometerIcon,
  TimerIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react'
import { native, type Locale, type Strings } from './native'
import { Sticker } from './Sticker'
import { Pick as Selector } from './Pick'
import {
  clockTime,
  localDay,
  periods,
  summarize,
  savedDuration,
  timeSaved,
  type Days,
  type Period,
} from './statistics'
import './statistics.css'

type Props = {
  t: Strings
  locale: Locale
  latest?: number
  issue: (error: unknown) => void
  typingSpeed: number
  setTypingSpeed: (value: number) => void
}

function Activity({
  data,
  locale,
  t,
}: Pick<Props, 'locale' | 't'> & {
  data: ReturnType<typeof summarize>
}) {
  const { bins, start, end, unit, words } = data
  const [point, setPoint] = useState<number>()
  const selected = point === undefined ? undefined : bins[point]
  const languages = [locale, 'en']
  const number = new Intl.NumberFormat(languages)
  const date = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(languages, { timeZone: 'UTC', ...options })
  const range = date({
    day: 'numeric',
    month: 'short',
    year:
      new Date(start).getUTCFullYear() !== new Date(end).getUTCFullYear() ? 'numeric' : undefined,
  })
  const stamp = date(
    unit === 'hour'
      ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
      : unit === 'year'
        ? { year: 'numeric' }
        : unit === 'month'
          ? { month: 'short', year: 'numeric' }
          : { day: 'numeric', month: 'short' },
  )
  const tick = date(
    unit === 'hour'
      ? { hour: '2-digit', hourCycle: 'h23' }
      : unit === 'year'
        ? { year: 'numeric' }
        : unit === 'month'
          ? { month: 'short' }
          : bins.length <= 7
            ? { weekday: 'short' }
            : { day: 'numeric', month: 'numeric' },
  )
  const peak = Math.max(...bins.map((b) => b.words))
  const last = bins.length - 1
  const sparse = bins.length <= 7
  const ticks = new Set(
    unit === 'hour'
      ? [0, 4, 8, 12, 16, 20, 23]
      : Array.from({ length: 6 }, (_, i) => Math.round((last * i) / 5)),
  )
  const active = selected ?? bins[last]
  const selection = stamp.format(active.stamp) + ' · ' + number.format(active.words)
  return (
    <div className="stats-activity">
      <div className="stats-summary">
        <div aria-live="polite" aria-atomic="true">
          <span>{t.words}</span>
          <strong>{number.format(words)}</strong>
        </div>
        <div className="stats-range" data-active={!!selected}>
          <CalendarBlankIcon weight="bold" />
          {selected ? selection : range.formatRange(start, end)}
        </div>
      </div>
      {!words ? (
        <div className="stats-empty">
          <Sticker name="duck" />
          <span>{t.noStats}</span>
        </div>
      ) : (
        <div
          className="stats-plot"
          dir="ltr"
          role="slider"
          aria-label={t.words}
          aria-valuetext={selection}
          aria-valuemin={0}
          aria-valuemax={last}
          aria-valuenow={selected ? point : last}
          tabIndex={0}
          onFocus={() => setPoint((p) => p ?? last)}
          onBlur={() => setPoint(undefined)}
          onPointerLeave={() => setPoint(undefined)}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect()
            setPoint(
              Math.max(
                0,
                Math.min(last, Math.floor(((e.clientX - box.left) * bins.length) / box.width)),
              ),
            )
          }}
          onKeyDown={(e) => {
            const current = point ?? last
            if (e.key === 'Home') setPoint(0)
            else if (e.key === 'End') setPoint(last)
            else if (['ArrowRight', 'ArrowUp'].includes(e.key))
              setPoint(Math.min(last, current + 1))
            else if (['ArrowLeft', 'ArrowDown'].includes(e.key)) setPoint(Math.max(0, current - 1))
            else return
            e.preventDefault()
          }}
        >
          <div className="stats-grid" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
          {bins.map((bin, i) => (
            <div
              className="stats-slot"
              key={bin.stamp}
              aria-hidden="true"
              data-highlight={selected ? point === i : bin.words === peak}
              data-zero={!bin.words}
              onPointerDown={() => setPoint(i)}
            >
              <div
                className="stats-column"
                style={{ height: Math.max(2, (bin.words / peak) * 100) + '%' }}
              >
                {sparse && !!bin.words && <b>{number.format(bin.words)}</b>}
                <i style={{ animationDelay: Math.min(130, (i * 150) / bins.length) + 'ms' }} />
              </div>
              {(sparse || ticks.has(i)) && <span>{tick.format(bin.stamp)}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function StatisticsPage({ t, locale, latest, issue, typingSpeed, setTypingSpeed }: Props) {
  const [period, setPeriod] = useState<Period>('week')
  const [days, setDays] = useState<Days>()
  const [today, setToday] = useState(() => localDay(new Date()))
  const [failed, setFailed] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [clearing, setClearing] = useState(false)
  useEffect(() => {
    let timer: number
    function updateDay() {
      const now = new Date()
      setToday(localDay(now))
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      window.clearTimeout(timer)
      timer = window.setTimeout(updateDay, midnight.getTime() - now.getTime() + 50)
    }
    updateDay()
    window.addEventListener('focus', updateDay)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', updateDay)
    }
  }, [])
  useEffect(() => {
    if (clearing) return
    let active = true
    native
      .statistics()
      .then((next) => {
        if (active) {
          setDays(next)
          setFailed(false)
        }
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [latest, clearing])
  const shown = confirm ? 'allTime' : period
  const data = useMemo(() => summarize(days ?? {}, shown, today), [days, shown, today])
  const num = new Intl.NumberFormat([locale, 'en'])
  const saved = timeSaved(data.words, data.millis, typingSpeed)
  const estimate = savedDuration(saved, locale)
  const unit = locale === 'de' ? t.wpm : t.wpm.toLocaleLowerCase(locale)
  const typingTime = (data.words * 60000) / typingSpeed
  const hint =
    t.typingSpeed +
    ' · ' +
    num.format(typingSpeed) +
    ' ' +
    unit +
    '\n' +
    clockTime(typingTime) +
    ' − ' +
    clockTime(data.millis) +
    (saved ? ' ≈ ' + estimate : '')
  async function reset() {
    if (!confirm) {
      setConfirm(true)
      return
    }
    setClearing(true)
    try {
      await native.clearStatistics()
      setDays({})
      setFailed(false)
    } catch (error) {
      issue(error)
    } finally {
      setConfirm(false)
      setClearing(false)
    }
  }
  return (
    <section className="page statistics">
      <div className="heading">
        <h1>{t.statistics}</h1>
        {days && !failed && !confirm && (
          <div className="saved-time">
            <Selector
              value={String(typingSpeed)}
              label={t.timeSaved + ' ' + estimate + ', ' + t.typingSpeed}
              caption={t.typingSpeed}
              hint={hint}
              choose={(s) => setTypingSpeed(Number(s))}
              options={Array.from({ length: 29 }, (_, i) => {
                const speed = 10 + i * 5
                return { id: String(speed), label: num.format(speed) + ' ' + unit }
              })}
            >
              <LightningIcon weight="fill" />
              <span>{t.timeSaved}</span>
              <strong key={estimate}>≈ {estimate}</strong>
            </Selector>
          </div>
        )}
        {(failed || (days && Object.keys(days).length > 0)) && (
          <div className="actions">
            <button
              className={confirm ? 'danger' : ''}
              onClick={reset}
              disabled={clearing}
              aria-label={t.clear}
              title={t.clear}
            >
              {confirm ? <CheckIcon /> : <TrashIcon />}
              {confirm && t.clear}
            </button>
            {confirm && (
              <button
                disabled={clearing}
                onClick={() => setConfirm(false)}
                aria-label={t.cancel}
                title={t.cancel}
              >
                <XIcon />
              </button>
            )}
          </div>
        )}
      </div>
      <div className="stats-periods" role="group" aria-label={t.statistics}>
        <i
          aria-hidden="true"
          style={{
            insetInlineStart: 'calc(3px + (100% - 6px) * ' + periods.indexOf(shown) + ' / 5)',
          }}
        />
        {periods.map((p) => (
          <button
            key={p}
            aria-pressed={shown === p}
            onClick={() => {
              setPeriod(p)
              setConfirm(false)
            }}
          >
            {t[p]}
          </button>
        ))}
      </div>
      {failed ? (
        <p role="alert" className="stats-empty">
          {t.saveError}
        </p>
      ) : (
        days && (
          <div className="stats-panel">
            <Activity data={data} key={shown + today} locale={locale} t={t} />
            <dl className="stats-metrics">
              <div>
                <dt>
                  <SpeedometerIcon weight="fill" />
                  {t.wpm}
                </dt>
                <dd>{data.speed === null ? '—' : num.format(data.speed)}</dd>
              </div>
              <div>
                <dt>
                  <TimerIcon weight="fill" />
                  {t.speakingTime}
                </dt>
                <dd dir="ltr">{clockTime(data.millis)}</dd>
              </div>
              <div>
                <dt>
                  <MicrophoneIcon weight="fill" />
                  {t.dictations}
                </dt>
                <dd>{num.format(data.dictations)}</dd>
              </div>
            </dl>
          </div>
        )
      )}
    </section>
  )
}
