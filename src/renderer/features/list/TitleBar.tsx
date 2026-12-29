import { Button } from '../../ui/Button'

export interface TitleBarProps {
  waitingCount: number
  sessionName?: string
  sessionDetail?: string
  sidebarCollapsed: boolean
  onToggleSidebar: () => void
  onJumpWaiting: () => void
  onOpenSettings?: () => void
}

function ActumLogo() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="titlebar-logo"
    >
      <path
        d="M2 3.5L6 8L2 12.5M14 3.5L10 8L14 12.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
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
  onOpenSettings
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
          <ActumLogo />
          <span className="titlebar-wordmark">Actum</span>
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
                {sessionDetail}
              </span>
            ) : null}
          </>
        ) : null}
      </div>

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
