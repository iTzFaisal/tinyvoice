import { platform, installers } from './platform.mjs'
import { languages, translations, seo, featureList, downloadLabel } from './locales.mjs'
import { catalog } from './catalog.js'
import { preview } from './preview.js'
import { watchGitHub, formatCount } from './github.mjs'
import { support } from './support.js'

const $ = (query) => document.querySelector(query)
const $$ = (query) => [...document.querySelectorAll(query)]
const icon = (id) =>
  '<svg class="ic" aria-hidden="true"><use href="/assets/icons/ui.svg#' + id + '"></use></svg>'
const flag = (region) => String.fromCodePoint(...[...region].map((c) => c.charCodeAt(0) + 127397))
let lang
const t = {}
const metadata = $('script[type="application/ld+json"]')
const intro = ['top', 'features', 'languages', 'faq', 'download', 'support']
const features = $$('[data-feature]')
const anchor = location.hash.slice(1)
const initialFeature = features.find((button) => button.dataset.feature === anchor)
const originalSection = initialFeature ? 'features' : anchor
const route = location.pathname.split('/')[1]
const explicit = Object.hasOwn(languages, route)
if (explicit || location.hash || location.pathname === '/index.html') {
  history.replaceState(null, '', '/' + location.search)
  if (intro.includes(originalSection)) {
    window.addEventListener(
      'load',
      () => document.getElementById(originalSection).scrollIntoView({ behavior: 'instant' }),
      { once: true },
    )
  }
}
function localize(code) {
  lang = code
  Object.assign(t, translations[lang])
  const root = document.documentElement
  root.lang = lang
  root.dir = ['ar', 'ur'].includes(lang) ? 'rtl' : 'ltr'
  const [locale, topic, description] = seo[lang]
  document.title = 'TinyVoice — ' + topic
  const image = 'https://tinyvoice.org/share/' + lang + '.jpg'
  const alt = 'TinyVoice — ' + t.title + (lang === 'zh' ? '' : ' ') + t.accent
  $('meta[name="description"]').content = description
  $('meta[property="og:locale"]').content = locale
  for (const [key, value] of Object.entries({
    title: document.title,
    description,
    image,
    'image:alt': alt,
  })) {
    $('meta[property="og:' + key + '"]').content = value
    $('meta[name="twitter:' + key + '"]').content = value
  }
  metadata.textContent = JSON.stringify({
    ...JSON.parse(metadata.textContent),
    description,
    image,
    featureList: featureList(t),
  })
  for (const el of $$('[data-t]')) el.textContent = t[el.dataset.t]
  for (const el of $$('[data-label]')) {
    el.setAttribute('aria-label', t[el.dataset.label])
    el.title = t[el.dataset.label]
  }
  for (const option of $$('.locale'))
    option.setAttribute('aria-pressed', String(option.lang === lang))
  $('#active-language').textContent = lang.toUpperCase()
  $('.app-dock .flag').textContent = flag(languages[lang][1])
  $('#speech-language').textContent = languages[lang][0]
}
let preferred
try {
  preferred = localStorage.getItem('tinyvoice.language')
} catch {}
const automatic = (navigator.languages || [navigator.language])
  .map((tag) => tag.toLowerCase().split('-')[0])
  .find((code) => Object.hasOwn(translations, code))
if (explicit) {
  preferred = route
  try {
    localStorage.setItem('tinyvoice.language', route)
  } catch {}
}
localize(Object.hasOwn(translations, preferred) ? preferred : automatic || 'en')

document.addEventListener('click', (event) => {
  const link = event.target.closest('a[href^="#"]')
  if (
    !link ||
    event.defaultPrevented ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return
  const target = document.getElementById(link.hash.slice(1))
  if (!target) return
  event.preventDefault()
  target.tabIndex = -1
  target.focus({ preventScroll: true })
  target.scrollIntoView({
    block: 'start',
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  })
})

const header = $('.nav')
function updateHeader() {
  header.classList.toggle('scrolled', window.scrollY > 8)
}
updateHeader()
window.addEventListener('scroll', updateHeader, { passive: true })

const menuButtons = $$('button[aria-controls]')
function setOpen(button, open) {
  button.setAttribute('aria-expanded', String(open))
  const menu = document.getElementById(button.getAttribute('aria-controls'))
  if (menu.id === 'pages') {
    menu.classList.toggle('expanded', open)
    return
  }
  menu.hidden = !open
  if (open && menu.id === 'packages') {
    const rect = button.getBoundingClientRect()
    menu.classList.toggle(
      'above',
      rect.bottom + menu.offsetHeight + 16 > innerHeight && rect.top > menu.offsetHeight + 16,
    )
  }
}
document.addEventListener('click', (event) => {
  for (const button of menuButtons) {
    const match = button.contains(event.target)
    setOpen(button, match && button.getAttribute('aria-expanded') !== 'true')
  }
})
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return
  for (const button of menuButtons)
    if (button.getAttribute('aria-expanded') === 'true') {
      setOpen(button, false)
      button.focus()
    }
})
document.addEventListener('focusin', (event) => {
  for (const button of menuButtons) {
    const menu = document.getElementById(button.getAttribute('aria-controls'))
    if (!button.contains(event.target) && !menu.contains(event.target)) setOpen(button, false)
  }
})
let available = installers
let detected = platform(navigator)
function select() {
  const pkg = available.find((item) => item.type === detected?.type)
  const primary = $('.primary')
  primary.href = pkg?.href || '#download'
  const os = '<bdi>' + (pkg?.system || '') + '</bdi>'
  const labels = {
    zh: '下载 ' + os + ' 版',
    hi: os + ' के लिए डाउनलोड करें',
    bn: os + ' এর জন্য ডাউনলোড',
    ur: os + ' کے لیے ڈاؤن لوڈ',
  }
  primary.innerHTML = pkg
    ? icon(pkg.icon) + '<span>' + (labels[lang] || t.downloadFor + ' ' + os) + '</span>'
    : icon('DownloadSimple') + t.choose
  $('.platform-note').textContent = pkg ? pkg.cpu + ' · ' + pkg.type : 'macOS · Windows · Linux'
  const keys = pkg?.system === 'macOS' ? ['⌥', 'Space'] : ['Ctrl', 'Shift', 'Space']
  $('#key').innerHTML = keys.map((key) => '<kbd>' + key + '</kbd>').join('')
  for (const link of $$('#all-downloads a'))
    link.classList.toggle('recommended', link.href === pkg?.href)
}
select()
navigator.userAgentData
  ?.getHighEntropyValues?.(['architecture', 'bitness'])
  .then((data) => {
    detected = platform(navigator, data)
    select()
  })
  .catch(() => {})

