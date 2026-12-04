// Builds the single-file `till` binaries with `bun build --compile`, for the users who do not
// have Node. The release workflow attaches them to the GitHub release.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'bin-dist')
const TARGETS = [
  'bun-darwin-arm64',
  'bun-darwin-x64',
  'bun-linux-x64',
  'bun-linux-arm64',
  'bun-windows-x64',
]
const only = process.argv.slice(2)

mkdirSync(out, { recursive: true })
for (const target of TARGETS.filter(t => only.length === 0 || only.some(o => t.includes(o)))) {
  const name = `till-${target.replace(/^bun-/, '')}${target.includes('windows') ? '.exe' : ''}`
  console.log(`build ${name}`)
  execFileSync(
    'bun',
    [
      'build',
      join(root, 'src/bin.ts'),
      '--compile',
      `--target=${target}`,
      '--outfile',
      join(out, name),
    ],
    {
      stdio: 'inherit',
      cwd: root,
    },
  )
}
