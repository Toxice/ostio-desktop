import {
  ChevronDown,
  Copy,
  Ellipsis,
  File,
  FileDiff,
  Flag,
  Link,
  MessageSquare,
  PanelLeft,
  Pause,
  Play,
  Plus,
  Search,
  Send,
  Settings,
  ShieldCheck,
  SquareTerminal,
  X,
  type LucideIcon
} from 'lucide-react'

export type IconName =
  | 'plus'
  | 'search'
  | 'panel-left'
  | 'message-square'
  | 'square-terminal'
  | 'file-diff'
  | 'send'
  | 'pause'
  | 'play'
  | 'file'
  | 'link'
  | 'copy'
  | 'settings'
  | 'x'
  | 'chevron-down'
  | 'ellipsis'
  | 'flag'
  | 'shield-check'

const ICONS: Record<IconName, LucideIcon> = {
  plus: Plus,
  search: Search,
  'panel-left': PanelLeft,
  'message-square': MessageSquare,
  'square-terminal': SquareTerminal,
  'file-diff': FileDiff,
  send: Send,
  pause: Pause,
  play: Play,
  file: File,
  link: Link,
  copy: Copy,
  settings: Settings,
  x: X,
  'chevron-down': ChevronDown,
  ellipsis: Ellipsis,
  flag: Flag,
  'shield-check': ShieldCheck
}

export interface IconProps {
  name: IconName
  size?: number
  label?: string
  className?: string
}

export function Icon({ name, size = 16, label, className }: IconProps) {
  const Component = ICONS[name]
  if (label) {
    return (
      <Component
        size={size}
        strokeWidth={1.5}
        color="currentColor"
        role="img"
        aria-label={label}
        className={className}
      />
    )
  }
  return (
    <Component
      size={size}
      strokeWidth={1.5}
      color="currentColor"
      aria-hidden="true"
      className={className}
    />
  )
}
