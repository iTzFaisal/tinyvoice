import { test } from 'node:test'
import assert from 'node:assert/strict'
import locales from '../src/locales.json' with { type: 'json' }
import engine from '../engine.json' with { type: 'json' }
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

test('every interface has a complete vocabulary and a matching speech pack', () => {
  const codes = engine.packs.flatMap((p) => p.languages)
  assert.deepEqual(Object.keys(locales).sort(), codes.sort())
  for (const [lang, strings] of Object.entries(locales)) {
    assert.ok(codes.includes(lang), lang)
    assert.deepEqual(Object.keys(strings).sort(), Object.keys(locales.en).sort())
    for (const message of Object.values(strings)) assert.ok(message.trim())
  }
})

test('pinned packs are unambiguous and bundled assets match both checksums', async () => {
  const codes = engine.packs.flatMap((p) => p.languages)
  assert.equal(codes.length, new Set(codes).size)
  for (const pack of engine.packs) {
    assert.match(pack.oid, /^[0-9a-f]{40}$/)
    assert.match(pack.hash, /^[0-9a-f]{64}$/)
    if (!pack.bundled) continue
    const data = await readFile('src-tauri/resources/' + pack.file)
    assert.equal(pack.bytes, data.length)
    assert.equal(createHash('sha256').update(data).digest('hex'), pack.hash)
    assert.equal(
      createHash('sha1')
        .update('blob ' + data.length + '\0')
        .update(data)
        .digest('hex'),
      pack.oid,
    )
  }
})
