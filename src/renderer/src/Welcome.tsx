import { Button } from '@astryxdesign/core/Button'
import { FolderOpen } from 'lucide-react'

export function Welcome({ gitMissing }: { gitMissing: boolean }) {
  return (
    <div className="welcome">
      <div className="welcome-track" aria-hidden="true">
        <span className="board board-here">This computer</span>
        <span className="rail" />
        <span className="board">dev</span>
        <span className="rail" />
        <span className="board">production</span>
      </div>
      {gitMissing ? (
        <>
          <h1>Install Git first</h1>
          <p>Git Track reads your projects with Git, and it is not on this computer. Get it from git-scm.com, then come back.</p>
          <Button label="Look again" variant="primary" onClick={() => void window.gitTrack.refresh()} />
        </>
      ) : (
        <>
          <h1>See where every project has reached</h1>
          <p>Choose the folder that holds your projects. Every project inside it is added, and new ones appear by themselves.</p>
          <Button label="Choose a folder" variant="primary" size="lg" icon={<FolderOpen size={17} />} onClick={() => void window.gitTrack.chooseFolder()} />
          <p className="quiet">Git Track only looks. It never commits, pushes, merges or deploys.</p>
        </>
      )}
    </div>
  )
}
