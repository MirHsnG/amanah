/**
 * Change a file's classification (FR-FILE-05). Restricted splits the file key
 * 2-of-3 over three verified approvers (FR-APR-01). If others still hold the
 * key, the server demands a rotation first, which we offer in place.
 */
import { useEffect, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Search, ShieldCheck } from 'lucide-react'
import { Button } from '../Button'
import { Input } from '../Input'
import { Modal } from '../Modal'
import { Pill } from '../Pill'
import { useToast } from '../Toast'
import type { Classification } from '../ClassificationBadge'
import type { FileRow, PublicKeys } from '../../api/files'
import { getFile } from '../../api/files'
import * as sharingApi from '../../api/sharing'
import { setClassification } from '../../api/restricted'
import { ApiError, errorText } from '../../api/client'
import { useVault } from '../../vault/useVault'
import { pinsFor, type PinCheck } from '../../files/pins'
import { checkRecipient } from '../../sharing/people'
import { applyClassification, LEVELS } from '../../restricted/classify'
import { rotateFileKey } from '../../restricted/rotate'
import { rotateDeps } from '../../restricted/deps'
import { cn } from '../../lib/cn'

interface Approver {
  email: string
  found: { keys: PublicKeys; fingerprint: string; pin: PinCheck } | null
  verified: boolean
  error: string
  looking: boolean
}

const blank = (): Approver => ({ email: '', found: null, verified: false, error: '', looking: false })

