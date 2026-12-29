import { createRef, useId, useLayoutEffect, useMemo, useRef } from 'react'
import type { Recording } from './native'

const peaks = [
  [14, 24, 37, 23, 44, 63, 36, 14, 22, 39, 29, 18, 10, 16, 9, 5, 4],
  [12, 28, 49, 32, 21, 36, 58, 43, 22, 12, 26, 32, 16, 8, 13, 6, 4],
]

export function Halo({ motion }: { motion: Motion }) {
  return (
    <svg viewBox="0 0 144 144" className="halo" aria-hidden="true" ref={motion.halo}>
      <path
        opacity=".10"
        d="M73 4C94 3 108 15 122 31S145 67 138 91 116 128 93 137 47 140 29 124 0 89 5 64 16 34 30 20 53 5 73 4Z"
      />
      <path
        opacity=".14"
        d="M60 10C82 6 111 15 123 35S137 76 129 96 98 132 78 134 34 128 21 110 6 69 14 48 37 14 60 10Z"
      />
      <circle cx="72" cy="72" r="54" fillOpacity=".17" />
    </svg>
  )
}

function createMotion() {
  return {
    left: createRef<SVGPathElement>(),
    right: createRef<SVGPathElement>(),
    levels: createRef<SVGPathElement>(),
    mark: createRef<SVGPathElement>(),
    halo: createRef<SVGSVGElement>(),
  }
}
type Motion = ReturnType<typeof createMotion>

function path(
  count: number,
  step: number,
  width: number,
  center: number,
  height: (i: number) => number,
) {
  let d = ''
  for (let i = 0; i < count; i++) {
    const r = Math.max(0.01, (height(i) - width) / 2)
    d +=
      'M' + (width / 2 + i * step) + ' ' + (center - r).toFixed(2) + 'V' + (center + r).toFixed(2)
  }
  return d
}

function mix(a: number, b: number, fraction: number) {
  return a + (b - a) * fraction
}

function pulse(position: number, time: number) {
  const crest = 0.5 + 0.5 * Math.cos(position * 0.72 - time * 0.005)
  return 0.12 + 0.88 * crest * crest * (0.78 + 0.22 * Math.cos(position * 0.32 + time * 0.0027))
}

const interval = 44

export function useWaveMotion(state: Recording, enabled = true) {
  const motion = useMemo(createMotion, [])
  const input = useRef(state)
  const wake = useRef<() => void>(undefined)
  useLayoutEffect(() => {
    input.current = state
    wake.current?.()
  }, [state])

  useLayoutEffect(() => {
    if (!enabled) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const trail = new Float32Array(26)
    let elapsed = 0
    let previous = 0
    let frame = 0
    let envelope = 0
    let processing = 0
    let active = 0
    let offset = 0

    function paint(now: number) {
      frame = 0
      const { phase, level } = input.current
      const live = phase !== 'idle'
      const still = reduced.matches
      const listening = phase === 'listening'
      const dt = previous ? Math.min(64, Math.max(0, now - previous)) : 0
      previous = now
      elapsed += dt
      const target = listening ? level : 0
      const tau = target > envelope ? 55 : 155
      const before = envelope
      envelope = still ? target : mix(envelope, target, 1 - Math.exp(-dt / tau))
      active = still ? Number(live) : mix(active, Number(live), 1 - Math.exp(-dt / 72))
      if (!live && active < 0.004) active = 0
      const busy = Number(live && !listening)
      processing = still ? busy : mix(processing, busy, 1 - Math.exp(-dt / 95))
      offset += dt
      while (offset >= interval) {
        trail.copyWithin(1, 0, trail.length - 1)
        offset -= interval
        trail[0] = mix(before, envelope, 1 - offset / dt)
      }
      const time = still ? 0 : elapsed
      if (still) trail.fill(envelope)
      function amplitude(i: number) {
        const voice = i ? mix(trail[i], trail[i - 1], offset / interval) : envelope
        return mix(voice, pulse(i, time) * 0.88, processing)
      }
      function side(index: number, node: SVGPathElement | null) {
        if (!node) return
        const series = peaks[index]
        node.setAttribute(
          'd',
          path(series.length, 9, 4, 42, (i) =>
            mix(series[i], 4 + amplitude(i) * (28 + series[i] * 0.8), active),
          ),
        )
      }
      side(0, motion.left.current)
      side(1, motion.right.current)
      motion.levels.current?.setAttribute(
        'd',
        path(26, 5.5, 3, 13, (i) => 3 + 21 * amplitude(25 - i)),
      )
      motion.mark.current?.setAttribute(
        'd',
        path(5, 6, 3.5, 14, (i) => 6 + 17 * pulse(i * 1.45, time)),
      )
      if (motion.halo.current) {
        const scale =
          1 + active * mix(envelope, 0.35 + 0.18 * Math.sin(time * 0.004), processing) * 0.12
        motion.halo.current.style.transform = 'scale(' + scale + ')'
      }
      if ((live || active > 0) && !still && !document.hidden) frame = requestAnimationFrame(paint)
      else previous = 0
    }

    function restart() {
      cancelAnimationFrame(frame)
      previous = 0
      paint(performance.now())
    }
    wake.current = () => {
      if (!frame && !document.hidden) paint(performance.now())
    }
    restart()
    document.addEventListener('visibilitychange', restart)
    reduced.addEventListener('change', restart)
    return () => {
      cancelAnimationFrame(frame)
      wake.current = undefined
      document.removeEventListener('visibilitychange', restart)
      reduced.removeEventListener('change', restart)
    }
  }, [enabled, motion])

  return motion
}

export function Wave({ motion, reverse = false }: { motion: Motion; reverse?: boolean }) {
  const id = useId()
  return (
    <svg className="wave" viewBox="0 0 148 84" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor="#38bdff" />
          <stop offset="1" stopColor="#1879fc" />
        </linearGradient>
      </defs>
      <path ref={reverse ? motion.right : motion.left} stroke={'url(#' + id + ')'} />
    </svg>
  )
}

export function Levels({ motion, compact = false }: { motion: Motion; compact?: boolean }) {
  return (
    <svg
      className="levels"
      viewBox={compact ? '77 0 63.5 26' : '0 0 140.5 26'}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path ref={motion.levels} />
    </svg>
  )
}

export function WaveMark({ motion }: { motion: Motion }) {
  return (
    <svg className="wave-mark" viewBox="0 0 27.5 28" aria-hidden="true">
      <path ref={motion.mark} />
    </svg>
  )
}
