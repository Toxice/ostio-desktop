import type { RefObject } from 'react'
import type { Session, StorageProfile } from '../../../shared/types'
import type { Waiting } from '../../state/waiting'
import { MessageApproval, type MessageAnswers } from './MessageApproval'
import { FileApproval } from './FileApproval'
import { ConnectApproval } from './ConnectApproval'

export interface ApprovalCardProps {
  item: Waiting
  sessions: Session[]
  storage?: StorageProfile[]
  headingRef?: RefObject<HTMLHeadingElement | null>
  answers?: MessageAnswers
  /** The user has stopped the plan that this message belongs to. */
  planStopped?: boolean
  /** All messages are on hold. */
  onHold?: boolean
}

export function ApprovalCard({
  item,
  sessions,
  storage = [],
  headingRef,
  answers,
  planStopped,
  onHold
}: ApprovalCardProps) {
  return (
    <section className="approval-card" aria-label="Approval required">
      {item.kind === 'message' ? (
        <MessageApproval
          talk={item.talk}
          messages={item.messages}
          sessions={sessions}
          headingRef={headingRef}
          answers={answers}
          planStopped={planStopped}
          onHold={onHold}
        />
      ) : item.kind === 'files' ? (
        <FileApproval send={item.send} storage={storage} headingRef={headingRef} />
      ) : (
        <ConnectApproval request={item.request} sessions={sessions} headingRef={headingRef} />
      )}
    </section>
  )
}
