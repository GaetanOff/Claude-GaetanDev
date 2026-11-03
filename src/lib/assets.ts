import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'

export const PUBLIC_DIR = resolve(import.meta.dir, '../public')

/** Content hashes computed once at boot, so asset URLs change exactly when the file does. */
const versions = new Map<string, string>()
for (const name of readdirSync(PUBLIC_DIR)) {
  const hash = createHash('sha256').update(readFileSync(join(PUBLIC_DIR, name))).digest('hex').slice(0, 10)
  versions.set(name, hash)
}

export function asset(name: string): string {
  const version = versions.get(name)
  return `/static/${name}${version ? `?v=${version}` : ''}`
}

/** Resolves a request path inside the public directory, refusing anything that escapes it. */
export function resolvePublicFile(name: string): string | null {
  const full = resolve(PUBLIC_DIR, name)
  return full.startsWith(PUBLIC_DIR + sep) && versions.has(name) ? full : null
}
