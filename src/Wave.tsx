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

export function useWaveMotion(state: Recording, enabled = true) {
  const motion = useMemo(createMotion, [])
  const update = useRef<(next: Recording) => void>(undefined)

  useLayoutEffect(() => {
    if (!enabled) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const from = new Float32Array(26)
    const to = new Float32Array(26)
    const current = new Float32Array(26)
    let frame = 0
    let expiry = 0
    let start = 0
    let idle = false
    let settled = false

    function draw() {
      function side(index: number, node: SVGPathElement | null) {
        if (!node) return
        const series = peaks[index]
        node.setAttribute(
          'd',
          path(series.length, 9, 4, 42, (i) => {
            if (idle) return series[i]
            const strength = current[0] * 0.48 + current[i] * 0.52
            return 4 + strength * (15 + series[i]) * (1 - i * 0.017)
          }),
        )
      }
      side(0, motion.left.current)
      side(1, motion.right.current)
      motion.levels.current?.setAttribute(
        'd',
        path(26, 5.5, 3, 13, (i) => 3 + 21 * current[25 - i]),
      )
      if (motion.halo.current)
        motion.halo.current.style.transform = 'scale(' + (1 + current[0] * 0.12) + ')'
    }

    function paint(now: number, immediate = false) {
      frame = 0
      const duration = to[0] ? 105 : 178
      const progress =
        immediate || reduced.matches || document.hidden
          ? 1
          : Math.min(1, Math.max(0, (now - start) / duration))
      const eased = 1 - (1 - progress) ** 2
      for (let i = 0; i < current.length; i++) current[i] = mix(from[i], to[i], eased)
      draw()
      if (progress < 1) frame = requestAnimationFrame(paint)
      else if (!to[0]) settled = true
    }

    function change(level: number, resting: boolean) {
      if (
        !level &&
        settled &&
        resting === idle &&
        (!motion.levels.current || motion.levels.current.hasAttribute('d'))
      )
        return
      idle = resting
      cancelAnimationFrame(frame)
      settled = false
      from.set(current)
      if (level) {
        to.copyWithin(1, 0, to.length - 1)
        to[0] = level
      } else to.fill(0)
      start = performance.now()
      const immediate = idle || (!level && !current.some(Boolean))
      paint(start, immediate)
    }

    function silence() {
      change(0, false)
    }
    update.current = (next) => {
      window.clearTimeout(expiry)
      const level = next.phase === 'listening' && next.level > 0.04 ? Math.min(1, next.level) : 0
      if (!level && frame && !to[0] && next.phase !== 'idle') return
      change(level, next.phase === 'idle')
      if (level) expiry = window.setTimeout(silence, 220)
    }
    function sync() {
      cancelAnimationFrame(frame)
      paint(start, true)
    }
    reduced.addEventListener('change', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      update.current = undefined
      cancelAnimationFrame(frame)
      window.clearTimeout(expiry)
      reduced.removeEventListener('change', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [enabled, motion])

  useLayoutEffect(() => {
    update.current?.(state)
  }, [state, enabled])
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

export function WaveMark() {
  return (
    <svg className="wave-mark" viewBox="0 0 27.5 28" aria-hidden="true">
      <path d="M1.75 12v4 M7.75 8v12 M13.75 4v20 M19.75 8v12 M25.75 12v4" />
    </svg>
  )
}
