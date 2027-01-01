import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { parsePatchFiles } from '@pierre/diffs'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Button } from '../../ui/Button'
import { FileList, formatBytes } from './FileList'
import { RemarkFoot, RemarkForm, RemarkNote } from './RemarkParts'
import { isOld, remarkText, type Remark } from './remarks'
import { useStore } from '../../state/store'
import type { ChangedFile, GitChangesResult } from '../../../shared/types'

const MAX_DIFF_BYTES = 2 * 1024 * 1024
const ROW_HEIGHT = 24
const NO_REMARKS: Remark[] = []

type DiffMode = 'unified' | 'split'

interface UnifiedRow {
  kind: 'hunk' | 'context' | 'add' | 'delete'
  oldLine: number | null
  newLine: number | null
  text: string
  wordDiff?: Array<{ text: string; changed: boolean }>
}

interface SplitRow {
  kind: 'hunk' | 'pair'
  header?: string
  left?: { line: number | null; text: string; type: 'context' | 'delete' | 'empty'; wordDiff?: Array<{ text: string; changed: boolean }> }
  right?: { line: number | null; text: string; type: 'context' | 'add' | 'empty'; wordDiff?: Array<{ text: string; changed: boolean }> }
  isChange: boolean
}

function stripNewline(line: string): string {
  return line.replace(/\r?\n$/, '')
}

function computeWordDiff(
  a: string,
  b: string
): { left: Array<{ text: string; changed: boolean }>; right: Array<{ text: string; changed: boolean }> } {
  let prefix = 0
  const maxPrefix = Math.min(a.length, b.length)
  while (prefix < maxPrefix && a[prefix] === b[prefix]) prefix++

  let suffix = 0
  const maxSuffix = Math.min(a.length - prefix, b.length - prefix)
  while (
    suffix < maxSuffix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++
  }

  const left: Array<{ text: string; changed: boolean }> = []
  const right: Array<{ text: string; changed: boolean }> = []
  if (prefix > 0) {
    left.push({ text: a.slice(0, prefix), changed: false })
    right.push({ text: b.slice(0, prefix), changed: false })
  }
  const aMid = a.slice(prefix, a.length - suffix)
  const bMid = b.slice(prefix, b.length - suffix)
  if (aMid.length > 0) left.push({ text: aMid, changed: true })
  if (bMid.length > 0) right.push({ text: bMid, changed: true })
  if (suffix > 0) {
    left.push({ text: a.slice(a.length - suffix), changed: false })
    right.push({ text: b.slice(b.length - suffix), changed: false })
  }
  return { left, right }
}

