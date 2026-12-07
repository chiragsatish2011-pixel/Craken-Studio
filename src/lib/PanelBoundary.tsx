import { Component, type ReactNode } from 'react'

/**
 * Keeps one broken panel from taking the whole editor down. The rest of the
 * studio (canvas, layers, undo) keeps working; the panel offers a retry and
 * resets by itself when `resetKey` changes, e.g. when the selection moves.
 */
export class PanelBoundary extends Component<{ name: string; resetKey?: string; children: ReactNode }, { error: Error | null; key?: string }> {
  state: { error: Error | null; key?: string } = { error: null, key: this.props.resetKey }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  static getDerivedStateFromProps(props: { resetKey?: string }, state: { error: Error | null; key?: string }) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null
  }

  componentDidCatch(error: Error) {
    console.error(`[${this.props.name}]`, error)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="panel-error" role="alert">
        <b>{this.props.name} hit a problem.</b>
        <span>Your work is safe. Undo still works.</span>
        <button className="btn sm" onClick={() => this.setState({ error: null })}>
          Try again
        </button>
      </div>
    )
  }
}
