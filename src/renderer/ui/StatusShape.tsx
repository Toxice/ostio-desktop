export type StatusState = 'working' | 'idle' | 'away' | 'broken'

export interface StatusShapeProps {
  state: StatusState
  className?: string
}

export function StatusShape({ state, className }: StatusShapeProps) {
  const classes = className ? `ui-status-shape ${className}` : 'ui-status-shape'
  return <span className={classes} data-status-shape={state} aria-hidden="true" />
}
