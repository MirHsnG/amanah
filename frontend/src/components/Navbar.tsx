import { Link, NavLink } from 'react-router-dom'
import { Logo } from './Logo'

const links = [
  { to: '/#features', label: 'Features' },
  { to: '/how-it-works', label: 'How It Works' },
  { to: '/security', label: 'Security' },
  { to: '/crypto-lab', label: 'Crypto Lab' },
]

export function Navbar() {
  return (
    <header className="sticky top-4 z-30 mx-auto w-full max-w-6xl px-4">
      <nav className="glass flex items-center justify-between px-5 py-3">
        <Logo />
        <ul className="hidden items-center gap-7 text-sm font-medium md:flex">
          {links.map((l) => (
            <li key={l.to}>
              {l.to.startsWith('/#') ? (
                <a href={l.to} className="text-body hover:text-ink">
                  {l.label}
                </a>
              ) : (
                <NavLink to={l.to} className={({ isActive }) => (isActive ? 'text-primary' : 'text-body hover:text-ink')}>
                  {l.label}
                </NavLink>
              )}
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2">
          <Link to="/login" className="px-3 py-2 text-sm font-semibold text-primary hover:text-primary-600">
            Log In
          </Link>
          <Link
            to="/signup"
            className="rounded-xl border border-primary/40 bg-white px-4 py-2 text-sm font-semibold text-primary hover:bg-primary-50"
          >
            Sign Up
          </Link>
        </div>
      </nav>
    </header>
  )
}
