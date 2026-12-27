/** Public privacy policy (sitemap /privacy, GDPR). */
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { GlassCard } from '../../components'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg">{title}</h2>
      <div className="space-y-2 text-sm text-body">{children}</div>
    </section>
  )
}

export default function Privacy() {
  return (
    <section className="mx-auto max-w-4xl px-6 py-16">
      <GlassCard className="space-y-8 p-10">
        <div>
          <h1 className="mb-3 text-3xl">Privacy policy</h1>
          <p className="text-body">What we store, why, for how long, and your rights under the GDPR.</p>
        </div>
        <Section title="Who is responsible">
          <p>The data controller is the Amanah course team. Contact: [TEAM CONTACT].</p>
        </Section>
        <Section title="What we collect">
          <p>Your name and email, the IP address and browser user agent of each sign-in, a random device identifier, and security events (sign-ins, shares, downloads).</p>
          <p>Your files, file names and keys are encrypted in your browser before upload. We cannot read them and never receive your password.</p>
        </Section>
        <Section title="Why, and on what basis">
          <ul className="list-disc space-y-1 pl-5">
            <li>Running your account, storing and sharing your encrypted files: performance of a contract.</li>
            <li>Security logging, new-device alerts, abuse prevention: legitimate interest in keeping the service and your data safe.</li>
          </ul>
        </Section>
        <Section title="How long we keep it">
          <ul className="list-disc space-y-1 pl-5">
            <li>Audit log entries: 1 year.</li>
            <li>Files in Trash: 30 days, then deleted.</li>
            <li>Accounts that never finished sign-up: 24 hours.</li>
            <li>Expired or revoked share links: purged after 7 days.</li>
            <li>Everything else: until you delete your account.</li>
          </ul>
        </Section>
        <Section title="Your rights">
          <ul className="list-disc space-y-1 pl-5">
            <li>Access and portability: download everything, files decrypted, from Privacy &amp; Data.</li>
            <li>Rectification: change your name and preferences in Settings.</li>
            <li>Erasure: delete your account. We destroy your keys (crypto-shredding), so any remaining ciphertext, including in backups, can never be read.</li>
          </ul>
        </Section>
        <Section title="Cookies">
          <p>Only strictly necessary cookies: session, CSRF protection, device identifier and sign-in step. No tracking, no analytics, no advertising, no third-party scripts.</p>
        </Section>
        <p className="text-sm text-muted">
          See also{' '}
          <Link to="/security" className="text-primary underline">
            Security
          </Link>
          .
        </p>
      </GlassCard>
    </section>
  )
}
