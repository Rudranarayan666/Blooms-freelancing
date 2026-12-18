import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const distRoot = path.resolve(process.cwd(), 'dist-backend')
fs.rmSync(distRoot, { recursive: true, force: true })

const tscBin = path.resolve(process.cwd(), 'node_modules/typescript/bin/tsc')
if (!fs.existsSync(tscBin)) {
  throw new Error(
    'Local TypeScript compiler not found. On Render, set Build Command to: npm ci --include=dev && npm run backend:build',
  )
}
execFileSync(process.execPath, [tscBin, '-p', 'tsconfig.backend.json'], { stdio: 'inherit' })

function walkJs(dir) {
  const results = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) results.push(...walkJs(full))
    else if (entry.name.endsWith('.js')) results.push(full)
  }
  return results
}

function resolveAlias(fromFile, spec) {
  if (!spec.startsWith('@/')) return spec
  const relTarget = path.join(distRoot, spec.slice(2))
  let relative = path.relative(path.dirname(fromFile), relTarget).replace(/\\/g, '/')
  if (!relative.startsWith('.')) relative = `./${relative}`
  return relative
}

let rewrittenFiles = 0
for (const file of walkJs(distRoot)) {
  const original = fs.readFileSync(file, 'utf8')
  const updated = original.replace(
    /require\((['"])(@\/[^'"]+)\1\)/g,
    (_, quote, spec) => `require(${quote}${resolveAlias(file, spec)}${quote})`,
  )
  if (updated !== original) {
    fs.writeFileSync(file, updated, 'utf8')
    rewrittenFiles += 1
  }
}

console.info(`[build-backend] built standalone Render backend in dist-backend/ (${rewrittenFiles} files alias-resolved).`)
