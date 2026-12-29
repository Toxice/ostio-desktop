import { useState } from 'react'
import { Button } from './Button'
import { Dialog } from './Dialog'
import { Field } from './Field'
import { Icon, type IconName } from './Icon'
import { Menu } from './Menu'
import { StatusShape } from './StatusShape'
import { Tabs } from './Tabs'

const ALL_ICONS: IconName[] = [
  'plus',
  'search',
  'panel-left',
  'message-square',
  'square-terminal',
  'file-diff',
  'send',
  'pause',
  'play',
  'file',
  'link',
  'copy',
  'settings',
  'x',
  'chevron-down',
  'ellipsis'
]

function ThemePanel({ theme }: { theme: 'dark' | 'light' }) {
  const [tab, setTab] = useState<'messages' | 'terminal' | 'diff'>('messages')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [name, setName] = useState('api_work')

  return (
    <section
      data-theme={theme}
      style={{
        background: 'var(--surface-canvas)',
        color: 'var(--text-primary)',
        border: '1px solid var(--border-line)',
        borderRadius: 'var(--radius-overlay)',
        padding: 'var(--space-4)',
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--space-4)',
        flex: '1 1 420px'
      }}
    >
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ margin: 0, fontSize: 'var(--type-title-size)', fontWeight: 600 }}>
          {theme === 'dark' ? 'Dark theme' : 'Light theme'}
        </h2>
        <span
          style={{
            background: 'var(--needs-fill)',
            color: 'var(--needs-on-fill)',
            padding: 'var(--space-1) var(--space-2)',
            borderRadius: 'var(--radius-badge)',
            fontSize: 'var(--type-detail-size)',
            fontWeight: 600
          }}
        >
          3 need you
        </span>
      </header>

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'messages', label: 'Messages', icon: 'message-square' },
          { id: 'terminal', label: 'Terminal', icon: 'square-terminal' },
          { id: 'diff', label: 'Diff', icon: 'file-diff', badge: 4 }
        ]}
      />

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
        <Button kind="main" icon="send" onClick={() => {}}>
          Send
        </Button>
        <Button kind="plain" icon="pause" onClick={() => {}}>
          Pause
        </Button>
        <Button kind="needs" onClick={() => {}}>
          Allow
        </Button>
        <Button kind="danger" onClick={() => {}}>
          Refuse for 24 hours
        </Button>
        <Button kind="plain" disabled onClick={() => {}}>
          Disabled
        </Button>
        <Menu
          trigger="More"
          icon="ellipsis"
          items={[
            { id: 'a', label: 'Deliver during work', onSelect: () => {} },
            { id: 'b', label: 'Deliver after the turn', onSelect: () => {} }
          ]}
        />
        <Button kind="plain" onClick={() => setDialogOpen(true)}>
          Open dialog
        </Button>
      </div>

      <div style={{ display: 'flex', gap: 'var(--space-4)', alignItems: 'center' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)' }}>
          <StatusShape state="working" /> Working
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)' }}>
          <StatusShape state="idle" /> Idle
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)' }}>
          <StatusShape state="away" /> Away
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)' }}>
          <StatusShape state="broken" /> Broken
        </span>
      </div>

      <Field
        label="Session name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        hint="Letters, numbers, underscores or dashes"
      />
      <Field
        label="With error"
        value=""
        onChange={() => {}}
        error="Enter a folder path to continue."
      />

      <div
        style={{
          background: 'var(--needs-surface)',
          padding: 'var(--space-3)',
          borderRadius: 'var(--radius-control)',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--space-2)'
        }}
      >
        <strong style={{ color: 'var(--needs-text)', fontWeight: 600 }}>
          auth_fix wants to message api_work
        </strong>
        <span>Which auth header does /sessions expect?</span>
        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
          <Button kind="needs" onClick={() => {}}>
            Allow
          </Button>
          <Button kind="plain" onClick={() => {}}>
            Allow, ask each time
          </Button>
          <Button kind="plain" onClick={() => {}}>
            Refuse
          </Button>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)', color: 'var(--text-secondary)' }}>
        {ALL_ICONS.map((icon) => (
          <span key={icon} title={icon} style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-1)' }}>
            <Icon name={icon} />
            <span style={{ fontSize: 'var(--type-hint-size)' }}>{icon}</span>
          </span>
        ))}
      </div>

      <Dialog open={dialogOpen} title="New session" onClose={() => setDialogOpen(false)}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <Field label="Folder" value="/workspace/api" onChange={() => {}} />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-2)' }}>
            <Button kind="plain" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button kind="main" onClick={() => setDialogOpen(false)}>
              Create session
            </Button>
          </div>
        </div>
      </Dialog>
    </section>
  )
}

export function Gallery() {
  return (
    <div
      style={{
        height: '100%',
        overflow: 'auto',
        padding: 'var(--space-4)',
        display: 'flex',
        flexWrap: 'wrap',
        gap: 'var(--space-4)',
        background: 'var(--surface-rail)'
      }}
    >
      <ThemePanel theme="dark" />
      <ThemePanel theme="light" />
    </div>
  )
}
