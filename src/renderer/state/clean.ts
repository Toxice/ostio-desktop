// The Unicode Bidi_Control set. These characters show nothing but can reorder what the user approves (ADR 0006).
const BIDI_CONTROLS_RE = /\p{Bidi_Control}/gu

export function cleanText(text: string): string {
  return text.replace(BIDI_CONTROLS_RE, '')
}
