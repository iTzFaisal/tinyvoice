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

const countFormat = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
})
export function formatCount(count) {
  return countFormat.format(count)
}

export function parseStars(data) {
  const stars = data?.stargazers_count
  return Number.isSafeInteger(stars) && stars >= 0 ? stars : null
}

async function request(path, signal) {
  const response = await fetch(endpoint + path, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal,
  })
  if (!response.ok) throw new Error('GitHub ' + response.status)
  return response.json()
}

export async function totalDownloads(signal, read = request) {
  let total = 0
  for (let page = 1; ; page++) {
    const releases = await read('/releases?per_page=100&page=' + page, signal)
    if (!Array.isArray(releases)) return null
    for (const release of releases) {
      if (release?.draft) continue
      if (!Array.isArray(release?.assets)) return null
      for (const asset of release.assets) {
        if (!Number.isSafeInteger(asset?.download_count) || asset.download_count < 0) return null
        total += asset.download_count
      }
    }
    if (releases.length < 100) return total
  }
}

function follow(path, parse, render, load) {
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
      const data = await load(controller.signal)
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

export function watchGitHub(onStars, onRelease, onDownloads) {
  follow('', parseStars, onStars, async (signal) => {
    const { stargazers_count } = await request('', signal)
    return { stargazers_count }
  })
  follow('/releases/latest', parseRelease, onRelease, async (signal) => {
    const payload = await request('/releases/latest', signal)
    return {
      tag_name: payload.tag_name,
      draft: payload.draft,
      prerelease: payload.prerelease,
      assets: payload.assets?.map(({ state, browser_download_url }) => ({
        state,
        browser_download_url,
      })),
    }
  })
  follow(
    'downloads',
    (count) => (Number.isSafeInteger(count) && count >= 0 ? count : null),
    onDownloads,
    totalDownloads,
  )
}
