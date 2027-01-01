export interface Found {
  start: number
  end: number
}

// name = value, name: value, "name": "value". The value is on the same line.
const NAMED = /(?<![\w.-])([\w.-]+)["']?[ \t]*[=:][ \t]*(?:"([^"\n]+)"|'([^'\n]+)'|([^\s"',;]+))/dg
// The names of settings files. "KEYBOARD" is no key.
const SURE_NAME = /PASSWORD|SECRET|TOKEN|KEY(?![A-Z])/
// In other names these words are common in code, so there the value has to look like one.
const OTHER_NAME = /password|passwd|secret|token(?!s)|api[_-]?key|private[_-]?key/i
const LOOKS_RANDOM = /^(?=.*\d)(?=.*[a-z]).{8,}$/i
// "$NAME" and "<your key>" only stand for a value.
const STANDS_FOR = /^[$<*]/

const WHOLE = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/dg,
  /(?<!\w)(?:sk-|ghp_|github_pat_|AKIA|xox)[\w-]{16,}/dg
]
const IN_ADDRESS = /:\/\/[^\s:/@]+:([^\s:/@]+)@/dg

/** Places that look like a password or a key, in order. Finding nothing does not mean that there is none. */
export function findSecrets(text: string): Found[] {
  const found: Found[] = []
  const add = (range: [number, number] | undefined) => {
    if (range) found.push({ start: range[0], end: range[1] })
  }

  for (const m of text.matchAll(NAMED)) {
    const value = m[2] ?? m[3] ?? m[4]
    if (STANDS_FOR.test(value)) continue
    if (SURE_NAME.test(m[1]) || (OTHER_NAME.test(m[1]) && LOOKS_RANDOM.test(value))) {
      add(m.indices?.[2] ?? m.indices?.[3] ?? m.indices?.[4])
    }
  }
  for (const pattern of WHOLE) for (const m of text.matchAll(pattern)) add(m.indices?.[0])
  for (const m of text.matchAll(IN_ADDRESS)) add(m.indices?.[1])

  found.sort((a, b) => a.start - b.start || b.end - a.end)
  const out: Found[] = []
  for (const f of found) {
    const last = out.at(-1)
    if (last && f.start < last.end) last.end = Math.max(last.end, f.end)
    else out.push(f)
  }
  return out
}
