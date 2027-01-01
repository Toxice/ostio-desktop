import { useState } from 'react'
import { useStore, type StoppedPlan } from '../../state/store'
import type { Row } from '../../state/rows'
import { Button } from '../../ui/Button'
import type { ActionResult, Talk } from '../../../shared/types'

const isPaused = (t: Talk) => t.stopped || t.state === 'paused'
const other = (t: Talk, name: string) => (t.a === name ? t.b : t.a)

/** Conversations that the plan has paused and that are paused now. None: the plan is not stopped. */
export function pausedByPlan(plan: StoppedPlan | null, talks: Talk[]): string[] {
  return talks.filter((t) => plan?.talks.includes(t.id) && isPaused(t)).map((t) => t.id)
}

/** Open conversations of this session that can be paused. */
const running = (name: string, talks: Talk[]) =>
  talks.filter((t) => (t.a === name || t.b === name) && t.state !== 'refused' && !isPaused(t))

async function act(
  call: ((id: string) => Promise<ActionResult>) | undefined,
  id: string
): Promise<string | null> {
  try {
    const res = await call?.(id)
    if (!res) return 'Bridge unavailable.'
    return res.ok ? null : `${res.message} ${res.fix}`.trim()
  } catch {
    return 'The hub did not answer.'
  }
}

/** Pauses what still runs, and remembers it beside what the plan had paused before. */
async function stop(row: Row, talks: Talk[]): Promise<void> {
  const before = pausedByPlan(useStore.getState().stoppedPlan, talks)
  const list = running(row.name, talks)
  const problems = await Promise.all(list.map((t) => act(window.ostio?.pause, t.id)))
  const failed = list.filter((_, i) => problems[i] !== null)
  useStore.getState().setStoppedPlan({
    id: row.id,
    talks: [...before, ...list.filter((t) => !failed.includes(t)).map((t) => t.id)],
    failed:
      failed.length > 0
        ? {
            names: failed.map((t) => other(t, row.name)),
            problem: problems.find((p) => p !== null) ?? '',
            still: 'not paused'
          }
        : null
  })
}

async function letGoOn(row: Row, talks: Talk[]): Promise<void> {
  const ids = pausedByPlan(useStore.getState().stoppedPlan, talks)
  const problems = await Promise.all(ids.map((id) => act(window.ostio?.goOn, id)))
  const failed = ids.filter((_, i) => problems[i] !== null)
  useStore.getState().setStoppedPlan(
    failed.length > 0
      ? {
          id: row.id,
          talks: failed,
          failed: {
            names: talks.filter((t) => failed.includes(t.id)).map((t) => other(t, row.name)),
            problem: problems.find((p) => p !== null) ?? '',
            still: 'still paused'
          }
        }
      : null
  )
}

export function PlanButton({ row, talks }: { row: Row; talks: Talk[] }) {
  const orchestrator = useStore((s) => s.orchestrator)
  const plan = useStore((s) => s.stoppedPlan)
  const [pending, setPending] = useState(false)
  const stopped = plan?.id === row.id && pausedByPlan(plan, talks).length > 0
  if (!stopped && (orchestrator !== row.id || running(row.name, talks).length === 0)) return null
  return (
    <Button
      kind="plain"
      icon={stopped ? 'play' : 'pause'}
      disabled={pending}
      onClick={async () => {
        setPending(true)
        await (stopped ? letGoOn : stop)(row, talks)
        setPending(false)
      }}
    >
      {stopped ? 'Let it go on' : 'Stop this plan'}
    </Button>
  )
}

export function PlanNote({ row, talks, onTell }: { row: Row; talks: Talk[]; onTell: () => void }) {
  const plan = useStore((s) => s.stoppedPlan)
  const [pending, setPending] = useState(false)
  if (plan?.id !== row.id) return null
  const paused = pausedByPlan(plan, talks)
  const { failed } = plan
  if (paused.length === 0 && !failed) return null
  const only = paused.length === 1 ? talks.find((t) => t.id === paused[0]) : undefined

  return (
    <>
      {paused.length > 0 ? (
        <div className="note-bar">
          <p role="status">
            <strong>
              {only
                ? `The conversation of ${row.name} and ${other(only, row.name)} is paused.`
                : `The ${paused.length} conversations of ${row.name} are paused.`}
            </strong>{' '}
            Messages that were delivered cannot be called back, and agents that already work go on.
            Other conversations are not changed.
          </p>
          <Button kind="plain" onClick={onTell}>{`Tell ${row.name}`}</Button>
        </div>
      ) : null}
      {failed ? (
        <div className="note-bar" data-broken="true">
          <p role="alert">
            <strong>
              {failed.names.length === 1
                ? `The conversation with ${failed.names[0]} is ${failed.still}.`
                : `The conversations with ${failed.names.join(' and ')} are ${failed.still}.`}
            </strong>{' '}
            {failed.problem}
          </p>
          {failed.still === 'not paused' ? (
            <Button
              kind="plain"
              disabled={pending}
              onClick={async () => {
                setPending(true)
                await stop(row, talks)
                setPending(false)
              }}
            >
              {failed.names.length === 1 ? 'Pause it too' : 'Pause them too'}
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  )
}
