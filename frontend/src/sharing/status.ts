import type { PillTone } from '../components/Pill'
import type { LinkStatus } from '../api/sharing'

export const LINK_STATUS_TONE: Record<LinkStatus, PillTone> = { active: 'green', expired: 'gray', revoked: 'red', exhausted: 'amber' }