export function ClassificationModal({ row, name, onClose }: { row: FileRow | null; name: string; onClose: () => void }) {
  const { keys, user } = useVault()
  const toast = useToast()
  const qc = useQueryClient()
  const [level, setLevel] = useState<Classification>('internal')
  const [approvers, setApprovers] = useState<Approver[]>([blank(), blank(), blank()])
  const [busy, setBusy] = useState(false)
  const [needRotation, setNeedRotation] = useState(false)

  useEffect(() => {
    if (row) setLevel(row.classification)
    setApprovers([blank(), blank(), blank()])
    setNeedRotation(false)
  }, [row])

  const update = (i: number, patch: Partial<Approver>) => setApprovers((all) => all.map((a, j) => (j === i ? { ...a, ...patch } : a)))

  async function lookup(i: number, e: FormEvent) {
    e.preventDefault()
    const email = approvers[i].email.trim()
    update(i, { looking: true, error: '', found: null, verified: false })
    try {
      const pk = await sharingApi.lookupUser(email)
      if (!user) throw new Error('Sign in again.')
      if (pk.id === user.id) throw new Error('You cannot approve your own file.')
      if (approvers.some((a, j) => j !== i && a.found?.keys.id === pk.id)) throw new Error('Pick three different people.')
      update(i, { found: { keys: pk, ...(await checkRecipient(pk, pinsFor(user.id))) }, looking: false })
    } catch (err) {
      const msg = err instanceof ApiError && err.status === 404 ? 'No Amanah account uses this email.' : errorText(err)
      update(i, { error: msg, looking: false })
    }
  }

  const approversReady = approvers.every((a) => a.found && a.found.pin !== 'changed' && (a.found.pin === 'match' || a.verified))
  const canSave = level !== 'restricted' || approversReady

  async function save(current: FileRow) {
    if (!keys || !user) return
    const picked = approvers.map((a) => a.found!.keys)
    await applyClassification(
      current.id,
      level,
      { privEnc: keys.privEnc, myWrappedKey: current.my_wrapped_key, approvers: level === 'restricted' ? picked : undefined },
      { setClassification },
    )
    if (level === 'restricted') for (const a of approvers) if (a.found?.pin === 'new') pinsFor(user.id).pin(a.found.keys.id, a.found.fingerprint)
  }

  function done() {
    toast(`Classification set to ${LEVELS.find((l) => l.level === level)?.title}`, 'success')
    void qc.invalidateQueries({ queryKey: ['files'] })
    void qc.invalidateQueries({ queryKey: ['file', row?.id] })
    onClose()
  }

  async function submit() {
    if (!row) return
    setBusy(true)
    try {
      // Restricted splits the file key, so use a fresh wrapped copy (FR-SHR-07).
      await save(level === 'restricted' ? await getFile(row.id) : row)
      done()
    } catch (err) {
      if (err instanceof ApiError && err.code === 'rotation_required') setNeedRotation(true)
      else toast(errorText(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function rotateThenRetry() {
    if (!row || !keys || !user) return
    setBusy(true)
    try {
      await rotateFileKey({ fileId: row.id, me: user.id, keep: [], keys }, rotateDeps(user.id))
      // The rotation produced a new key, so the split must use the fresh wrapped copy.
      const fresh = await getFile(row.id)
      await save(fresh)
      done()
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={!!row}
      onClose={busy ? () => undefined : onClose}
      title={`Classification of "${name}"`}
      className="max-w-xl"
      footer={
        needRotation ? (
          <>
            <Button variant="ghost" onClick={() => setNeedRotation(false)} disabled={busy}>
              Back
            </Button>
            <Button variant="danger" loading={busy} onClick={() => void rotateThenRetry()}>
              Rotate key and remove everyone else
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button loading={busy} disabled={!canSave || level === row?.classification} onClick={() => void submit()}>
              Save
            </Button>
          </>
        )
      }
    >
      {needRotation ? (
        <div className="space-y-3 text-sm text-body">
          <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-amber-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            Other people or links still hold this file&apos;s key. A Restricted file must start from a key nobody else has.
          </p>
          <p>
            Your browser will re-encrypt every version under a new key, remove all direct shares and revoke all links. Then the new key is split between
            the three approvers.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2" role="radiogroup" aria-label="Classification">
            {LEVELS.map((l) => (
              <label
                key={l.level}
                className={cn('flex cursor-pointer gap-3 rounded-xl border p-3', level === l.level ? 'border-primary bg-primary-50' : 'border-slate-200')}
              >
                <input type="radio" name="classification" checked={level === l.level} onChange={() => setLevel(l.level)} className="mt-1" />
                <span>
                  <span className="block font-medium text-ink">{l.title}</span>
                  <span className="block text-sm text-body">{l.allows}</span>
                </span>
              </label>
            ))}
          </div>

          {level === 'restricted' && (
            <div className="space-y-3">
              <p className="text-sm text-body">Pick three approvers. Any two of them together can approve a one-time download; one alone cannot.</p>
              {approvers.map((a, i) => (
                <div key={i} className="space-y-2 rounded-xl border border-slate-200 p-3">
                  <form onSubmit={(e) => void lookup(i, e)} className="flex items-end gap-2">
                    <Input
                      className="flex-1"
                      label={`Approver ${i + 1}`}
                      type="email"
                      icon={Search}
                      placeholder="name@amanah.test"
                      value={a.email}
                      onChange={(e) => update(i, { email: e.target.value, found: null, verified: false })}
                      error={a.error || undefined}
                    />
                    <Button type="submit" variant="outline" loading={a.looking} disabled={!a.email.trim()}>
                      Find
                    </Button>
                  </form>
                  {a.found && (
                    <div className="text-sm">
                      <p className="font-medium text-ink">{a.found.keys.name}</p>
                      <p className="break-words font-mono text-xs text-ink">{a.found.fingerprint}</p>
                      {a.found.pin === 'changed' ? (
                        <p className="mt-1 text-danger">This person&apos;s keys changed since you verified them. Pick someone else or verify in person.</p>
                      ) : a.found.pin === 'match' ? (
                        <Pill tone="green" className="mt-1">
                          <ShieldCheck className="h-3.5 w-3.5" /> Verified before
                        </Pill>
                      ) : (
                        <label className="mt-1 flex items-center gap-2 text-ink">
                          <input type="checkbox" checked={a.verified} onChange={(e) => update(i, { verified: e.target.checked })} />I verified this
                          fingerprint
                        </label>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
