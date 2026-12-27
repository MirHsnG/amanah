import { Pill, type PillTone } from './Pill'

export type Classification = 'public' | 'internal' | 'confidential' | 'restricted'

const meta: Record<Classification, { label: string; tone: PillTone }> = {
  public: { label: 'Public', tone: 'green' },
  internal: { label: 'Internal', tone: 'blue' },
  confidential: { label: 'Confidential', tone: 'amber' },
  restricted: { label: 'Restricted', tone: 'red' },
}

export function ClassificationBadge({ level }: { level: Classification }) {
  const m = meta[level]
  return <Pill tone={m.tone}>{m.label}</Pill>
}
