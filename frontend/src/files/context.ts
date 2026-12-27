import { createContext, useContext } from 'react'
import type { FileRow, FileVersion } from '../api/files'
import type { DownloadResult } from './download'

export type UploadTarget = { kind: 'new'; folderId: string | null; files?: File[] } | { kind: 'version'; row: FileRow; name: string }

export interface FilesUi {
  /** Search text from the top bar, matched against decrypted names in the browser. */
  query: string
  setQuery(q: string): void
  /** Folder the My Files page is showing, so the top-bar Upload lands there. */
  currentFolder: string | null
  setCurrentFolder(id: string | null): void
  openUpload(target?: UploadTarget): void
  /**
   * Verify and decrypt, then save to disk unless `save` is false. Failures always
   * show the red modal; `quiet` only hides the success toast.
   */
  download(row: FileRow, version?: FileVersion, opts?: { save?: boolean; quiet?: boolean }): Promise<DownloadResult | null>
}

export const FilesUiContext = createContext<FilesUi | null>(null)

export function useFilesUi(): FilesUi {
  const ctx = useContext(FilesUiContext)
  if (!ctx) throw new Error('useFilesUi must be used inside FilesUiProvider')
  return ctx
}
