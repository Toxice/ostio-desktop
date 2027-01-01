/** 14:05 */
export function clock(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function isToday(iso: string, now = Date.now()): boolean {
  return new Date(iso).toDateString() === new Date(now).toDateString()
}

/** 14:05 today, and "30 December, 14:05" before that. */
export function when(iso: string, now = Date.now()): string {
  const time = clock(iso)
  if (!time || isToday(iso, now)) return time
  return `${new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}, ${time}`
}

/** "today, 09:12", "Monday, 10:42" in the last six days, and "on 12 December, 10:42" before that. */
export function dayAndTime(iso: string, now = Date.now()): string {
  if (isToday(iso, now)) return `today, ${clock(iso)}`
  const midnight = new Date(now).setHours(0, 0, 0, 0)
  const at = Date.parse(iso)
  return midnight - at < 6 * 24 * 60 * 60_000
    ? `${new Date(at).toLocaleDateString('en-GB', { weekday: 'long' })}, ${clock(iso)}`
    : `on ${when(iso, now)}`
}
