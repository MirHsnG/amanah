import { Link } from 'react-router-dom'
import { GlassCard } from '../components'

export default function NotFound() {
  return (
    <section className="mx-auto max-w-xl px-6 py-24 text-center">
      <GlassCard className="p-10">
        <p className="text-sm font-semibold text-primary">404</p>
        <h1 className="my-3 text-3xl">Page not found</h1>
        <p className="mb-6 text-body">The page does not exist, or you do not have access to it.</p>
        <Link to="/" className="font-semibold text-primary hover:underline">
          Back to home
        </Link>
      </GlassCard>
    </section>
  )
}
