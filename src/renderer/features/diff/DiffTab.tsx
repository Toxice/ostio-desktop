import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { parsePatchFiles } from '@pierre/diffs'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Button } from '../../ui/Button'
import { FileList, formatBytes } from './FileList'
import type { ChangedFile, GitChangesResult } from '../../../shared/types'

const MAX_DIFF_BYTES = 2 * 1024 * 1024
const ROW_HEIGHT = 20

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
  onInsertLine: (snippet: string) => void
}

export function DiffTab({
  folder,
  sharedWith,
  windowFocused = true,
  jumpSignal,
  loadChanges,
  loadDiff,
  onInsertLine
}: DiffTabProps) {
  const [result, setResult] = useState<GitChangesResult | null>(null)
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const [patch, setPatch] = useState('')
  const [mode, setMode] = useState<DiffMode>('unified')
  const [changeCursor, setChangeCursor] = useState(-1)
  const scrollRef = useRef<HTMLDivElement>(null)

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
      setPatch('')
      return
    }
    void loadDiff(folder, selectedFile.path).then((text) => {
      if (!cancelled) {
        setPatch(text)
        setChangeCursor(-1)
      }
    })
    return () => {
      cancelled = true
    }
  }, [folder, loadDiff, selectedFile])

  const { unified, split } = useMemo(() => buildDiffRows(patch), [patch])
  const rowCount = mode === 'unified' ? unified.length : split.length

  const virtualizer = useVirtualizer({
    count: rowCount,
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

  const handleLineClick = (lineNo: number | null, code: string) => {
    if (!selectedFile || lineNo === null) return
    onInsertLine(`${selectedFile.path}:${lineNo} ${code}`)
  }

  if (!result) {
    return (
      <div className="empty-state">
        <p className="empty-state-text">Checking changes...</p>
      </div>
    )
  }

  if (result.kind === 'missing') {
    return (
      <div className="empty-state">
        <p className="empty-state-text">This folder no longer exists.</p>
      </div>
    )
  }

  if (result.kind === 'not-git') {
    return (
      <div className="empty-state">
        <p className="empty-state-text">
          This folder is not a Git repository, so there is no diff to show.
        </p>
      </div>
    )
  }

  if (result.kind === 'error') {
    return (
      <div className="empty-state" role="alert">
        <p className="empty-state-text">{result.message}</p>
        <Button kind="plain" onClick={() => void refresh()}>
          Try again
        </Button>
      </div>
    )
  }

  if (result.files.length === 0) {
    return (
      <div className="empty-state">
        <p className="empty-state-text">No changes in this folder.</p>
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
              {virtualizer.getVirtualItems().map((vRow) => {
                const isActiveJump =
                  changeCursor >= 0 && changeIndices[changeCursor] === vRow.index

                if (mode === 'unified') {
                  const row = unified[vRow.index]
                  if (row.kind === 'hunk') {
                    return (
                      <div
                        key={vRow.key}
                        className="diff-row diff-row-hunk mono"
                        style={{ transform: `translateY(${vRow.start}px)` }}
                      >
                        {row.text}
                      </div>
                    )
                  }
                  const lineNo = row.newLine ?? row.oldLine
                  const prefix = row.kind === 'add' ? '+' : row.kind === 'delete' ? '-' : ' '
                  return (
                    <button
                      key={vRow.key}
                      type="button"
                      className={`diff-row diff-row-${row.kind} mono`}
                      aria-label={lineNo !== null ? `Line ${lineNo}: ${row.text}` : row.text}
                      data-jump={isActiveJump ? 'true' : undefined}
                      style={{ transform: `translateY(${vRow.start}px)` }}
                      onClick={() => handleLineClick(lineNo, row.text)}
                    >
                      <span className="diff-gutter tabular-nums">{row.oldLine ?? ''}</span>
                      <span className="diff-gutter tabular-nums">{row.newLine ?? ''}</span>
                      <span className="diff-sign">{prefix}</span>
                      <span className="diff-code">
                        {renderSegments(row.text, row.wordDiff, row.kind)}
                      </span>
                    </button>
                  )
                }

                const sRow = split[vRow.index]
                if (sRow.kind === 'hunk') {
                  return (
                    <div
                      key={vRow.key}
                      className="diff-row diff-row-hunk mono"
                      style={{ transform: `translateY(${vRow.start}px)` }}
                    >
                      {sRow.header}
                    </div>
                  )
                }
                return (
                  <div
                    key={vRow.key}
                    className="diff-split-row mono"
                    data-jump={isActiveJump ? 'true' : undefined}
                    style={{ transform: `translateY(${vRow.start}px)` }}
                  >
                    <button
                      type="button"
                      className={`diff-split-cell diff-row-${sRow.left?.type ?? 'empty'}`}
                      onClick={() =>
                        sRow.left && handleLineClick(sRow.left.line, sRow.left.text)
                      }
                    >
                      <span className="diff-gutter tabular-nums">{sRow.left?.line ?? ''}</span>
                      <span className="diff-code">
                        {sRow.left
                          ? renderSegments(sRow.left.text, sRow.left.wordDiff, sRow.left.type)
                          : ''}
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`diff-split-cell diff-row-${sRow.right?.type ?? 'empty'}`}
                      onClick={() =>
                        sRow.right && handleLineClick(sRow.right.line, sRow.right.text)
                      }
                    >
                      <span className="diff-gutter tabular-nums">{sRow.right?.line ?? ''}</span>
                      <span className="diff-code">
                        {sRow.right
                          ? renderSegments(sRow.right.text, sRow.right.wordDiff, sRow.right.type)
                          : ''}
                      </span>
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
