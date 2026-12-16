import { Component, type ReactNode } from 'react'

/** If anything crashes, show a calm message instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="grid min-h-screen place-items-center px-6 text-center">
        <div className="max-w-[460px]">
          <h1 className="text-[32px]">Something went wrong</h1>
          <p className="mt-3 opacity-80">Your saved briefs are safe in this browser. Reload the page to continue.</p>
          <button className="pill pill-fill mt-6" onClick={() => { window.location.hash = ''; window.location.reload() }}>
            Reload
          </button>
        </div>
      </div>
    )
  }
}