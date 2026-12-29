import { repository, version, packagesFor } from './platform.mjs'

const endpoint = 'https://api.github.com/repos/itskabanov/tinyvoice'
const interval = 10 * 60 * 1000

export function parseRelease(data) {
  if (data?.draft || data?.prerelease || !Array.isArray(data?.assets)) return null
  const match = /^v(\d+\.\d+\.\d+)$/.exec(data.tag_name)
  if (!match || match[1].localeCompare(version, 'en', { numeric: true }) < 0) return null
  const packages = packagesFor(match[1]).filter((pkg) =>
    data.assets.some(
      (asset) => asset.state === 'uploaded' && asset.browser_download_url === pkg.href,
    ),
  )
  if (!packages.length) return null
  return { version: match[1], href: repository + '/releases/tag/' + data.tag_name, packages }
}

const starFormat = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
export function formatStars(count) {
  return starFormat.format(count)
}

export function parseStars(data) {
  const stars = data?.stargazers_count
  return Number.isSafeInteger(stars) && stars >= 0 ? stars : null
}

function follow(path, parse, render) {
  const cacheKey = 'tinyvoice.github.' + (path || 'stars')
  let last = 0
  let running = false
  function apply(data) {
    const value = parse(data)
    if (value === null) return false
    render(value)
    return true
  }
  try {
    const cache = JSON.parse(localStorage.getItem(cacheKey))
    if (cache && apply(cache.data) && cache.time <= Date.now()) last = cache.time
  } catch {}
  async function refresh() {
    if (running || document.hidden || Date.now() - last < interval) return
    running = true
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 6500)
    try {
      const response = await fetch(endpoint + path, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      })
      if (!response.ok) return
      const payload = await response.json()
      const data = path
        ? {
            tag_name: payload.tag_name,
            draft: payload.draft,
            prerelease: payload.prerelease,
            assets: payload.assets?.map(({ state, browser_download_url }) => ({
              state,
              browser_download_url,
            })),
          }
        : { stargazers_count: payload.stargazers_count }
      if (!apply(data)) return
      last = Date.now()
      localStorage.setItem(cacheKey, JSON.stringify({ time: last, data }))
    } catch {
    } finally {
      clearTimeout(timeout)
      running = false
    }
  }
  refresh()
  window.setInterval(refresh, interval)
  window.addEventListener('online', refresh)
  document.addEventListener('visibilitychange', refresh)
}

export function watchGitHub(onStars, onRelease) {
  follow('', parseStars, onStars)
  follow('/releases/latest', parseRelease, onRelease)
}