function buildDiffRows(patchText: string): { unified: UnifiedRow[]; split: SplitRow[] } {
  if (!patchText.trim()) return { unified: [], split: [] }
  const parsed = parsePatchFiles(patchText)
  const file = parsed[0]?.files[0]
  if (!file) return { unified: [], split: [] }

  const unified: UnifiedRow[] = []
  const split: SplitRow[] = []

  for (const hunk of file.hunks) {
    const spec = stripNewline(hunk.hunkSpecs || `@@ -${hunk.deletionStart} +${hunk.additionStart} @@`)
    unified.push({ kind: 'hunk', oldLine: null, newLine: null, text: spec })
    split.push({ kind: 'hunk', header: spec, isChange: false })

    let oldNo = hunk.deletionStart
    let newNo = hunk.additionStart

    for (const part of hunk.hunkContent) {
      if (part.type === 'context') {
        for (let i = 0; i < part.lines; i++) {
          const text = stripNewline(file.additionLines[part.additionLineIndex + i] ?? '')
          unified.push({ kind: 'context', oldLine: oldNo, newLine: newNo, text })
          split.push({
            kind: 'pair',
            isChange: false,
            left: { line: oldNo, text, type: 'context' },
            right: { line: newNo, text, type: 'context' }
          })
          oldNo++
          newNo++
        }
      } else {
        const delLines: Array<{ line: number; text: string }> = []
        const addLines: Array<{ line: number; text: string }> = []

        for (let i = 0; i < part.deletions; i++) {
          delLines.push({
            line: oldNo++,
            text: stripNewline(file.deletionLines[part.deletionLineIndex + i] ?? '')
          })
        }
        for (let i = 0; i < part.additions; i++) {
          addLines.push({
            line: newNo++,
            text: stripNewline(file.additionLines[part.additionLineIndex + i] ?? '')
          })
        }

        const pairedCount = Math.min(delLines.length, addLines.length)
        const delWordDiffs: Array<Array<{ text: string; changed: boolean }> | undefined> = []
        const addWordDiffs: Array<Array<{ text: string; changed: boolean }> | undefined> = []
        for (let i = 0; i < pairedCount; i++) {
          const wd = computeWordDiff(delLines[i].text, addLines[i].text)
          delWordDiffs[i] = wd.left
          addWordDiffs[i] = wd.right
        }

        for (let i = 0; i < delLines.length; i++) {
          unified.push({
            kind: 'delete',
            oldLine: delLines[i].line,
            newLine: null,
            text: delLines[i].text,
            wordDiff: delWordDiffs[i]
          })
        }
        for (let i = 0; i < addLines.length; i++) {
          unified.push({
            kind: 'add',
            oldLine: null,
            newLine: addLines[i].line,
            text: addLines[i].text,
            wordDiff: addWordDiffs[i]
          })
        }

        const maxSide = Math.max(delLines.length, addLines.length)
        for (let i = 0; i < maxSide; i++) {
          const d = delLines[i]
          const a = addLines[i]
          split.push({
            kind: 'pair',
            isChange: true,
            left: d
              ? { line: d.line, text: d.text, type: 'delete', wordDiff: delWordDiffs[i] }
              : { line: null, text: '', type: 'empty' },
            right: a
              ? { line: a.line, text: a.text, type: 'add', wordDiff: addWordDiffs[i] }
              : { line: null, text: '', type: 'empty' }
          })
        }
      }
    }
  }

  return { unified, split }
}

/** A line that a remark can be about. */
type Place = Pick<Remark, 'line' | 'deleted' | 'code'>

const placeKey = (p: Pick<Place, 'line' | 'deleted'>) => `${p.deleted ? '-' : '+'}${p.line}`

function unifiedPlace(row: UnifiedRow): Place | null {
  if (row.kind === 'delete' && row.oldLine !== null) return { line: row.oldLine, deleted: true, code: row.text }
  return row.newLine !== null ? { line: row.newLine, code: row.text } : null
}

function splitPlaces(row: SplitRow): { left: Place | null; right: Place | null } {
  const { left, right } = row
  const now = right && right.line !== null ? { line: right.line, code: right.text } : null
  if (left?.type === 'context') return { left: now, right: now } // the same line on both sides
  return {
    left: left && left.line !== null ? { line: left.line, deleted: true, code: left.text } : null,
    right: now
  }
}

function codeNow(rows: UnifiedRow[], remark: Remark): string | null {
  const key = placeKey(remark)
  for (const row of rows) {
    const place = unifiedPlace(row)
    if (place && placeKey(place) === key) return place.code
  }
  return null
}

function renderSegments(
  text: string,
  wordDiff: Array<{ text: string; changed: boolean }> | undefined,
  kind: 'add' | 'delete' | 'context' | 'empty'
) {
  if (!wordDiff || (kind !== 'add' && kind !== 'delete')) {
    return text
  }
  return wordDiff.map((seg, idx) =>
    seg.changed ? (
      <span key={idx} className={kind === 'add' ? 'diff-word-add' : 'diff-word-delete'}>
        {seg.text}
      </span>
    ) : (
      <span key={idx}>{seg.text}</span>
    )
  )
}

