/** Real API bindings for rotation and grants. */
import * as filesApi from '../api/files'
import * as api from '../api/restricted'
import { pins } from '../files/pins'
import type { GrantDeps } from './grant'
import type { RotateDeps } from './rotate'

export const rotateDeps: RotateDeps = {
  getFile: filesApi.getFile,
  getBlob: filesApi.getBlob,
  getPublicKeys: filesApi.getPublicKeys,
  rotate: api.rotateFile,
  pins,
}

export const grantDeps: GrantDeps = {
  getGrant: api.getGrant,
  getBlob: filesApi.getBlob,
  getPublicKeys: filesApi.getPublicKeys,
  pins,
}
