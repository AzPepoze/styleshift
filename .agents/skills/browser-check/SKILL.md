---
name: browser-check
description: Drive the built StyleShift extension in a real headless browser (Chromium or Firefox) - open the neutral test page, run app commands, click, eval, take screenshots, read console errors, and run the scenarios. Use when asked to see, test or verify a UI or behaviour change in the real browser.
---

# Browser check

Harness in `.agents/browser/`. Runs headless Chromium (`/usr/bin/chromium`) or Firefox (`/usr/bin/firefox`) with a fresh temporary profile, never the user's profile.

## Commands

Run from the repo root. Chromium is the default; `--firefox` picks Firefox. `--project <dir>` picks the built project (default `app`, built into `<dir>/out/`).

| Command                                                          | What it does                                                                     |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `bun .agents/browser/cli.ts start [--firefox] [--project <dir>]` | Start a session: browser on the test page, kept until `stop` (30 min idle limit) |
| `... stop [--firefox]`                                           | Stop the session, kill its browser, delete its profile                           |
| `... status [--firefox]`                                         | `live` or `not running`                                                          |
| `... open <url>` / `open page`                                   | Open a URL, or the neutral test page the session started with                    |
| `... eval "<js>"`                                                | Run JS in the page; `styleshift-` in the JS is replaced by the project prefix    |
| `... ext-eval "<js>"`                                            | Run JS in the extension background (Chromium wakes the worker first)             |
| `... click "<selector>"`                                         | Click the first element matching the selector (same prefix rule)                 |
| `... key <name>`                                                 | Press a key, e.g. `Escape`, `Enter`, `Tab`                                       |
| `... reload`                                                     | Reload the page                                                                  |
| `... screenshot <name>`                                          | PNG to `out/browser/<browser>-<name>.png`                                        |
| `... logs [--errors]`                                            | Console lines of the session; `--errors` keeps errors only                       |
| `... scenario <name\|all> [--firefox\|--both]`                   | Run scenarios on fresh browsers; `--both` runs Chromium and Firefox at once      |

Build first (`bun run build` for `app`, or `bun cli/main.ts build --project <dir>`). `scenario` builds the test project in `.agents/browser/project` itself.

Engine class names are built with the project id as prefix (`styleshift-` becomes `<id>-`), so write `styleshift-...` in selectors and JS.

## Scenarios

Defined in `.agents/browser/scenarios.ts`: `settings-open`, `setting-applies`, `settings-nav`, `themes`, `customize`, `tutorial`, `options-page`, `ui-isolated`, `host-untouched`. A scenario fails on any error line in the console.

`options-page` opens the settings page from the settings window, changes a value there, checks it is in extension storage, then reloads the normal page and checks it shows the value. The driver moves between tabs with `switchToTab(urlPart)`.

## Notes

- A session file lives in `out/browser/session-<browser>.json`. A session that died leaves the file behind; `status` shows it as not running and `stop` removes it.
- Firefox starts with `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1` (test profile only, set in `launch.ts`), so BiDi evaluates and captures on extension pages.
- The driver's `type(text)` sends real text input to the focused element (CDP `Input.insertText`, BiDi key actions).
- The test page is `.agents/browser/page/`, with host probe elements (`.cm-editor`, `.material-icons`, ...) for host-style checks.
