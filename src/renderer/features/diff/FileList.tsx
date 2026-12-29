import type { ChangedFile } from '../../../shared/types'

export interface FileListProps {
  files: ChangedFile[]
  selectedPath: string | null
  onSelect: (path: string) => void
}

function statusBadge(status: ChangedFile['status']): string {
  switch (status) {
    case 'added':
      return 'A'
    case 'new':
      return 'N'
    case 'deleted':
      return 'D'
    case 'renamed':
      return 'R'
    default:
      return 'M'
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function FileList({ files, selectedPath, onSelect }: FileListProps) {
  return (
    <aside className="diff-files" aria-label="Changed files">
      <ul className="diff-file-list">
        {files.map((file) => {
          const selected = file.path === selectedPath
          return (
            <li key={file.path}>
              <button
                type="button"
                className="diff-file-row"
                data-selected={selected ? 'true' : undefined}
                aria-current={selected ? 'true' : undefined}
                onClick={() => onSelect(file.path)}
                title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
              >
                <span className="diff-file-status mono" data-status={file.status}>
                  {statusBadge(file.status)}
                </span>
                <span className="diff-file-path mono">{file.path}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </aside>
  )
}
