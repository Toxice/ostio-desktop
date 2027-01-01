import type { ReactNode } from 'react'
import { Button } from '../../ui/Button'

export interface TitleBarProps {
  waitingCount: number
  sessionName?: string
  sessionDetail?: string
  sidebarCollapsed: boolean
  onToggleSidebar: () => void
  onJumpWaiting: () => void
  onOpenSettings?: () => void
  /** Stands before Settings. */
  children?: ReactNode
}

function OstioLogo() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="titlebar-logo"
    >
      <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 8H3.4C4.6 8 4.7 5.6 6 5.6C7.5 5.6 8.5 10.4 10 10.4C11.3 10.4 11.4 8 12.6 8H14" />
        <path d="M9.1 3L6.9 13" />
      </g>
      <circle cx="2.1" cy="8" r="2" fill="currentColor" />
      <circle cx="13.9" cy="8" r="2" fill="currentColor" />
    </svg>
  )
}

export function TitleBar({
  waitingCount,
  sessionName,
  sessionDetail,
  sidebarCollapsed,
  onToggleSidebar,
  onJumpWaiting,
  onOpenSettings,
  children
}: TitleBarProps) {
  const badgeLabel = waitingCount === 1 ? '1 needs you' : `${waitingCount} need you`

  return (
    <header className="titlebar">
      <div className="titlebar-left">
        <Button
          kind="plain"
          icon="panel-left"
          iconOnly
          aria-label={sidebarCollapsed ? 'Show session list' : 'Hide session list'}
          title={sidebarCollapsed ? 'Show session list (Ctrl+Shift+B)' : 'Hide session list (Ctrl+Shift+B)'}
          onClick={onToggleSidebar}
          className="no-drag"
        />
        <span className="titlebar-brand">
          <OstioLogo />
          <span className="titlebar-wordmark">Ostio</span>
        </span>
        {waitingCount > 0 ? (
          <button
            type="button"
            className="titlebar-needs-badge no-drag tabular-nums"
            onClick={onJumpWaiting}
            title="Go to next item that needs you (Ctrl+Shift+U)"
          >
            {badgeLabel}
          </button>
        ) : null}
      </div>

      <div className="titlebar-session">
        {sessionName ? (
          <>
            <span className="titlebar-session-name" title={sessionName}>
              {sessionName}
            </span>
            {sessionDetail ? (
              <span className="titlebar-session-detail" title={sessionDetail}>
                <bdi>{sessionDetail}</bdi>
              </span>
            ) : null}
          </>
        ) : null}
      </div>

      {children}

      {onOpenSettings ? (
        <Button
          kind="plain"
          icon="settings"
          iconOnly
          aria-label="Settings"
          title="Settings"
          onClick={onOpenSettings}
          className="no-drag"
        />
      ) : null}
    </header>
  )
}
