/** Real API bindings for rotation and grants (pins are per signed-in user). */
import * as filesApi from '../api/files'
import * as api from '../api/restricted'
import { pinsFor } from '../files/pins'
import type { GrantDeps } from './grant'
import type { RotateDeps } from './rotate'

export function rotateDeps(userId: string): RotateDeps {
  return {
    getFile: filesApi.getFile,
    getBlob: filesApi.getBlob,
    getPublicKeys: filesApi.getPublicKeys,
    rotate: api.rotateFile,
    pins: pinsFor(userId),
  }
}

export function grantDeps(userId: string): GrantDeps {
  return {
    getGrant: api.getGrant,
    getBlob: filesApi.getBlob,
    getPublicKeys: filesApi.getPublicKeys,
    reportIntegrityFailure: (id, vid, reason) => filesApi.reportIntegrityFailure(id, vid, reason),
    pins: pinsFor(userId),
  }
}
