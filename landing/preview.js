const week = [
  { words: 184, seconds: 92, dictations: 5 },
  { words: 326, seconds: 154, dictations: 8 },
  { words: 92, seconds: 48, dictations: 3 },
  { words: 410, seconds: 190, dictations: 10 },
  { words: 265, seconds: 137, dictations: 7 },
  { words: 548, seconds: 255, dictations: 14 },
  { words: 372, seconds: 179, dictations: 9 },
]

function showWeek(card, t) {
  const lang = document.documentElement.lang
  const number = new Intl.NumberFormat(lang)
  const minutes = new Intl.NumberFormat(lang, {
    style: 'unit',
    unit: 'minute',
    unitDisplay: 'short',
  })
  const short = new Intl.DateTimeFormat(lang, { weekday: 'short' })
  const long = new Intl.DateTimeFormat(lang, { weekday: 'long' })
  const chart = card.querySelector('.week-chart')
  const metrics = card.querySelectorAll('dd')
  const total = (field) => week.reduce((sum, day) => sum + day[field], 0)
  const peak = Math.max(...week.map((day) => day.words))
  function display(title, words, seconds, dictations) {
    card.querySelector('strong').textContent = title
    const typingSeconds = (words * 60) / 40
    const saved = Math.max(0, Math.round((typingSeconds - seconds) / 60))
    card.querySelector('bdi').textContent = '≈ ' + minutes.format(saved)
    metrics[0].textContent = number.format(words)
    metrics[1].textContent = number.format(Math.round((words * 60) / seconds))
    metrics[2].textContent = number.format(dictations)
  }
  function reset() {
    display(t.sampleWeek, total('words'), total('seconds'), total('dictations'))
  }
  chart.replaceChildren()
  week.forEach(({ words, seconds, dictations }, i) => {
    const date = new Date(2024, 0, 1 + i)
    const day = document.createElement('button')
    day.type = 'button'
    day.setAttribute('aria-pressed', 'false')
    day.setAttribute('aria-label', long.format(date) + ' · ' + t.words + ' ' + number.format(words))
    day.classList.toggle('peak', words === peak)
    day.innerHTML = '<span><b></b></span><small></small>'
    day.style.setProperty('--height', (100 * words) / peak + '%')
    day.style.setProperty('--delay', 28 * i + 'ms')
    day.querySelector('b').textContent = number.format(words)
    day.querySelector('small').textContent = short.format(date)
    day.onclick = () => {
      const select = day.getAttribute('aria-pressed') !== 'true'
      for (const item of chart.children)
        item.setAttribute('aria-pressed', String(select && item === day))
      if (select) display(long.format(date), words, seconds, dictations)
      else reset()
    }
    chart.append(day)
  })
  reset()
}

