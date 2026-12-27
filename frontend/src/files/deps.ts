/** Real API bindings for the upload and download pipelines. */
import * as api from '../api/files'
import type { DownloadDeps } from './download'
import type { UploadDeps } from './upload'
import type { RenameDeps } from './rename'
import { pinsFor } from './pins'

export const uploadDeps: UploadDeps = { uploadFile: api.uploadFile, uploadVersion: api.uploadVersion, getFile: api.getFile }

/** Download bindings for the signed-in user (pins are per user). */
export function downloadDeps(userId: string): DownloadDeps {
  return {
    getBlob: api.getBlob,
    getPublicKeys: api.getPublicKeys,
    reportIntegrityFailure: (id, vid, reason) => api.reportIntegrityFailure(id, vid, reason),
    pins: pinsFor(userId),
  }
}

export function renameDeps(userId: string): RenameDeps {
  return { getFile: api.getFile, getBlob: api.getBlob, getPublicKeys: api.getPublicKeys, renameFile: api.renameFile, pins: pinsFor(userId) }
}
