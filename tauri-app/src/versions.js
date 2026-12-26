export function versionParts(tag) {
  const m = String(tag)
    .trim()
    .match(/^(?:super[ -]?dev[\s_-]*)?v?(\d+)\.(\d+)\.(\d+)(?:\+[\w.-]+)?$/i)
  if (!m) return null
  const parts = m.slice(1).map(Number)
  return parts.every(Number.isSafeInteger) ? parts : null
}
export function compare(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return 0
}
export function latest(results, current) {
  const candidates = results
    .flatMap(({ source, tags = [] }) => tags.map((tag) => ({ source, tag, parts: versionParts(tag) })))
    .filter((x) => x.parts)
  const best = candidates.sort((a, b) => compare(b.parts, a.parts))[0]
  if (best) return { ...best, state: compare(best.parts, versionParts(current)) > 0 ? 'new' : 'current' }
  return {
    state: results.some((x) => x.tags?.length)
      ? 'unrecognized'
      : results.some((x) => x.tags)
        ? 'empty'
        : 'error',
  }
}
