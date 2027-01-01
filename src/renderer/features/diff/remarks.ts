import { cleanText } from '../../state/clean'

export interface Remark {
  id: string
  path: string
  line: number
  /** `line` counts in the version before the change. */
  deleted?: boolean
  code: string
  text: string
}

const MAX_CODE = 200

/** A line break in a terminal is Enter for some agents, and a control character can be a command to it. */
const oneLine = (text: string) => cleanText(text).replace(/[\p{Cc}\s]+/gu, ' ').trim()

export function isOld(r: Remark, codeNow: string | null): boolean {
  return codeNow !== r.code
}

export const countRemarks = (n: number) => (n === 1 ? '1 remark' : `${n} remarks`)

/** All remarks as one line of text for the agent. `current` gives the code of a line as it is now. */
export function remarkText(list: Remark[], current: (r: Remark) => string | null): string {
  const points = list.map((r) => {
    const code = oneLine(r.code)
    const short = code.length > MAX_CODE ? `${code.slice(0, MAX_CODE)}...` : code
    const removed = r.deleted ? ' (removed line)' : ''
    const old = isOld(r, current(r)) ? ' (written about an older version of this line)' : ''
    return `${oneLine(r.path)}:${r.line}${removed} \`${short}\` ${oneLine(r.text)}${old}`
  })
  const head = list.length === 1 ? 'Please fix this point' : `Please fix these ${list.length} points`
  return `${head}: ${points.join(' | ')}`
}
