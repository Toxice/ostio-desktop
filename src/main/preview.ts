import { open } from 'node:fs/promises'
import type { PreviewResult } from '../shared/types'

const LIMIT = 256 * 1024
const LOOK = 8 * 1024

/** The start of a text file. A zero byte near the start means it is not text. */
export async function previewText(path: string): Promise<PreviewResult> {
  try {
    const file = await open(path, 'r')
    try {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(LIMIT + 1), 0, LIMIT + 1, 0)
      const bytes = buffer.subarray(0, Math.min(bytesRead, LIMIT))
      if (bytes.subarray(0, LOOK).includes(0)) {
        return { ok: false, message: 'This file is not text, so it cannot be shown here.', fix: '' }
      }
      return { ok: true, text: bytes.toString('utf8'), ...(bytesRead > LIMIT ? { cut: true as const } : {}) }
    } finally {
      await file.close()
    }
  } catch {
    return { ok: false, message: 'This file could not be read.', fix: 'Refuse the message, or ask for the file again.' }
  }
}
