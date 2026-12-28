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

Defined in `.agents/browser/scenarios.ts` (saves in `scenarios-saves.ts`, multi-extension in `scenarios-multi.ts`, app page in `scenarios-app.ts`, packs in `scenarios-packs.ts`): `settings-open`, `setting-applies`, `settings-nav`, `themes`, `customize`, `tutorial`, `options-page`, `ui-isolated`, `host-untouched`, `two-extensions`, `two-extensions-page`, `app-page`, `pack-runs`, `pack-restart`. A scenario fails on any error line in the console.

`pack-runs` installs the starter pack, runs it in the test page and checks its setting, its settings window and its storage key. `pack-restart` does the same with the extension background stopped first, then checks the setting is saved and a pack command still reaches the pack. The background stop is `driver.stopBackground()`, which only Chromium has; on Firefox `pack-restart` reports `SKIP` (a scenario throws `ScenarioSkipped` to skip itself, and the run prints it as skipped).

A scenario can set `builds`: a list of `{ project, id?, name? }`. Without `id` or `name` the project folder is built in place. With either, a copy outside the repo gets that change in its config, is built, and is deleted after the run. Each distinct entry is built once per run. The default is the test project. The first entry is the default extension; the plain steps (`ctx.command`, `ctx.evaluate`, `ctx.storage()`, `ctx.prefix`) use it.

`ctx.extension(id)` returns the context of another extension in the scenario (by project id). It has its own `prefix` (selector prefix), `storage()` (its stored settings as JSON), `command(name)` (its app command) and the same `evaluate`, `act` and `until` steps. Chromium loads every build with the browser; Firefox loads the first with web-ext and installs the others over BiDi.

Run a single scenario on both browsers at once with `scenario <name> --both`.

`options-page` opens the settings page from the settings window, changes a value there, checks it is in extension storage, then reloads the normal page and checks it shows the value. The driver moves between tabs with `switchToTab(urlPart)`.

## Notes

- A session file lives in `out/browser/session-<browser>.json`. A session that died leaves the file behind; `status` shows it as not running and `stop` removes it.
- Firefox starts with `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1` (test profile only, set in `launch.ts`), so BiDi evaluates and captures on extension pages.
- The driver's `type(text)` sends real text input to the focused element (CDP `Input.insertText`, BiDi key actions).
- The test page is `.agents/browser/page/`, with host probe elements (`.cm-editor`, `.material-icons`, ...) for host-style checks.
