import { useEffect, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, GlassCard, Input, useToast } from '../../components'
import { ErrorNote } from '../../components/auth/Secrets'
import { getSettings, putSettings } from '../../api/account'
import { errorText } from '../../api/client'
import type { Classification, SettingsData } from '../../api/types'
import { useVault } from '../../vault/useVault'

export default function Settings() {
  const vault = useVault()
  const toast = useToast()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['settings'], queryFn: getSettings })
  const [form, setForm] = useState<SettingsData>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (data) setForm(data)
  }, [data])

  const set = (patch: SettingsData) => setForm((f) => ({ ...f, ...patch }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const saved = await putSettings({
        name: form.name,
        default_classification: form.default_classification ?? 'internal',
        default_link_expiry_days: form.default_link_expiry_days ?? 7,
        idle_lock_minutes: form.idle_lock_minutes ?? 15,
      })
      qc.setQueryData(['settings'], saved)
      if (vault.user) {
        const { name, ...settings } = saved
        vault.updateUser({ ...vault.user, name: name ?? vault.user.name, settings: { ...vault.user.settings, ...settings } })
      }
      toast('Settings saved', 'success')
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl">Settings</h1>
      <GlassCard className="p-6">
        <form onSubmit={submit} className="space-y-4">
          <ErrorNote message={error} />
          <Input label="Name" value={form.name ?? ''} maxLength={100} onChange={(e) => set({ name: e.target.value })} />
          <Input label="Email" value={vault.user?.email ?? ''} disabled />
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-ink">Default classification for new files</span>
            <select
              className="field"
              value={form.default_classification ?? 'internal'}
              onChange={(e) => set({ default_classification: e.target.value as Classification })}
            >
              <option value="public">Public</option>
              <option value="internal">Internal</option>
              <option value="confidential">Confidential</option>
            </select>
          </label>
          <Input
            label="Default share link expiry (days, 1-30)"
            type="number"
            min={1}
            max={30}
            value={form.default_link_expiry_days ?? 7}
            onChange={(e) => set({ default_link_expiry_days: Number(e.target.value) })}
          />
          <Input
            label="Lock the vault after this many idle minutes (1-15)"
            type="number"
            min={1}
            max={15}
            value={form.idle_lock_minutes ?? 15}
            onChange={(e) => set({ idle_lock_minutes: Number(e.target.value) })}
          />
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-ink">Theme</span>
            <select className="field" value="light" disabled>
              <option value="light">Light</option>
            </select>
          </label>
          <Button type="submit" loading={busy}>
            Save settings
          </Button>
        </form>
      </GlassCard>
    </div>
  )
}
