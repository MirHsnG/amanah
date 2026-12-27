/** Classification changes (FR-FILE-05, FR-APR-01). Restricted needs a Shamir split. */
import type { Classification } from '../components/ClassificationBadge'
import type { ApproverShare } from '../api/restricted'
import { ownerFileKey, splitForApprovers, type ApproverKey } from './shares'

export const LEVELS: { level: Classification; title: string; allows: string }[] = [
  { level: 'public', title: 'Public', allows: 'Anyone you share with or send a link to. Lowest sensitivity.' },
  { level: 'internal', title: 'Internal', allows: 'The default. Share with people and links as usual.' },
  { level: 'confidential', title: 'Confidential', allows: 'Sharing allowed; removing someone offers a key rotation.' },
  { level: 'restricted', title: 'Restricted', allows: 'No links, no direct shares. Others can open it once only after 2 of 3 approvers agree.' },
]

export interface ClassifyDeps {
  setClassification(fileId: string, c: Classification, approvers?: ApproverShare[]): Promise<unknown>
}

export async function applyClassification(
  fileId: string,
  level: Classification,
  ctx: { privEnc: CryptoKey; myWrappedKey: string; approvers?: ApproverKey[] },
  deps: ClassifyDeps,
): Promise<void> {
  if (level !== 'restricted') {
    await deps.setClassification(fileId, level)
    return
  }
  const key = await ownerFileKey(ctx.privEnc, ctx.myWrappedKey)
  try {
    const shares = await splitForApprovers(key, ctx.approvers ?? [])
    await deps.setClassification(fileId, level, shares)
  } finally {
    key.fill(0)
  }
}
