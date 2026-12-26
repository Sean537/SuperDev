// Collect locally installed dependency notices without publishing build-machine paths.
import { readFileSync, readdirSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
const output = [],
  seen = new Map()
function add(name, folder, license) {
  output.push('\n=== ' + name + ' === ' + license + '\n')
  for (const entry of readdirSync(folder)) {
    if (!/^(license|licence|copying|notice|copyright)([.\-_]|$)/i.test(entry)) continue
    const path = join(folder, entry)
    if (!statSync(path).isFile()) continue
    const content = readFileSync(path, 'utf8').trim()
    if (seen.has(content)) output.push('See ' + seen.get(content))
    else {
      seen.set(content, name + ' / ' + entry)
      output.push(entry + '\n' + content)
    }
  }
}
add('Devicon 2.18.0 – https://github.com/devicons/devicon (tool icons)', 'tauri-app/public/tool-icons', 'MIT')
const packages = JSON.parse(readFileSync('tauri-app/package-lock.json', 'utf8')).packages
for (const [path, meta] of Object.entries(packages)) {
  if (!path || meta.dev || !existsSync(join('tauri-app', path))) continue
  add(path.replace('node_modules/', '') + ' ' + meta.version, join('tauri-app', path), meta.license || '')
}
const cache = join(process.env.CARGO_HOME || join(homedir(), '.cargo'), 'registry/src')
const registries = readdirSync(cache)
for (const [, name, version] of readFileSync('tauri-app/src-tauri/Cargo.lock', 'utf8').matchAll(
  /\[\[package\]\]\s+name = "(.*?)"\s+version = "(.*?)"/g,
)) {
  for (const registry of registries) {
    const folder = join(cache, registry, name + '-' + version)
    if (!existsSync(folder)) continue
    const license = readFileSync(join(folder, 'Cargo.toml'), 'utf8').match(/^license = "(.*)"/m)?.[1]
    add(name + ' ' + version, folder, license || '')
    break
  }
}
writeFileSync(process.argv[2], output.join('\n'))
