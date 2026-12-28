export const HELP_TEXT = `Usage: styleshift <command> [--project <dir>] [flags]

Commands:
  dev [--firefox]       Build, start the browser with web-ext, and rebuild when the project or StyleShift changes.
  build [--production]  Build the standalone extension for chromium and firefox into <project>/out.
  pack                  Write the pack file to <project>/out/pack/styleshift.pack.json.
  check                 In the StyleShift repo: prettier, eslint, svelte-check and tsc
                        (flags --prettier --eslint --svelte --tsc --fix; no flag runs all).
                        In a project: tsc, then build.
  release [--publish]   Production build, zips in <project>/out/release, and the pack file.
                        --publish force-pushes the pack file to branch styleshift-pack of the project's origin.
  types                 Regenerate types/index.d.ts (StyleShift repo only).

Options:
  --project <dir>       Project folder (default: the current folder).
  --help                Show this help.
`;