function formatSharedBy(names: string[]): string {
  if (names.length <= 1) return ''
  if (names.length === 2) return `Shared by ${names[0]} and ${names[1]}`
  return `Shared by ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

export interface DiffTabProps {
  folder: string
  sharedWith: string[]
  windowFocused?: boolean
  jumpSignal?: { dir: 'next' | 'prev'; seq: number }
  loadChanges: (folder: string) => Promise<GitChangesResult>
  loadDiff: (folder: string, path: string) => Promise<string>
  remarks: {
    /** Stays the same while the session is shared or that ends. */
    sessionKey: string
    name: string
    busy?: boolean
    /** Gives back what went wrong. Without it the remarks are copied. */
    onSend?: (text: string) => Promise<string | null>
    onShow?: () => void
  }
}

/** Each session has a tab of its own, so nothing that it says stays for the next one. */
export function DiffTab(props: DiffTabProps) {
  return <Changes key={props.remarks.sessionKey} {...props} />
}

function Changes({
  folder,
  sharedWith,
  windowFocused = true,
  jumpSignal,
  loadChanges,
  loadDiff,
  remarks: target
}: DiffTabProps) {
  const [result, setResult] = useState<GitChangesResult | null>(null)
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const [patch, setPatch] = useState<{ path: string | null; text: string }>({ path: null, text: '' })
  const [mode, setMode] = useState<DiffMode>('unified')
  const [changeCursor, setChangeCursor] = useState(-1)
  const scrollRef = useRef<HTMLDivElement>(null)

  const { sessionKey } = target
  const remarks = useStore((s) => s.remarks[sessionKey]) ?? NO_REMARKS
  const draft = useStore((s) => s.remarkDrafts[sessionKey])
  const setRemarks = useStore((s) => s.setRemarks)
  const setDraft = useStore((s) => s.setRemarkDraft)
  const [sent, setSent] = useState(0)
  const [sending, setSending] = useState(false)
  const [copied, setCopied] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const focusPlaceRef = useRef<string | null>(null)

  const refresh = useCallback(async () => {
    if (!folder) {
      setResult({ kind: 'missing' })
      return
    }
    const res = await loadChanges(folder)
    setResult(res)
    if (res.kind === 'ok') {
      setSelectedPath((prev) => {
        if (prev && res.files.some((f) => f.path === prev)) return prev
        return res.files[0]?.path ?? null
      })
    } else {
      setSelectedPath(null)
    }
  }, [folder, loadChanges])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Refresh when the window regains focus
  const prevFocusedRef = useRef(windowFocused)
  useEffect(() => {
    if (windowFocused && !prevFocusedRef.current) {
      void refresh()
    }
    prevFocusedRef.current = windowFocused
  }, [refresh, windowFocused])

  const selectedFile: ChangedFile | null = useMemo(() => {
    if (!result || result.kind !== 'ok' || !selectedPath) return null
    return result.files.find((f) => f.path === selectedPath) ?? null
  }, [result, selectedPath])

  useEffect(() => {
    let cancelled = false
    if (
      !selectedFile ||
      selectedFile.binary ||
      selectedFile.size > MAX_DIFF_BYTES
    ) {
      setPatch({ path: null, text: '' })
      return
    }
    void loadDiff(folder, selectedFile.path).then((text) => {
      if (!cancelled) {
        setPatch({ path: selectedFile.path, text })
        setChangeCursor(-1)
      }
    })
    return () => {
      cancelled = true
    }
  }, [folder, loadDiff, selectedFile])

  const { unified, split } = useMemo(() => buildDiffRows(patch.text), [patch.text])
  const rowCount = mode === 'unified' ? unified.length : split.length

  // Remarks by the line they stand under, for the file that is drawn
  const under = useMemo(() => {
    const out = new Map<string, Remark[]>()
    for (const r of remarks) {
      if (r.path === patch.path) out.set(placeKey(r), [...(out.get(placeKey(r)) ?? []), r])
    }
    return out
  }, [patch.path, remarks])
  const draftKey = draft && draft.path === patch.path ? placeKey(draft) : null

  const placesOf = useCallback(
    (index: number): Place[] => {
      if (mode === 'unified') {
        const place = unified[index] && unifiedPlace(unified[index])
        return place ? [place] : []
      }
      const { left, right } = split[index] ? splitPlaces(split[index]) : { left: null, right: null }
      return [left, left === right ? null : right].filter((p) => p !== null)
    },
    [mode, split, unified]
  )
  const hasNotes = useCallback(
    (index: number) =>
      placesOf(index).some((p) => under.has(placeKey(p)) || placeKey(p) === draftKey),
    [draftKey, placesOf, under]
  )
  // A line with remarks has a key of its own, so its measured height goes away with them.
  const getItemKey = useCallback(
    (index: number) => (hasNotes(index) ? `${patch.path}:${mode}:${index}` : index),
    [hasNotes, mode, patch.path]
  )

  const virtualizer = useVirtualizer({
    count: rowCount,
    getItemKey,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 12,
    initialRect: { width: 800, height: 600 },
    observeElementRect: (instance, cb) => {
      const el = instance.scrollElement
      if (!el) return
      const emit = () => {
        const rect = el.getBoundingClientRect()
        cb(rect.height > 0 ? { width: rect.width, height: rect.height } : { width: 800, height: 600 })
      }
      emit()
      if (typeof ResizeObserver === 'undefined') return
      const ro = new ResizeObserver(emit)
      ro.observe(el)
      return () => ro.disconnect()
    }
  })

  const changeIndices = useMemo(() => {
    const out: number[] = []
    if (mode === 'unified') {
      unified.forEach((row, idx) => {
        if (
          (row.kind === 'add' || row.kind === 'delete') &&
          (idx === 0 || (unified[idx - 1].kind !== 'add' && unified[idx - 1].kind !== 'delete'))
        ) {
          out.push(idx)
        }
      })
    } else {
      split.forEach((row, idx) => {
        if (row.isChange && (idx === 0 || !split[idx - 1].isChange)) {
          out.push(idx)
        }
      })
    }
    return out
  }, [mode, split, unified])

  useEffect(() => {
    if (!jumpSignal || changeIndices.length === 0) return
    setChangeCursor((prev) => {
      const nextPos =
        jumpSignal.dir === 'next'
          ? (prev + 1) % changeIndices.length
          : prev <= 0
            ? changeIndices.length - 1
            : prev - 1
      virtualizer.scrollToIndex(changeIndices[nextPos], { align: 'center' })
      return nextPos
    })
  }, [changeIndices, jumpSignal, virtualizer])

  useEffect(() => {
    if (!focusPlaceRef.current) return
    scrollRef.current?.querySelector<HTMLElement>(`[data-place="${focusPlaceRef.current}"]`)?.focus()
    focusPlaceRef.current = null
  })

  const openDraft = (place: Place | null) => {
    if (!place || patch.path === null || patch.path !== selectedFile?.path) return
    if (draft && draft.path === patch.path && placeKey(draft) === placeKey(place)) return
    setDraft(sessionKey, { ...place, id: '', path: patch.path, text: draft?.text ?? '' })
  }
  const closeDraft = (add: boolean) => {
    if (!draft) return
    focusPlaceRef.current = placeKey(draft)
    if (add) {
      setRemarks(sessionKey, (list) => [
        ...list,
        { ...draft, id: crypto.randomUUID(), text: draft.text.trim() }
      ])
      setSent(0)
      setSendError(null)
    }
    setDraft(sessionKey, undefined)
  }
  const remove = (r: Remark) => {
    focusPlaceRef.current = placeKey(r)
    setRemarks(sessionKey, (list) => list.filter((x) => x.id !== r.id))
  }

  const notes = (index: number) =>
    placesOf(index).map((place) => {
      const key = placeKey(place)
      return [
        ...(under.get(key) ?? []).map((r) => (
          <RemarkNote key={r.id} remark={r} old={isOld(r, place.code)} onRemove={() => remove(r)} />
        )),
        key === draftKey && draft ? (
          <RemarkForm
            key={`draft${key}`}
            draft={draft}
            onChange={(text) => setDraft(sessionKey, { ...draft, text })}
            onAdd={() => closeDraft(true)}
            onCancel={() => closeDraft(false)}
          />
        ) : null
      ]
    })

  const sendRemarks = async () => {
    const list = remarks
    setSending(true)
    setSendError(null)
    try {
      // What the files hold now, not when they were drawn
      const rows = new Map<string, UnifiedRow[]>()
      for (const path of new Set(list.map((r) => r.path))) {
        rows.set(path, buildDiffRows(await loadDiff(folder, path)).unified)
      }
      const text = remarkText(list, (r) => codeNow(rows.get(r.path) ?? [], r))
      if (!target.onSend) {
        await navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
        return
      }
      const problem = await target.onSend(text)
      if (problem) {
        setSendError(problem)
        return
      }
      const ids = new Set(list.map((r) => r.id))
      setRemarks(sessionKey, (now) => now.filter((r) => !ids.has(r.id)))
      setSent(list.length)
    } catch {
      setSendError(
        target.onSend
          ? 'The remarks could not be sent. Try again.'
          : 'Could not copy to clipboard. Try again.'
      )
    } finally {
      setSending(false)
    }
  }

  // Remarks without a line to stand under: it is gone, or its file has no changes any more
  const files = result?.kind === 'ok' ? result.files : []
  const homeless = remarks.filter((r) =>
    r.path === patch.path ? codeNow(unified, r) === null : result && !files.some((f) => f.path === r.path)
  )
  const foot = (
    <>
      {homeless.length > 0 ? (
        <div className="remark-homeless">
          {homeless.map((r) => (
            <RemarkNote key={r.id} remark={r} old where onRemove={() => remove(r)} />
          ))}
        </div>
      ) : null}
      <RemarkFoot
        count={remarks.length}
        sent={sent}
        name={target.name}
        copies={!target.onSend}
        copied={copied}
        busy={Boolean(target.busy)}
        sending={sending}
        error={sendError}
        onSend={() => void sendRemarks()}
        onShow={target.onShow}
      />
    </>
  )
  const instead = (content: ReactNode) =>
    remarks.length > 0 ? (
      <div className="diff-pane">
        {content}
        {foot}
      </div>
    ) : (
      content
    )

  if (!result) {
    return (
      <div className="empty-state">
        <p className="empty-state-text">Checking changes...</p>
      </div>
    )
  }

  if (result.kind === 'missing') {
    return instead(
      <div className="empty-state">
        <p className="empty-state-text">This folder no longer exists.</p>
      </div>
    )
  }

  if (result.kind === 'not-git') {
    return instead(
      <div className="empty-state">
        <p className="empty-state-text">
          This folder is not a Git repository, so there is no diff to show.
        </p>
      </div>
    )
  }

  if (result.kind === 'error') {
    return instead(
      <div className="empty-state" role="alert">
        <p className="empty-state-text">{result.message}</p>
        <Button kind="plain" onClick={() => void refresh()}>
          Try again
        </Button>
      </div>
    )
  }

  if (result.files.length === 0) {
    return instead(
      <div className="empty-state">
        <p className="empty-state-text">No changes in this folder.</p>
      </div>
    )
  }

  const drawRow = (index: number) => {
    const jump = changeCursor >= 0 && changeIndices[changeCursor] === index ? 'true' : undefined
    if (mode === 'unified') {
      const row = unified[index]
      if (row.kind === 'hunk') return <div className="diff-row diff-row-hunk mono">{row.text}</div>
      const place = unifiedPlace(row)
      return (
        <button
          type="button"
          className={`diff-row diff-row-${row.kind} mono`}
          aria-label={place ? `Line ${place.line}: ${row.text}` : row.text}
          data-jump={jump}
          data-place={place ? placeKey(place) : undefined}
          onClick={() => openDraft(place)}
        >
          <span className="diff-gutter tabular-nums">{row.oldLine ?? ''}</span>
          <span className="diff-gutter tabular-nums">{row.newLine ?? ''}</span>
          <span className="diff-sign">{row.kind === 'add' ? '+' : row.kind === 'delete' ? '-' : ' '}</span>
          <span className="diff-code">{renderSegments(row.text, row.wordDiff, row.kind)}</span>
        </button>
      )
    }

    const row = split[index]
    if (row.kind === 'hunk') return <div className="diff-row diff-row-hunk mono">{row.header}</div>
    const places = splitPlaces(row)
    return (
      <div className="diff-split-row mono" data-jump={jump}>
        {(['left', 'right'] as const).map((side) => {
          const cell = row[side]
          const place = places[side]
          return (
            <button
              key={side}
              type="button"
              className={`diff-split-cell diff-row-${cell?.type ?? 'empty'}`}
              data-place={place ? placeKey(place) : undefined}
              onClick={() => openDraft(place)}
            >
              <span className="diff-gutter tabular-nums">{cell?.line ?? ''}</span>
              <span className="diff-code">
                {cell ? renderSegments(cell.text, cell.wordDiff, cell.type) : ''}
              </span>
            </button>
          )
        })}
      </div>
    )
  }

  const sharedLabel = formatSharedBy(sharedWith)

  return (
    <div className="diff-pane">
      <div className="diff-toolbar">
        <div className="diff-toolbar-left">
          {sharedLabel ? <span className="diff-shared">{sharedLabel}</span> : null}
          {selectedFile ? (
            <span className="diff-active-file mono" title={selectedFile.path}>
              {selectedFile.path}
            </span>
          ) : null}
        </div>
        <div className="diff-mode-toggle" role="group" aria-label="Diff layout">
          <Button
            kind={mode === 'unified' ? 'main' : 'plain'}
            aria-pressed={mode === 'unified'}
            onClick={() => setMode('unified')}
          >
            Unified
          </Button>
          <Button
            kind={mode === 'split' ? 'main' : 'plain'}
            aria-pressed={mode === 'split'}
            onClick={() => setMode('split')}
          >
            Side by side
          </Button>
        </div>
      </div>

      <div className="diff-body">
        <FileList
          files={result.files}
          selectedPath={selectedPath}
          onSelect={setSelectedPath}
        />

        <div className="diff-viewer" ref={scrollRef}>
          {selectedFile && selectedFile.binary ? (
            <div className="empty-state">
              <p className="empty-state-text mono">{selectedFile.path}</p>
              <p className="empty-state-text">
                Binary file ({formatBytes(selectedFile.size)})
              </p>
            </div>
          ) : selectedFile && selectedFile.size > MAX_DIFF_BYTES ? (
            <div className="empty-state">
              <p className="empty-state-text mono">{selectedFile.path}</p>
              <p className="empty-state-text">
                File is larger than 2 MB ({formatBytes(selectedFile.size)})
              </p>
            </div>
          ) : rowCount === 0 ? (
            <div className="empty-state">
              <p className="empty-state-text">No text changes in this file.</p>
            </div>
          ) : (
            <div
              className="diff-virtual-inner"
              style={{ height: `${virtualizer.getTotalSize()}px` }}
            >
              {virtualizer.getVirtualItems().map((vRow) => (
                <div
                  key={vRow.key}
                  className="diff-line"
                  data-index={vRow.index}
                  ref={hasNotes(vRow.index) ? virtualizer.measureElement : undefined}
                  style={{ transform: `translateY(${vRow.start}px)` }}
                >
                  {drawRow(vRow.index)}
                  {notes(vRow.index)}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {foot}
    </div>
  )
}
