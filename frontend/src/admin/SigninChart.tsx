/** 7-day sign-ins vs failed sign-ins, drawn with plain SVG (no chart library). */
export interface DayPoint {
  date: string
  success: number
  failed: number
}

const W = 560
const H = 220
const PAD = { left: 36, right: 12, top: 12, bottom: 32 }
const COLORS = { success: '#2F6BFF', failed: '#DC2626' }

export function SigninChart({ data }: { data: DayPoint[] }) {
  const max = Math.max(1, ...data.flatMap((d) => [d.success, d.failed]))
  const innerW = W - PAD.left - PAD.right
  const innerH = H - PAD.top - PAD.bottom
  const step = data.length ? innerW / data.length : innerW
  const bar = Math.min(18, step / 3)
  const y = (v: number) => PAD.top + innerH - (v / max) * innerH
  const ticks = [0, Math.round(max / 2), max]
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Sign-ins over the last 7 days">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="#E2E8F0" />
            <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="#64748B">
              {t}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = PAD.left + step * i + step / 2
          return (
            <g key={d.date}>
              <rect x={cx - bar - 1} y={y(d.success)} width={bar} height={y(0) - y(d.success)} rx={3} fill={COLORS.success}>
                <title>{`${d.date}: ${d.success} sign-ins`}</title>
              </rect>
              <rect x={cx + 1} y={y(d.failed)} width={bar} height={y(0) - y(d.failed)} rx={3} fill={COLORS.failed}>
                <title>{`${d.date}: ${d.failed} failed sign-ins`}</title>
              </rect>
              <text x={cx} y={H - PAD.bottom + 16} textAnchor="middle" fontSize="10" fill="#64748B">
                {d.date.slice(5)}
              </text>
            </g>
          )
        })}
        <text x={PAD.left + innerW / 2} y={H - 2} textAnchor="middle" fontSize="10" fill="#64748B">
          Date
        </text>
      </svg>
      <div className="mt-2 flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COLORS.success }} /> Sign-ins
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COLORS.failed }} /> Failed sign-ins
        </span>
      </div>
    </div>
  )
}
