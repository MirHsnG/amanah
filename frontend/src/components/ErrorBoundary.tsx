import { Component, type ErrorInfo, type ReactNode } from 'react'

interface State {
  failed: boolean
}

/**
 * Keeps one broken page from blanking the whole app. Shows a plain message
 * (never the error text, which could contain untrusted data) and a reload button.
 * Keys stay in memory, so a reload asks for the password again.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Page error', error.name, info.componentStack?.split('\n')[1]?.trim())
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children
    return (
      <div className="mx-auto max-w-lg p-10 text-center">
        <h1 className="text-2xl">Something went wrong on this page</h1>
        <p className="mt-2 text-body">Nothing was sent anywhere. Go back, or reload the page and unlock your vault again.</p>
        <div className="mt-6 flex justify-center gap-3">
          <button type="button" className="rounded-xl border px-4 py-2" onClick={() => this.setState({ failed: false })}>
            Try again
          </button>
          <button type="button" className="rounded-xl bg-primary px-4 py-2 text-white" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      </div>
    )
  }
}
