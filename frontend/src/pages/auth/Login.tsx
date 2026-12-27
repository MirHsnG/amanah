import { GlassCard } from '../../components'

export default function Login() {
  return (
    <section className="mx-auto max-w-4xl px-6 py-16">
      <GlassCard className="p-10">
        <h1 className="mb-3 text-3xl">Log in</h1>
        <p className="text-body">Password, then your 2FA code. Login arrives in P3.</p>
      </GlassCard>
    </section>
  )
}
