import { execFileSync, spawnSync } from 'node:child_process'

if (process.platform !== 'darwin') throw Error('Local Apple signing requires macOS')
const identities = execFileSync('security', ['find-identity', '-v', '-p', 'codesigning'], {
  encoding: 'utf8',
})
  .split('\n')
  .map((line) => line.split('"')[1])
  .filter((name) => name?.startsWith('Apple Development: '))
const identity = process.env.APPLE_SIGNING_IDENTITY || identities[0]
if (
  !identities.includes(identity) ||
  (!process.env.APPLE_SIGNING_IDENTITY && identities.length !== 1)
)
  throw Error('Select one installed Apple Development identity with APPLE_SIGNING_IDENTITY.')
const args = process.argv.slice(2)
const command = args[0] === 'bundle' ? args.shift() : 'build'
const config = {
  bundle: {
    macOS: { signingIdentity: identity },
    createUpdaterArtifacts: Boolean(process.env.TAURI_SIGNING_PRIVATE_KEY),
  },
}
const child = spawnSync('tauri', [command, '--config', JSON.stringify(config), ...args], {
  stdio: 'inherit',
  env: { ...process.env, APPLE_SIGNING_IDENTITY: identity },
})
if (child.error) throw child.error
process.exitCode = child.status ?? 1
