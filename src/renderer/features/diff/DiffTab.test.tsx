// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { DiffTab, type DiffTabProps } from './DiffTab'
import { useStore } from '../../state/store'
import type { ChangedFile, GitChangesResult } from '../../../shared/types'

const remarksOf = (o: Partial<DiffTabProps['remarks']> = {}): DiffTabProps['remarks'] => ({
  sessionKey: 's1',
  name: 'orders_api',
  onSend: async () => null,
  ...o
})

afterEach(() => {
  cleanup()
  useStore.setState({ remarks: {}, remarkDrafts: {} })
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
        remarks={remarksOf()}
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
        remarks={remarksOf()}
      />
    )
    expect(await screen.findByText('No changes in this folder.')).toBeInTheDocument()
  })

  it('shows shared folder header, switches unified/side-by-side, and hides >2MB/binary bodies', async () => {
    const files: ChangedFile[] = [
      { path: 'src/app.ts', status: 'changed', size: 120, binary: false },
      { path: 'assets/huge.dat', status: 'added', size: 3 * 1024 * 1024, binary: false },
      { path: 'assets/logo.png', status: 'added', size: 4096, binary: true }
    ]
    const loadChanges = vi.fn(async (): Promise<GitChangesResult> => ({ kind: 'ok', files }))
    const loadDiff = vi.fn(async (_folder: string, path: string) =>
      path === 'src/app.ts' ? sampleDiff : ''
    )

    render(
      <DiffTab
        folder="C:\\repo\\api"
        sharedWith={['api_work', 'ui_polish']}
        loadChanges={loadChanges}
        loadDiff={loadDiff}
        remarks={remarksOf()}
      />
    )

    expect(await screen.findByText('Shared by api_work and ui_polish')).toBeInTheDocument()
    const addedRow = await screen.findByRole('button', { name: /const b = 3/ })
    expect(addedRow).toBeInTheDocument()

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
        remarks={remarksOf()}
      />
    )

    expect(await screen.findByText('const line_0 = 0')).toBeInTheDocument()
    const renderedRows = container.querySelectorAll('.diff-row')
    expect(renderedRows.length).toBeGreaterThan(0)
    expect(renderedRows.length).toBeLessThan(100)
  })

  describe('remarks', () => {
    const files: ChangedFile[] = [
      { path: 'src/app.ts', status: 'changed', size: 120, binary: false },
      { path: 'src/b.ts', status: 'changed', size: 120, binary: false }
    ]
    const show = (o: Partial<DiffTabProps['remarks']> = {}, diff: () => string = () => sampleDiff, list = files) =>
      render(
        <DiffTab
          folder="C:\\repo"
          sharedWith={[]}
          loadChanges={async () => ({ kind: 'ok', files: list })}
          loadDiff={async () => diff()}
          remarks={remarksOf(o)}
        />
      )
    const write = async (line: RegExp, label: string, text: string) => {
      fireEvent.click(await screen.findByRole('button', { name: line }))
      const box = screen.getByLabelText(label)
      expect(box).toHaveFocus()
      fireEvent.change(box, { target: { value: text } })
      fireEvent.click(screen.getByRole('button', { name: 'Add remark' }))
    }
    const three = async () => {
      await write(/^Line 1: const a = 1/, 'Remark on line 1', 'first')
      await write(/^Line 2: const b = 2/, 'Remark on removed line 2', 'second')
      await write(/^Line 2: const b = 3/, 'Remark on line 2', 'third')
    }

    it('stay under their line until they are sent together, also when the tab was left', async () => {
      const onSend = vi.fn(async (_text: string): Promise<string | null> => null)
      const { unmount } = show({ onSend })
      expect(await screen.findByText('Select a line to write a remark')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Send to orders_api' })).toBeDisabled()
      await three()
      expect(screen.getByText('3 remarks, not sent yet')).toBeInTheDocument()
      expect(onSend).not.toHaveBeenCalled()
      unmount()

      show({ onSend })
      expect(await screen.findByText('second')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Send 3 remarks to orders_api' }))
      expect(await screen.findByText('3 remarks sent to orders_api in one message')).toBeInTheDocument()
      expect(onSend.mock.calls).toEqual([
        [
          'Please fix these 3 points: src/app.ts:1 `const a = 1` first | src/app.ts:2 (removed line) `const b = 2` second | src/app.ts:2 `const b = 3` third'
        ]
      ])
      expect(screen.queryByText('second')).toBeNull()
    })

    it('do not say in one session what was sent in another', async () => {
      const tab = (sessionKey: string, name: string) => (
        <DiffTab
          folder="C:\\repo"
          sharedWith={[]}
          loadChanges={async () => ({ kind: 'ok', files })}
          loadDiff={async () => sampleDiff}
          remarks={remarksOf({ sessionKey, name })}
        />
      )
      const { rerender } = render(tab('s1', 'orders_api'))
      await write(/^Line 1: /, 'Remark on line 1', 'first')
      fireEvent.click(screen.getByRole('button', { name: /^Send 1 remark/ }))
      expect(await screen.findByText('1 remark sent to orders_api in one message')).toBeInTheDocument()
      rerender(tab('s2', 'orders_web'))
      expect(await screen.findByText('Select a line to write a remark')).toBeInTheDocument()
      expect(screen.queryByText(/sent to/)).toBeNull()
    })

    it('are kept when sending fails, with the reason', async () => {
      show({ onSend: async () => 'Terminal is not running.' })
      await three()
      fireEvent.click(screen.getByRole('button', { name: /^Send 3 remarks/ }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Terminal is not running.')
      expect(screen.getByText('3 remarks, not sent yet')).toBeInTheDocument()
    })

    it('keep a text that was begun when the tab is left, and give the focus back to the line on Cancel', async () => {
      const { unmount } = show()
      fireEvent.click(await screen.findByRole('button', { name: /^Line 1: / }))
      fireEvent.change(screen.getByLabelText('Remark on line 1'), { target: { value: 'half a tho' } })
      unmount()
      show()
      expect(await screen.findByLabelText('Remark on line 1')).toHaveValue('half a tho')
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(screen.queryByLabelText('Remark on line 1')).toBeNull()
      expect(screen.getByRole('button', { name: /^Line 1: / })).toHaveFocus()
    })

    it('are not taken for a line of the file before, while the next one loads', async () => {
      let load = (_text: string) => {}
      render(
        <DiffTab
          folder="C:\\repo"
          sharedWith={[]}
          loadChanges={async () => ({ kind: 'ok', files })}
          loadDiff={(_folder, path) =>
            path === 'src/app.ts' ? Promise.resolve(sampleDiff) : new Promise<string>((done) => (load = done))
          }
          remarks={remarksOf()}
        />
      )
      const line = await screen.findByRole('button', { name: /^Line 1: / })
      fireEvent.click(screen.getByRole('button', { name: /src\/b\.ts/ }))
      fireEvent.click(line)
      expect(screen.queryByLabelText('Remark on line 1')).toBeNull()
      await act(async () => load(sampleDiff))
      fireEvent.click(screen.getByRole('button', { name: /^Line 1: / }))
      expect(screen.getByLabelText('Remark on line 1')).toBeInTheDocument()
    })

    it('are marked when the line has changed, and stay in sight when it is gone', async () => {
      const first = show()
      await three()
      first.unmount()
      const second = show({}, () => sampleDiff.replace('+const b = 3', '+const b = 30'))
      expect(await screen.findAllByText('About an older version of this line')).toHaveLength(1)
      second.unmount()

      show({}, () => sampleDiff, [files[1]]) // the file has no changes any more
      await waitFor(() => expect(screen.getAllByText('About an older version of this line')).toHaveLength(3))
      expect(screen.getByText('src/app.ts:1')).toBeInTheDocument()
      fireEvent.click(screen.getAllByRole('button', { name: 'Remove remark' })[0])
      expect(screen.getByText('2 remarks, not sent yet')).toBeInTheDocument()
    })

    it('are copied when there is no terminal to send them to', async () => {
      const writeText = vi.fn(async () => {})
      Object.assign(navigator, { clipboard: { writeText } })
      show({ onSend: undefined })
      await write(/^Line 1: /, 'Remark on line 1', 'first')
      fireEvent.click(screen.getByRole('button', { name: 'Copy 1 remark' }))
      expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument()
      expect(writeText).toHaveBeenCalledWith('Please fix this point: src/app.ts:1 `const a = 1` first')
    })

    it('wait while the agent works, because Enter could answer a question of its own', async () => {
      show({ busy: true })
      await write(/^Line 1: /, 'Remark on line 1', 'first')
      expect(screen.getByRole('button', { name: 'Send 1 remark to orders_api' })).toBeDisabled()
      expect(screen.getByText('1 remark, not sent yet. orders_api is working. You can send when its turn ends.')).toBeInTheDocument()
    })
  })
})
