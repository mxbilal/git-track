# Git Track

Git Track is a small desktop app for Mac and Windows. Choose the folder that holds your projects, and it shows how far the work in each one has travelled: from this computer, to dev, to staging, to production.

It only reads. It never commits, pushes, merges or deploys.

## Download

| Your computer | File |
|---|---|
| **Windows** 10 or 11 | [Git-Track-Windows.exe](https://github.com/mxbilal/git-track/releases/latest/download/Git-Track-Windows.exe) |
| **Mac** with an Apple chip (M1 or newer) | [Git-Track-Mac.dmg](https://github.com/mxbilal/git-track/releases/latest/download/Git-Track-Mac.dmg) |

You also need [Git](https://git-scm.com/downloads) on the computer. If you already use Git there, you have it.

**On Windows**

1. Open the downloaded `.exe`.
2. The app is not signed yet, so Windows may show "Windows protected your PC". Choose **More info**, then **Run anyway**.
3. Follow the installer, then open **Git Track** from the Start menu.

**On a Mac**

1. Open the `.dmg` and drag **Git Track** to **Applications**.
2. Open it from Applications. The app is not signed with an Apple certificate yet, so macOS stops it the first time. Open **System Settings → Privacy & Security**, scroll down and choose **Open Anyway**.

**Then, on both:** choose the folder that holds your projects. Closing the window does not quit Git Track: it stays in the menu bar (Mac) or beside the clock (Windows).

To update, download the new version and install it over the old one. Your settings stay.

## What it shows

- **All projects:** every project in one list or as cards, with its track, state, size, language, activity and last work. Filter by state, folder or language, and sort by any column.
- **Needs you:** work with no online copy, commits not pushed, files not committed, changes waiting too long for production, and projects that went quiet.
- **Going to production:** the new features and fixes on dev that users do not have yet, ready to copy as release notes. You choose the dev, staging and production branches for each project.
- **Check before release:** database changes, changed environment settings and packages, and hotfixes that never came back to dev.
- **On this computer:** unpushed branches, changed files, other worktrees and stashes.

Reminders come twice a day at times you choose. A project can be active, paused or finished, hidden, or silenced for a week.

## Good to know

- Online branches are as fresh as the last check. "Check online" runs `git fetch`, which updates Git's own copy of the online branches and nothing else.
- When only part of dev was released, Git still lists that part as waiting. Git Track marks a change "maybe live" when production mentions the same pull request, all of its tickets, or the same title.
- A branch that was squash-merged looks unpushed to Git. Git Track compares the work itself and leaves those branches out of the count.
- Merged is not always live. Git Track knows what is on the production branch, not whether the deploy worked.
- Sizes are counted in the background once a day, by looking at names and sizes only. "Packages and builds" are folders such as `node_modules` and `dist`, which tools can usually make again.
- Git must be installed.

## Work on it

```bash
npm install
npm run dev          # run it while changing it
npm test             # the Git reader and the reminder rules
npm run test:app     # clicks through the built app with throwaway projects
npm run package:mac  # makes release/0.2.1/Git-Track-…-mac-arm64.dmg
npm run package:win  # makes release/0.2.1/Git-Track-…-win-x64.exe
```

`node --import ./tests/real-hooks.mjs tests/real.ts <folder>` prints what the reader finds in real projects, without changing them.

| Folder | What is inside |
|---|---|
| `src/core` | Reads Git. `git.ts` holds the list of the only commands allowed |
| `src/shared` | Types, settings and release notes, used on both sides |
| `src/main` | Window, tray, reminders, saved settings |
| `src/renderer` | The screens |
