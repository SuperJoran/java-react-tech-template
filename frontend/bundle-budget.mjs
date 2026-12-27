import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const BUDGET_KB = 95

const dist = join(import.meta.dirname, 'dist')
const files = globSync('**/*.js', { cwd: dist })
const sizeInKb = files.reduce((total, file) => total + gzipSync(readFileSync(join(dist, file))).length / 1000, 0)
const summary = `JavaScript in dist/: ${sizeInKb.toFixed(1)} kB gzip, budget ${BUDGET_KB} kB.`

if (files.length === 0) {
  process.stderr.write('No JavaScript in dist/. Run `npm run build` first.\n')
  process.exitCode = 1
} else if (sizeInKb > BUDGET_KB) {
  process.stderr.write(
    `${summary}\nUse a lighter package, or load the page that needs it with React.lazy. Ask the user before you raise the budget.\n`,
  )
  process.exitCode = 1
} else {
  process.stdout.write(`${summary}\n`)
}
