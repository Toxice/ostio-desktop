import { useRef, type KeyboardEvent } from 'react'
import { Icon, type IconName } from './Icon'

export interface TabItem<T extends string = string> {
  id: T
  label: string
  icon?: IconName
  badge?: string | number
}

export interface TabsProps<T extends string = string> {
  tabs: Array<TabItem<T>>
  value: T
  onChange: (value: T) => void
  ariaLabel?: string
}

export function Tabs<T extends string = string>({
  tabs,
  value,
  onChange,
  ariaLabel = 'Session views'
}: TabsProps<T>) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = tabs.findIndex((t) => t.id === value)
    if (currentIndex < 0) return

    let nextIndex = -1
    if (event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % tabs.length
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length
    } else if (event.key === 'Home') {
      nextIndex = 0
    } else if (event.key === 'End') {
      nextIndex = tabs.length - 1
    }

    if (nextIndex >= 0) {
      event.preventDefault()
      onChange(tabs[nextIndex].id)
      tabRefs.current[nextIndex]?.focus()
    }
  }

  return (
    <div role="tablist" aria-label={ariaLabel} className="ui-tabs" onKeyDown={handleKeyDown}>
      {tabs.map((tab, idx) => {
        const selected = tab.id === value
        return (
          <button
            key={tab.id}
            ref={(el) => {
              tabRefs.current[idx] = el
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            className="ui-tab"
            onClick={() => onChange(tab.id)}
          >
            {tab.icon ? <Icon name={tab.icon} /> : null}
            <span>{tab.label}</span>
            {tab.badge !== undefined && tab.badge !== '' ? (
              <span className="ui-tab-badge">{tab.badge}</span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
