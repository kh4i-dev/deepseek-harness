import React from 'react'

interface PaneErrorBoundaryProps {
  boundaryId: string
  title?: string
  resetKey?: string | number | null
  children: React.ReactNode
}

interface PaneErrorBoundaryState {
  hasError: boolean
  message: string
}

// Fallback class avoids throwing in lightweight node:vm tests whose React stub omits Component.
const ComponentBase = (React.Component ?? class {}) as typeof React.Component<PaneErrorBoundaryProps, PaneErrorBoundaryState>

/**
 * Recoverable error boundary modeled after Orca's RecoverableRenderErrorBoundary.
 * Isolates failures to a single IDE surface and resets automatically when resetKey changes.
 */
export class PaneErrorBoundary extends ComponentBase {
  constructor(props: PaneErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false, message: '' }
  }

  static getDerivedStateFromError(error: unknown): PaneErrorBoundaryState {
    const message = error instanceof Error
      ? error.message
      : (typeof error === 'string' ? error : 'Unexpected pane rendering error')
    return { hasError: true, message }
  }

  componentDidUpdate(prevProps: PaneErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, message: '' })
    }
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, message: '' })
  }

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children
    }
    const { boundaryId, title } = this.props
    return (
      <div
        className="ax-pane-error-card"
        data-boundary-id={boundaryId}
        role="alert"
      >
        <div className="ax-pane-error-title">{title ?? 'Pane failed to render'}</div>
        <div className="ax-pane-error-msg">{this.state.message || 'An unexpected error occurred in this panel.'}</div>
        <button
          type="button"
          className="ax-pane-error-retry"
          onClick={this.handleRetry}
        >
          Retry
        </button>
      </div>
    )
  }
}
