import '@fontsource-variable/overpass'
import '@astryxdesign/core/reset.css'
import '@astryxdesign/core/astryx.css'
import './styles.css'
import { Component, StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { GitTrackApi } from '../../shared/api'
import { App } from './App'

declare global {
  interface Window {
    gitTrack: GitTrackApi
  }
}

/** Without this, one failing part would leave an empty window. */
class SafetyNet extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="welcome">
        <h1>This page stopped working</h1>
        <p>Your projects are fine. Git Track only reads them.</p>
        <button type="button" onClick={() => location.reload()}>Open it again</button>
      </div>
    )
  }
}

document.documentElement.dataset.platform = navigator.userAgent.includes('Mac') ? 'mac' : 'other'
createRoot(document.getElementById('root')!).render(<StrictMode><SafetyNet><App /></SafetyNet></StrictMode>)
