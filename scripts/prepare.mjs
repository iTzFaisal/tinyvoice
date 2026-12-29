import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import manifest from '../engine.json' with { type: 'json' }

const resources = 'src-tauri/resources'
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')

async function install(path, hash, output) {
  const current = await readFile(output).catch(() => null)
  if (current && sha(current) === hash) return
  const url = 'https://raw.githubusercontent.com/dkaraush/tinyasr/' + manifest.revision + '/' + path
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(180000) })
      if (!response.ok) throw new Error(path + ' returned ' + response.status)
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (sha(bytes) !== hash) throw new Error('Checksum mismatch for ' + path)
      await mkdir(dirname(output), { recursive: true })
      await writeFile(output, bytes)
      return
    } catch (error) {
      if (attempt === 3) throw error
      await pause(1000 * 2 ** attempt)
    }
  }
}

await mkdir(resources, { recursive: true })
for (const name of ['LICENSE', 'NOTICE']) await copyFile(name, resources + '/' + name)
const work = Object.entries(manifest.sources).map(([path, hash]) => [
  path,
  hash,
  '.vendor/tinyasr/' + path,
])
for (const { file, hash, bundled } of manifest.packs) {
  if (bundled) work.push(['models/' + file, hash, resources + '/' + file])
}
await Promise.all(
  Array.from({ length: 5 }, async () => {
    while (work.length) await install(...work.shift())
  }),
)