export function preview(t, icon) {
  const app = document.querySelector('#preview')
  const canvas = app.querySelector('canvas')
  const ctx = canvas.getContext('2d')
  const transcript = app.querySelector('#transcript')
  const bubble = app.querySelector('.bubble')
  const timer = app.querySelector('time')
  const state = app.querySelector('#state')
  const panel = app.querySelector('.overlay')
  const sample = document.querySelector('#statistics .week-demo')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let lines
  let segments
  function prepare() {
    showWeek(sample, t)
    lines = [t.line1, t.line2, t.line3]
    segments = lines.map((text) => {
      if (!Intl.Segmenter) return text.split(/(?<=\s)/)
      const parts = new Intl.Segmenter(document.documentElement.lang, {
        granularity: 'word',
      }).segment(text)
      const words = []
      for (const part of parts) {
        if (part.isWordLike || !words.length) words.push(part.segment)
        else words[words.length - 1] += part.segment
      }
      return words
    })
  }
  prepare()
  const bars = Array.from({ length: 17 }, (_, i) => ({
    radius: 15 + i * 1.88,
    power: (1 - i / 18) ** 0.67,
    seed: Math.cos(i * 0.69) ** 2,
  }))
  let playing = !reduced.matches
  let elapsed = playing ? 3370 : 6000
  let previous = 0
  let frame = 0
  let visible = true
  let last = ''
  let current = ''
  let completed = false

  function paint(t, volume) {
    const { width: w, height: h } = canvas
    if (!w || !h) return
    const u = w / 100
    ctx.clearRect(0, 0, w, h)
    ctx.lineWidth = 0.84 * u
    ctx.lineCap = 'round'
    for (let i = 0; i < bars.length; i++) {
      const bar = bars[i]
      const motion =
        0.5 +
        0.22 * Math.sin(t * 6 - i * 1.46) +
        0.18 * Math.sin(t * 8.3 + i * 0.71) +
        0.1 * Math.cos(11.2 * t - i * 0.8)
      const dy = u * (0.13 + bar.power * (0.48 + volume * (2.6 + 6 * bar.seed) * (0.13 + motion)))
      ctx.strokeStyle = 'rgba(48,171,255,' + (0.14 + 0.86 * bar.power) + ')'
      ctx.beginPath()
      for (const side of [-1, 1]) {
        const x = w / 2 + side * bar.radius * u
        ctx.moveTo(x, h / 2 - dy)
        ctx.lineTo(x, h / 2 + dy)
      }
      ctx.stroke()
    }
  }
  function show() {
    const pos = elapsed % 8200
    const i = Math.floor(elapsed / 8200) % lines.length
    const phase = pos < 4900 ? 'listening' : pos < 5650 ? 'thinking' : 'ready'
    const level =
      0.55 + 0.45 * Math.min(1, Math.max(0, (6150 - pos) / 1300) + Math.max(0, (pos - 7350) / 850))
    paint(elapsed / 1000, level)
    const words = segments[i]
    const count = Math.min(words.length, 1 + Math.floor((pos * words.length) / 4450))
    const second = Math.min(5, Math.floor(pos / 1000))
    const key = [i, count, second, phase, pos > 7800].join('-')
    if (key === last) return
    last = key
    state.textContent = t[phase]
    timer.textContent = '00:0' + second
    bubble.style.opacity = pos > 7800 && !reduced.matches ? '0' : '1'
    if (!current || !lines[i].startsWith(current)) {
      transcript.replaceChildren()
      current = ''
    }
    const next = words.slice(0, count).join('')
    if (next !== current) {
      const span = document.createElement('span')
      span.textContent = next.slice(current.length).trimEnd()
      transcript.append(span)
      if (next.endsWith(' ')) transcript.append(' ')
      current = next
    }
  }
  function tick(now) {
    if (!previous || now - previous >= 1000 / 60 - 1) {
      elapsed += previous ? Math.min(now - previous, 60) : 0
      previous = now
      show()
    }
    frame = requestAnimationFrame(tick)
  }
  function schedule() {
    cancelAnimationFrame(frame)
    previous = 0
    if (visible && playing && !document.hidden && panel.hidden) frame = requestAnimationFrame(tick)
  }
  function toggle(value) {
    playing = value
    app.classList.toggle('paused', !playing)
    for (const button of app.querySelectorAll('[data-play]')) {
      button.title = playing ? t.pause : t.play
      button.setAttribute('aria-label', button.title)
      if (button.classList.contains('pause')) button.innerHTML = icon(playing ? 'Pause' : 'Play')
    }
    bubble.style.opacity = '1'
    schedule()
  }
  new ResizeObserver(() => {
    const ratio = Math.min(2, devicePixelRatio)
    canvas.width = Math.round(canvas.clientWidth * ratio)
    canvas.height = Math.round(canvas.clientHeight * ratio)
    show()
  }).observe(canvas)
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    schedule()
  }).observe(app)
  document.addEventListener('visibilitychange', schedule)
  reduced.addEventListener('change', () => toggle(!reduced.matches))
  for (const button of app.querySelectorAll('[data-play]')) button.onclick = () => toggle(!playing)
  const copy = app.querySelector('#copy')
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(current.trim())
      copy.innerHTML = icon('Check')
      copy.setAttribute('aria-label', t.copied)
      if (completed) clearTimeout(completed)
      completed = setTimeout(() => {
        copy.innerHTML = icon('Copy')
        copy.setAttribute('aria-label', t.copy)
      }, 1350)
    } catch {
      const range = document.createRange()
      range.selectNodeContents(transcript)
      getSelection().removeAllRanges()
      getSelection().addRange(range)
    }
  }
  let opener
  function close() {
    panel.hidden = true
    opener?.focus({ preventScroll: true })
    schedule()
  }
  panel.querySelector('button').onclick = close
  panel.addEventListener('click', (event) => {
    if (event.target.closest('a')) close()
  })
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) close()
  })
  for (const button of app.querySelectorAll('[data-panel]'))
    button.onclick = () => {
      if (!panel.hidden && opener === button) return close()
      opener = button
      const view = button.dataset.panel
      panel.querySelector('strong').textContent = t[view]
      const content = panel.querySelector('#panel')
      if (view === 'statsTitle') {
        const card = sample.cloneNode(true)
        content.replaceChildren(card)
        showWeek(card, t)
      } else if (view === 'history') {
        content.innerHTML = lines.map((line) => '<p>' + line + '</p>').join('')
      } else {
        content.innerHTML = [
          ['features', t.keyTitle],
          ['languages', t.languages],
          ['faq', t.faq],
        ]
          .map(([hash, title]) => '<a href="#' + hash + '">' + title + icon('CaretRight') + '</a>')
          .join('')
      }
      panel.hidden = false
      panel.querySelector('button').focus({ preventScroll: true })
      schedule()
    }
  show()
  toggle(playing)
  return () => {
    panel.hidden = true
    prepare()
    current = ''
    last = ''
    show()
    toggle(playing)
  }
}