let downloads
function renderDownloads(count) {
  if (count === undefined) return
  downloads = count
  const link = $('.download-count')
  link.querySelector('bdi').textContent = formatCount(count)
  link.querySelector('span').textContent = downloadLabel(lang, count)
  link.title = t.downloads + ' · ' + count.toLocaleString(lang)
  link.setAttribute('aria-label', link.title)
  link.hidden = false
}

let stars = Number($('#stars').textContent)
function renderStars(count) {
  stars = count
  const label = t.stars + ' · ' + count.toLocaleString(lang)
  $('#stars').textContent = formatCount(count)
  $('.github').setAttribute('aria-label', label)
  $('.github').title = label
}
renderStars(stars)
watchGitHub(
  renderStars,
  (release) => {
    $('#version').textContent = release.version
    $('#release').href = release.href
    available = release.packages
    for (const link of $$('#packages a, #all-downloads a')) {
      const pkg = available.find((item) => item.type === link.querySelector('em').textContent)
      link.hidden = !pkg
      if (pkg) link.href = pkg.href
    }
    const schema = $('script[type="application/ld+json"]')
    schema.textContent = JSON.stringify({
      ...JSON.parse(schema.textContent),
      softwareVersion: release.version,
    })
    select()
  },
  renderDownloads,
)
support(t)
function renderCatalog() {
  const display = (locale) => new Intl.DisplayNames(locale, { type: 'language' })
  const local = display(lang)
  const en = display('en')
  const clean = (s) =>
    s
      .toLocaleLowerCase(lang)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
  const regions = {
    en: 'GB',
    pt: 'PT',
    ar: 'SA',
    'ku-Kurmanji': 'TR',
    'ku-Sorani': 'IQ',
    yue: 'HK',
    'zh-Hans': 'CN',
    'zh-Hant': 'TW',
    uz: 'UZ',
  }
  const entries = catalog
    .map(([code, size, bundled]) => {
      const name = code.startsWith('ku-') ? 'ku' : code
      const region = regions[code] || new Intl.Locale(name).maximize().region
      const native = code.startsWith('ku-') ? code.slice(3) : display(name).of(name)
      const title = local.of(name) + (code.startsWith('ku-') ? ' · ' + native : '')
      const row = document.createElement('li')
      row.innerHTML =
        '<span class="flag">' +
        flag(region) +
        '</span><span>' +
        title +
        '</span><small class="' +
        (bundled ? 'included' : '') +
        '">' +
        (bundled ? t.bundled : new Intl.NumberFormat(lang).format(size) + ' MB') +
        '</small>'
      return {
        code,
        title,
        bundled,
        row,
        index: clean([code, title, native, en.of(name)].join(' ')),
      }
    })
    .sort((a, b) => b.bundled - a.bundled || a.title.localeCompare(b.title, lang))
  const search = $('#search')
  search.placeholder = t.search
  function filter() {
    const matches = entries.filter((entry) => entry.index.includes(clean(search.value.trim())))
    $('#catalog').replaceChildren(...matches.map((entry) => entry.row))
    if (!matches.length) $('#catalog').textContent = t.noResult
    $('#catalog').scrollTop = 0
  }
  filter()
  search.oninput = filter
}
renderCatalog()
function showFeature(selected) {
  for (const button of features) {
    button.setAttribute('aria-pressed', String(button === selected))
    document.getElementById(button.dataset.feature).hidden = button !== selected
  }
}
for (const button of features) button.onclick = () => showFeature(button)
if (initialFeature) showFeature(initialFeature)
$('.mini-wave').innerHTML = Array.from(
  { length: 32 },
  (_, i) => '<i style="height:' + (20 + 65 * Math.sin(i * 12) ** 2) + '%"></i>',
).join('')
const resetPreview = preview(t, icon)
for (const option of $$('.locale'))
  option.onclick = () => {
    try {
      localStorage.setItem('tinyvoice.language', option.lang)
    } catch {}
    localize(option.lang)
    renderCatalog()
    select()
    resetPreview()
    renderStars(stars)
    renderDownloads(downloads)
    $('.switcher button').focus({ preventScroll: true })
  }
