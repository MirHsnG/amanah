import { useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Play, RotateCcw, Swords } from 'lucide-react'
import { labRestore, labState, type RawRows } from '../../api/admin'
import { errorText } from '../../api/client'
import { ATTACKS, runAttack, type Attack, type AttackResult } from '../../admin/attacks'
import { makeLabApi } from '../../admin/labApi'
import { Button, EmptyState, GlassCard, Spinner, useToast } from '../../components'
import { useVault } from '../../vault/useVault'

interface CardState {
  running: boolean
  lines: string[]
  result: AttackResult | null
}

const idle: CardState = { running: false, lines: [], result: null }

function cellText(v: unknown): string {
  if (v === null || v === undefined) return 'null'
  return typeof v === 'object' ? JSON.stringify(v) : String(v)
}

function RawTable({ t }: { t: RawRows }) {
  return (
    <div className="mt-2 overflow-x-auto">
      <p className="text-xs font-semibold text-ink">{t.table}</p>
      <table className="text-left font-mono text-[10px]">
        <thead>
          <tr>
            {t.columns.map((c) => (
              <th key={c} className="px-1 text-muted">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {t.rows.slice(0, 4).map((r, i) => (
            <tr key={i}>
              {t.columns.map((c) => (
                <td key={c} className="max-w-[8rem] truncate px-1">
                  {cellText(r[c])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function StatusPill({ blocked }: { blocked: boolean }) {
  return blocked ? (
    <span className="rounded-full bg-green-50 px-4 py-1.5 text-base font-bold text-success">Blocked ✓</span>
  ) : (
    <span className="rounded-full bg-red-50 px-4 py-1.5 text-base font-bold text-danger">Not blocked ✗</span>
  )
}

export default function AttackLab() {
  const { keys, user } = useVault()
  const toast = useToast()
  const state = useQuery({ queryKey: ['admin', 'lab'], queryFn: labState, retry: false })
  const [cards, setCards] = useState<Record<string, CardState>>({})
  const [busyAll, setBusyAll] = useState(false)
  const [summary, setSummary] = useState<string | null>(null)
  const [untrusted, setUntrusted] = useState('')
  const xssRef = useRef<HTMLDivElement>(null)

  const api = useMemo(() => {
    if (!keys || !user) return null
    // Renders the decrypted name as plain text, then checks the real DOM for an injected element.
    const renderUntrusted = async (text: string) => {
      setUntrusted(text)
      await new Promise((r) => setTimeout(r, 50))
      return xssRef.current?.querySelector('img[src="x"]') != null
    }
    return makeLabApi(keys, user.id, renderUntrusted)
  }, [keys, user])

  const patch = (id: string, p: Partial<CardState>) => setCards((c) => ({ ...c, [id]: { ...(c[id] ?? idle), ...p } }))

  const run = async (a: Attack): Promise<boolean> => {
    if (!api) return false
    patch(a.id, { running: true, lines: [], result: null })
    const res = await runAttack(a, api, (line) =>
      setCards((c) => ({ ...c, [a.id]: { ...(c[a.id] ?? idle), lines: [...(c[a.id]?.lines ?? []), line] } })),
    )
    patch(a.id, { running: false, result: res, lines: res.lines })
    return res.blocked
  }

  const runAll = async () => {
    setBusyAll(true)
    setSummary(null)
    const list = ATTACKS.filter((a) => !a.manualStep)
    let blocked = 0
    for (const a of list) if (await run(a)) blocked++
    setSummary(`${blocked} of ${list.length} attacks blocked`)
    setBusyAll(false)
  }

  const reset = async () => {
    try {
      await labRestore()
      setCards({})
      setSummary(null)
      setUntrusted('')
      toast('Lab restored', 'success')
      await state.refetch()
    } catch (err) {
      toast(errorText(err), 'error')
    }
  }

  if (state.isLoading) return <Spinner />
  if (state.error) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl">Attack Lab</h1>
        <GlassCard>
          <EmptyState
            icon={Swords}
            title="Attack Lab unavailable"
            description="Attack Lab is available only in demo mode (AMANAH_DEMO_MODE=true) with seeded demo data."
          />
        </GlassCard>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">Attack Lab</h1>
        <div className="flex items-center gap-3">
          {summary && <span className="rounded-full bg-primary-50 px-4 py-2 font-semibold text-primary">{summary}</span>}
          <Button variant="outline" icon={<RotateCcw className="h-4 w-4" />} onClick={reset}>
            Reset lab
          </Button>
          <Button loading={busyAll} icon={<Play className="h-4 w-4" />} onClick={runAll}>
            Run all
          </Button>
        </div>
      </div>
      <p className="text-sm text-body">
        Each card runs a real attack against this server. Run all skips the two attacks whose effect is seen by signing in as bob.
      </p>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {ATTACKS.map((a) => {
          const c = cards[a.id] ?? idle
          return (
            <GlassCard key={a.id} className="flex flex-col gap-3 p-5">
              <div>
                <h2 className="text-lg">{a.title}</h2>
                <p className="text-sm text-body">{a.what}</p>
              </div>
              <Button size="sm" className="self-start" loading={c.running} disabled={busyAll && !c.running} onClick={() => run(a)}>
                Run attack
              </Button>
              <div className="min-h-[4rem] flex-1 rounded-xl bg-slate-900 p-3 font-mono text-xs text-slate-100">
                {c.lines.length === 0 && <span className="text-slate-500">Waiting to run</span>}
                {c.lines.map((l, i) => (
                  <div key={i} className="break-all">
                    &gt; {l}
                  </div>
                ))}
              </div>
              {a.id === 'xss' && untrusted && (
                <div ref={xssRef} className="rounded-lg border border-slate-200 p-2 text-sm">
                  Rendered name: <span className="font-mono">{untrusted}</span>
                </div>
              )}
              {c.result?.tables?.map((t) => <RawTable key={t.table} t={t} />)}
              {c.result && a.id === 'insider' && <p className="text-xs italic text-muted">Only ciphertext, hashes and wrapped keys</p>}
              {c.result?.blocked && a.manualStep && <p className="text-sm font-medium text-amber-700">{a.manualStep}</p>}
              <p className="text-xs text-muted">
                <span className="font-semibold text-ink">Defence:</span> {a.defence}
              </p>
              {c.result && (
                <div>
                  <StatusPill blocked={c.result.blocked} />
                </div>
              )}
            </GlassCard>
          )
        })}
      </div>
    </div>
  )
}
