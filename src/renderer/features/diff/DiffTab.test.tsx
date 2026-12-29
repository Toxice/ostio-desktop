// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { DiffTab } from './DiffTab'
import type { ChangedFile, GitChangesResult } from '../../../shared/types'

afterEach(() => {
  cleanup()
})

const sampleDiff = `--- a/src/app.ts
+++ b/src/app.ts
@@ -1,3 +1,3 @@
 const a = 1
-const b = 2
+const b = 3
 const c = 4
`

describe('DiffTab', () => {
  it('shows exact empty and non-git messages', async () => {
    const { rerender } = render(
      <DiffTab
        folder="C:\\repo\\plain"
        sharedWith={[]}
        loadChanges={async () => ({ kind: 'not-git' })}
        loadDiff={async () => ''}
        onInsertLine={() => {}}
      />
    )
    expect(
      await screen.findByText('This folder is not a Git repository, so there is no diff to show.')
    ).toBeInTheDocument()

    rerender(
      <DiffTab
        folder="C:\\repo\\clean"
        sharedWith={[]}
        loadChanges={async () => ({ kind: 'ok', files: [] })}
        loadDiff={async () => ''}
        onInsertLine={() => {}}
      />
    )
    expect(await screen.findByText('No changes in this folder.')).toBeInTheDocument()
  })

  it('shows shared folder header, switches unified/side-by-side, hides >2MB/binary bodies, and inserts clicked line into composer', async () => {
    const files: ChangedFile[] = [
      { path: 'src/app.ts', status: 'changed', size: 120, binary: false },
      { path: 'assets/huge.dat', status: 'added', size: 3 * 1024 * 1024, binary: false },
      { path: 'assets/logo.png', status: 'added', size: 4096, binary: true }
    ]
    const loadChanges = vi.fn(async (): Promise<GitChangesResult> => ({ kind: 'ok', files }))
    const loadDiff = vi.fn(async (_folder: string, path: string) =>
      path === 'src/app.ts' ? sampleDiff : ''
    )
    const onInsertLine = vi.fn()

    render(
      <DiffTab
        folder="C:\\repo\\api"
        sharedWith={['api_work', 'ui_polish']}
        loadChanges={loadChanges}
        loadDiff={loadDiff}
        onInsertLine={onInsertLine}
      />
    )

    expect(await screen.findByText('Shared by api_work and ui_polish')).toBeInTheDocument()
    const addedRow = await screen.findByRole('button', { name: /const b = 3/ })
    expect(addedRow).toBeInTheDocument()

    // Click changed line -> inserts file, line, and code into composer
    fireEvent.click(addedRow)
    expect(onInsertLine).toHaveBeenCalledTimes(1)
    expect(onInsertLine.mock.calls[0][0]).toContain('src/app.ts:2')
    expect(onInsertLine.mock.calls[0][0]).toContain('const b = 3')

    // Switch to side-by-side
    const sideBtn = screen.getByRole('button', { name: 'Side by side' })
    fireEvent.click(sideBtn)
    expect(sideBtn).toHaveAttribute('aria-pressed', 'true')

    // Select >2MB file -> shows name and size only
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /assets\/huge\.dat/i }))
    })
    expect(screen.getByText(/3\.0 MB/)).toBeInTheDocument()

    // Select binary file -> shows name and size only
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /assets\/logo\.png/i }))
    })
    expect(screen.getByText(/Binary file/i)).toBeInTheDocument()
  })

  it('virtualizes a 20,000-line diff so only visible rows render in the DOM', async () => {
    const body = Array.from({ length: 20_000 }, (_, i) => `+const line_${i} = ${i}`).join('\n')
    const hugePatch = `--- /dev/null\n+++ b/big.ts\n@@ -0,0 +1,20000 @@\n${body}\n`
    const files: ChangedFile[] = [{ path: 'big.ts', status: 'new', size: 400_000, binary: false }]

    const { container } = render(
      <DiffTab
        folder="C:\\repo\\big"
        sharedWith={[]}
        loadChanges={async () => ({ kind: 'ok', files })}
        loadDiff={async () => hugePatch}
        onInsertLine={() => {}}
      />
    )

    expect(await screen.findByText('const line_0 = 0')).toBeInTheDocument()
    const renderedRows = container.querySelectorAll('.diff-row')
    expect(renderedRows.length).toBeGreaterThan(0)
    expect(renderedRows.length).toBeLessThan(100)
  })
})
