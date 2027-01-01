/** A name as the hub takes it: small letters, digits and single "_". Unchanged when nothing of it would be left. */
export function hubName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || name
}
