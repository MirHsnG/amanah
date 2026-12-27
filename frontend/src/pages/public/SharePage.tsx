import { GlassCard } from '../../components'

export default function SharePage() {
  return (
    <section className="mx-auto max-w-4xl px-6 py-16">
      <GlassCard className="p-10">
        <h1 className="mb-3 text-3xl">Shared file</h1>
        <p className="text-body">This page will download and decrypt a shared file in your browser. The key after # never reaches the server.</p>
      </GlassCard>
    </section>
  )
}
