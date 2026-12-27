/** Real API bindings for the upload and download pipelines. */
import * as api from '../api/files'
import type { DownloadDeps } from './download'
import type { UploadDeps } from './upload'
import { pins } from './pins'

export const uploadDeps: UploadDeps = { uploadFile: api.uploadFile, uploadVersion: api.uploadVersion }

export const downloadDeps: DownloadDeps = {
  getBlob: api.getBlob,
  getPublicKeys: api.getPublicKeys,
  reportIntegrityFailure: (id, vid, reason) => api.reportIntegrityFailure(id, vid, reason),
  pins,
}
