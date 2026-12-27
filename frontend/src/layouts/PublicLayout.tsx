import { Link, Outlet } from 'react-router-dom'
import { Navbar } from '../components/Navbar'
import { Logo } from '../components/Logo'
import { Background } from './Background'

const footerCols = [
  {
    title: 'Product',
    links: [
      { to: '/#features', label: 'Features' },
      { to: '/how-it-works', label: 'How It Works' },
      { to: '/signup', label: 'Create account' },
    ],
  },
  {
    title: 'Learn',
    links: [
      { to: '/crypto-lab', label: 'Crypto Lab' },
      { to: '/security', label: 'Security' },
    ],
  },
  {
    title: 'Legal',
    links: [{ to: '/privacy', label: 'Privacy policy' }],
  },
]

export function PublicLayout() {
  return (
    <div className="relative flex min-h-screen flex-col">
      <Background />
      <Navbar />
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="bg-ink text-slate-400">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-12 md:grid-cols-4">
          <div className="space-y-3">
            <div className="rounded-xl bg-white/95 p-2 inline-block">
              <Logo />
            </div>
            <p className="text-sm">Zero-knowledge file sharing. The browser encrypts, the server only stores ciphertext.</p>
          </div>
          {footerCols.map((col) => (
            <div key={col.title}>
              <h4 className="mb-3 text-sm text-white">{col.title}</h4>
              <ul className="space-y-2 text-sm">
                {col.links.map((l) => (
                  <li key={l.label}>
                    {l.to.startsWith('/#') ? (
                      <a href={l.to} className="hover:text-white">
                        {l.label}
                      </a>
                    ) : (
                      <Link to={l.to} className="hover:text-white">
                        {l.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="border-t border-white/10 py-5 text-center text-xs">
          Information Security course project (BSCS) · Amanah
        </div>
      </footer>
    </div>
  )
}
