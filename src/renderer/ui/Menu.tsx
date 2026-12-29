import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Icon, type IconName } from './Icon'

export interface MenuItem {
  id: string
  label: string
  disabled?: boolean
  onSelect: () => void
}

export interface MenuProps {
  trigger: string
  icon?: IconName
  iconOnly?: boolean
  items: MenuItem[]
}

export function Menu({ trigger, icon, iconOnly, items }: MenuProps) {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    const firstEnabled = items.findIndex((i) => !i.disabled)
    const idx = firstEnabled >= 0 ? firstEnabled : 0
    setActiveIndex(idx)
    itemRefs.current[idx]?.focus()
  }, [open, items])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open])

  const closeAndRestoreFocus = () => {
    setOpen(false)
    triggerRef.current?.focus()
  }

  const moveFocus = (delta: number) => {
    if (items.length === 0) return
    let next = activeIndex
    for (let step = 0; step < items.length; step++) {
      next = (next + delta + items.length) % items.length
      if (!items[next].disabled) {
        setActiveIndex(next)
        itemRefs.current[next]?.focus()
        return
      }
    }
  }

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      closeAndRestoreFocus()
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      moveFocus(1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      moveFocus(-1)
    } else if (event.key === 'Home') {
      event.preventDefault()
      const idx = items.findIndex((i) => !i.disabled)
      if (idx >= 0) {
        setActiveIndex(idx)
        itemRefs.current[idx]?.focus()
      }
    } else if (event.key === 'End') {
      event.preventDefault()
      for (let i = items.length - 1; i >= 0; i--) {
        if (!items[i].disabled) {
          setActiveIndex(i)
          itemRefs.current[i]?.focus()
          break
        }
      }
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div ref={wrapRef} className="ui-menu-wrap">
      <button
        ref={triggerRef}
        type="button"
        className="ui-button"
        data-kind="plain"
        data-icon-only={iconOnly ? 'true' : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={iconOnly ? trigger : undefined}
        title={iconOnly ? trigger : undefined}
        onClick={() => setOpen((prev) => !prev)}
      >
        {icon ? <Icon name={icon} /> : null}
        {iconOnly ? null : trigger}
      </button>
      {open ? (
        <div
          id={menuId}
          role="menu"
          className="ui-menu"
          onKeyDown={handleMenuKeyDown}
        >
          {items.map((item, idx) => (
            <button
              key={item.id}
              ref={(el) => {
                itemRefs.current[idx] = el
              }}
              type="button"
              role="menuitem"
              className="ui-menu-item"
              disabled={item.disabled}
              tabIndex={idx === activeIndex ? 0 : -1}
              onClick={() => {
                if (item.disabled) return
                item.onSelect()
                closeAndRestoreFocus()
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
