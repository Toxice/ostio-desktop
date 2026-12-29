import { Notification } from 'electron'
import type { Waiting } from '../shared/waiting'

export function newWaiting(before: Waiting[], after: Waiting[]): Waiting[] {
  const seen = new Set(before.map((item) => item.id))
  return after.filter((item) => !seen.has(item.id))
}

export function notificationText(item: Waiting): string {
  if (item.kind === 'message') {
    const sender = item.messages[0]?.from || item.talk.a
    const recipient = sender === item.talk.a ? item.talk.b : item.talk.a
    return `${sender} wants to message ${recipient}`
  }
  if (item.kind === 'files') {
    const count = item.send.files.length
    return count === 1
      ? `${item.send.from} wants to send 1 file`
      : `${item.send.from} wants to send ${count} files`
  }
  const name = item.request.name || item.request.said_name
  return `${name} wants to connect`
}

export interface NotifierOptions {
  isFocused: () => boolean
  isEnabled: () => boolean
  onClick: (item: Waiting) => void
  show?: (title: string, body: string, item: Waiting) => void
}

export function createNotifier(options: NotifierOptions) {
  let initialized = false
  let previous: Waiting[] = []

  const defaultShow = (title: string, body: string, item: Waiting) => {
    if (!Notification.isSupported()) return
    // No Allow button or inline actions; clicking opens the item in the app (Design 2.7)
    const n = new Notification({ title, body })
    n.on('click', () => options.onClick(item))
    n.show()
  }

  const show = options.show ?? defaultShow

  return {
    update(current: Waiting[]): void {
      if (!initialized) {
        initialized = true
        previous = current
        return
      }
      const added = newWaiting(previous, current)
      previous = current

      if (added.length === 0) return
      if (!options.isEnabled() || options.isFocused()) return

      for (const item of added) {
        show('Actum', notificationText(item), item)
      }
    }
  }
}

export function decideWindowCloseAction(params: {
  hasRunningTerminals: boolean
  trayAvailable: boolean
  closeTo: 'tray' | 'quit'
}): 'quit' | 'hide' | 'confirm-quit' {
  if (!params.hasRunningTerminals) return 'quit'
  if (params.closeTo === 'tray' && params.trayAvailable) return 'hide'
  return 'confirm-quit'
}
