export const NON_ENGLISH_NOTICE =
  'This message is not in English. Open the web page to read it.'

// Matches the 8 right-to-left scripts checked in actum-live internal/hub/look/clean.go:
// Hebrew, Arabic, Syriac, Thaana, Nko, Mandaic, Samaritan, Adlam.
const RTL_SCRIPT_RE =
  /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Mandaic}\p{Script=Samaritan}\p{Script=Adlam}]/u

export interface ReadableResult {
  ok: boolean
  text: string
}

export function readable(text: string): ReadableResult {
  if (RTL_SCRIPT_RE.test(text)) {
    return { ok: false, text: NON_ENGLISH_NOTICE }
  }
  return { ok: true, text }
}
