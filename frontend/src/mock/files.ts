import type { Classification } from '../components/ClassificationBadge'
import type { VerifiedState } from '../components/VerifiedBadge'

/** Synthetic sample data for the P1 skeleton; replaced by real API data in P4. */
export interface MockAccess {
  user: string
  role: 'owner' | 'editor' | 'viewer'
}

export interface MockFile {
  id: string
  name: string
  mime: string
  size: number
  modified: string
  created: string
  owner: string
  classification: Classification
  sharedWith: string[]
  sha256: string
  signature: VerifiedState
  access: MockAccess[]
  folder?: boolean
}

export const mockFiles: MockFile[] = [
  {
    id: 'f1', name: 'Quarterly Report.pdf', mime: 'application/pdf', size: 2_457_600,
    modified: '2026-12-20T10:12:00Z', created: '2026-12-01T09:00:00Z', owner: 'alice@amanah.test',
    classification: 'confidential', sharedWith: ['bob@amanah.test', 'carol@amanah.test'],
    sha256: '9f2c4e1a7b3d5f60c8e2a9b1d4f7e3c6a0b5d8e1f2c3a4b5c6d7e8f9a0b1c2d3', signature: 'verified',
    access: [
      { user: 'alice@amanah.test', role: 'owner' },
      { user: 'bob@amanah.test', role: 'editor' },
      { user: 'carol@amanah.test', role: 'viewer' },
    ],
  },
  {
    id: 'f2', name: 'Design mockups', mime: 'inode/directory', size: 0, folder: true,
    modified: '2026-12-18T14:30:00Z', created: '2026-11-20T08:00:00Z', owner: 'alice@amanah.test',
    classification: 'internal', sharedWith: [], sha256: '-', signature: 'verified',
    access: [{ user: 'alice@amanah.test', role: 'owner' }],
  },
  {
    id: 'f3', name: 'team-photo.jpg', mime: 'image/jpeg', size: 845_000,
    modified: '2026-12-15T16:45:00Z', created: '2026-12-15T16:45:00Z', owner: 'alice@amanah.test',
    classification: 'public', sharedWith: ['dave@amanah.test'],
    sha256: '1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f809', signature: 'verified',
    access: [
      { user: 'alice@amanah.test', role: 'owner' },
      { user: 'dave@amanah.test', role: 'viewer' },
    ],
  },
  {
    id: 'f4', name: 'budget-2027.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size: 120_400,
    modified: '2026-12-10T11:00:00Z', created: '2026-12-02T11:00:00Z', owner: 'alice@amanah.test',
    classification: 'internal', sharedWith: ['bob@amanah.test'],
    sha256: 'c0ffee00deadbeef0123456789abcdef0123456789abcdef0123456789abcdef', signature: 'unverified',
    access: [
      { user: 'alice@amanah.test', role: 'owner' },
      { user: 'bob@amanah.test', role: 'editor' },
    ],
  },
  {
    id: 'f5', name: 'merger-terms.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 56_300,
    modified: '2026-12-08T09:20:00Z', created: '2026-12-08T09:20:00Z', owner: 'alice@amanah.test',
    classification: 'restricted', sharedWith: [],
    sha256: '7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f', signature: 'verified',
    access: [{ user: 'alice@amanah.test', role: 'owner' }],
  },
  {
    id: 'f6', name: 'source-backup.zip', mime: 'application/zip', size: 18_900_000,
    modified: '2026-11-29T19:05:00Z', created: '2026-11-29T19:05:00Z', owner: 'alice@amanah.test',
    classification: 'confidential', sharedWith: [],
    sha256: '0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c', signature: 'verified',
    access: [{ user: 'alice@amanah.test', role: 'owner' }],
  },
]
