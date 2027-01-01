import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../../ui/Button'
import { Tabs } from '../../ui/Tabs'
import { ApprovalCard } from '../approval/ApprovalCard'
import type { MessageAnswers } from '../approval/MessageApproval'
import { SessionList } from '../list/SessionList'
import { TitleBar } from '../list/TitleBar'
import { MessageRow } from '../messages/MessageRow'
import type { Row } from '../../state/rows'
import type { Waiting } from '../../state/waiting'
import type { ActionResult, Message } from '../../../shared/types'

type Phase = 'starting' | 'waiting' | 'allowed' | 'answered' | 'refused'

const A = 'practice_a'
const B = 'practice_b'
const ARRIVES_AFTER_MS = 900
const ANSWERS_AFTER_MS = 1500

const SAYS: Record<Phase, [string, string]> = {
  starting: ['Practice.', 'These two agents are not real. Ostio asks like this for the agent of another person, or when you want to be asked each time. Select Allow or Refuse.'],
  waiting: ['Practice.', 'These two agents are not real. Ostio asks like this for the agent of another person, or when you want to be asked each time. Select Allow or Refuse.'],
  allowed: ['Practice.', `You allowed it, so ${B} receives the message.`],
  answered: [
    'That is all.',
    `${B} got the message and answered. No project file changed and no real agent ran.`
  ],
  refused: [
    'You refused.',
    `Nothing was delivered to ${B}. No project file changed and no real agent ran.`
  ]
}

export interface PracticeProps {
  sidebarWidth: number
  sidebarCollapsed: boolean
  onToggleSidebar: () => void
  onOpenSettings: () => void
  onResize: (width: number) => void
  onNewSession: () => void
  onEnd: () => void
}

/** One message between two agents that exist only here: nothing in it calls `window.ostio`. */
export function Practice({
  sidebarWidth,
  sidebarCollapsed,
  onToggleSidebar,
  onOpenSettings,
  onResize,
  onNewSession,
  onEnd
}: PracticeProps) {
  const [phase, setPhase] = useState<Phase>('starting')
  const [open, setOpen] = useState(B)
  const barRef = useRef<HTMLDivElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => barRef.current?.focus(), [])

  useEffect(() => {
    const next =
      phase === 'starting'
        ? (['waiting', ARRIVES_AFTER_MS] as const)
        : phase === 'allowed'
          ? (['answered', ANSWERS_AFTER_MS] as const)
          : null
    if (!next) return
    const timer = setTimeout(() => setPhase(next[0]), next[1])
    return () => clearTimeout(timer)
  }, [phase])

  const [question, answer] = useMemo<[Message, Message]>(() => {
    const at = new Date().toISOString()
    return [
      {
        id: 'practice-1',
        from: A,
        text: `Hello ${B}. I renamed the field "name" to "title". Can you use the new name on your side?`,
        at,
        state: 'held'
      },
      { id: 'practice-2', from: B, text: 'Done. I use "title" now.', at, state: 'read' }
    ]
  }, [])

  const waiting = useMemo<Waiting[]>(
    () =>
      phase === 'waiting'
        ? [
            {
              kind: 'message',
              id: 'practice',
              at: question.at,
              talk: {
                id: 'practice',
                a: A,
                b: B,
                state: 'asked',
                each_time: false,
                stopped: false,
                hour: 0,
                messages: [question]
              },
              messages: [question]
            }
          ]
        : [],
    [phase, question]
  )

  const answers = useMemo<MessageAnswers>(() => {
    const go = (next: Phase) => async (): Promise<ActionResult> => {
      setPhase(next)
      return { ok: true }
    }
    return { allow: go('allowed'), allowEach: go('allowed'), refuse: go('refused') }
  }, [])

  const rows = [A, B].map((name): Row => {
    const works = name === (phase === 'starting' ? A : phase === 'allowed' ? B : '')
    return {
      id: name,
      name,
      agent: 'Practice agent',
      folder: '',
      line: phase === 'waiting' ? 'Needs you' : works ? 'Working' : 'Idle',
      state: works ? 'working' : 'idle',
      needsYou: phase === 'waiting',
      unread: 0,
      place: 'local'
    }
  })

  const delivered = phase === 'allowed' ? [question] : phase === 'answered' ? [question, answer] : []
  const [title, text] = SAYS[phase]
  const over = phase === 'answered' || phase === 'refused'
  const toCard = () => headingRef.current?.focus()

  return (
    <>
      <TitleBar
        waitingCount={waiting.length}
        sessionName={open}
        sessionDetail="Practice"
        sidebarCollapsed={sidebarCollapsed}
        onToggleSidebar={onToggleSidebar}
        onJumpWaiting={toCard}
        onOpenSettings={onOpenSettings}
      />
      <div className="app-body">
        <SessionList
          rows={rows}
          waiting={waiting}
          openSession={open}
          activeWaitingId={waiting[0]?.id}
          width={sidebarWidth}
          collapsed={sidebarCollapsed}
          onSelectSession={setOpen}
          onSelectWaiting={toCard}
          onResize={onResize}
          onNewSession={onNewSession}
        />
        <main className="main-area">
          <Tabs
            value="messages"
            onChange={() => {}}
            tabs={[{ id: 'messages', label: 'Messages', icon: 'message-square' }]}
          />
          <div ref={barRef} tabIndex={-1} className="share-bar practice-bar">
            <span className="share-bar-text" role="status">
              <strong>{title}</strong> {text}
            </span>
            {over ? (
              <Button kind="plain" onClick={() => setPhase('starting')}>
                Practice again
              </Button>
            ) : null}
            <Button kind="plain" onClick={onEnd}>
              End practice
            </Button>
          </div>
          {waiting[0] ? (
            <ApprovalCard
              item={waiting[0]}
              sessions={[]}
              headingRef={headingRef}
              answers={answers}
            />
          ) : null}
          <div className="messages-pane">
            <div className="messages-list">
              {delivered.length > 0 ? (
                delivered.map((m) => <MessageRow key={m.id} message={m} />)
              ) : (
                <div className="messages-empty">
                  {phase === 'refused'
                    ? 'No messages. The refused one was not delivered.'
                    : 'No messages yet. The practice message appears here after you allow it.'}
                </div>
              )}
            </div>
          </div>
        </main>
      </div>
    </>
  )
}
