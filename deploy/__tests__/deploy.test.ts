import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'miner-scripts-'))
  mkdirSync(join(dir, 'deploy'))
  // Run the dispatcher locally with no network, deployment credentials or containers.
  for (const file of ['activate.sh', 'remote-deploy.sh']) {
    const script = readFileSync('deploy/' + file, 'utf8')
      .replaceAll('/root/gold-miner', dir)
      .replace('SSH=(ssh ', 'SSH=(false ')
      .replace('"${SSH[@]}" "${REMOTE_PREFIX}$1"', 'bash -c "$1"')
    writeFileSync(join(dir, 'deploy', file), script)
  }
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

function run(file: string, action: string, extra = {}) {
  return spawnSync('bash', ['deploy/' + file, action], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, DEPLOY_PUBLIC_URL: 'https://test.invalid/game/', ...extra },
  })
}

it.each(['status', 'logs', 'rollback'])('handles %s before the first deployment', (action) => {
  for (const file of ['remote-deploy.sh', 'activate.sh']) {
    const result = run(file, action)
    expect(result.status).toBe(action === 'rollback' ? 1 : 0)
    expect(result.stderr).toContain('尚未部署')
    expect(result.stderr).not.toContain('No such file')
  }
})

it('checks public homepage and API status codes and requires a boolean ok', () => {
  mkdirSync(join(dir, 'current/deploy'), { recursive: true })
  writeFileSync(join(dir, 'current/deploy/activate.sh'), 'exit 0')
  writeFileSync(
    join(dir, 'curl'),
    `#!/bin/bash
for url in "$@"; do :; done
case "$url" in
  https://test.invalid/game/) printf '<title>黄金矿工</title>\\n%s' "$HOME_STATUS";;
  https://test.invalid/game/api/health) printf '%s\\n%s' "$BODY" "$API_STATUS";;
  *) exit 2;;
esac`,
    { mode: 0o755 },
  )
  const check = (home = 200, api = 200, body = '{"ok":true}') =>
    run('remote-deploy.sh', 'rollback', {
      PATH: dir + ':' + process.env.PATH,
      HOME_STATUS: String(home),
      API_STATUS: String(api),
      BODY: body,
    }).status
  expect(check()).toBe(0)
  expect(check(302)).not.toBe(0)
  expect(check(200, 201)).not.toBe(0)
  expect(check(200, 200, '{"ok":false}')).not.toBe(0)
  expect(check(200, 200, '{"ok":"true"}')).not.toBe(0)
})

it.each(['.gitignore', '.dockerignore'])(
  'excludes secrets and scratch files in %s but keeps examples',
  (file) => {
    const rules = readFileSync(file, 'utf8').split('\n')
    expect(rules).toEqual(expect.arrayContaining(['.env', '.env.*', '*.tmp', '*.log']))
    expect(rules.indexOf('!.env.example')).toBeGreaterThan(rules.indexOf('.env.*'))
    if (file === '.dockerignore') {
      expect(rules).toContain('**/.env.*')
      expect(rules.indexOf('!**/.env.example')).toBeGreaterThan(rules.indexOf('**/.env.*'))
    }
  },
)

it('defaults to the standalone game site and preserves local and environment overrides', () => {
  const file = join(dir, 'deploy/remote-deploy.sh')
  const setup = readFileSync(file, 'utf8').split('if [[ "$SERVER_USER"')[0]
  writeFileSync(file, setup + 'printf "%s" "$PUBLIC_URL"')
  const noOverrides = { PUBLIC_URL: '', DEPLOY_PUBLIC_URL: '' }
  expect(run('remote-deploy.sh', 'status', noOverrides).stdout).toBe('https://gold-miner.opentunnel.asia/')
  writeFileSync(join(dir, 'deploy/.env.local'), 'PUBLIC_URL=https://local.invalid/')
  expect(run('remote-deploy.sh', 'status', noOverrides).stdout).toBe('https://local.invalid/')
  expect(run('remote-deploy.sh', 'status').stdout).toBe('https://test.invalid/game/')
})
