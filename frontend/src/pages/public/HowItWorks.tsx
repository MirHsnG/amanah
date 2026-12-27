import { GlassCard } from '../../components'

export default function HowItWorks() {
  return (
    <section className="mx-auto max-w-4xl px-6 py-16">
      <GlassCard className="p-10">
        <h1 className="mb-3 text-3xl">How It Works</h1>
        <p className="text-body">A step-by-step visual of how your browser encrypts, signs and wraps keys before anything is uploaded.</p>
      </GlassCard>
    </section>
  )
}
