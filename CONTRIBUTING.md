# Contributing to Singing Experience

Thank you for your interest in contributing! This project only accepts bug fixes.

## What Is Accepted

### Bug Fixes

If you've found a bug — broken behavior, a crash, incorrect pitch detection, UI glitches, accessibility issues — a fix is welcome.

## What Is Not Accepted

Anything that isn't a bug fix: new features, pages or game modes, enhancements to existing features, refactors, and redesigns. PRs like these will be closed — fork the project instead.

## Fork It!

Have an idea for a new feature, game, or a different take on the app? **Fork the project and build it there** — that's the encouraged path.

This project is licensed under [0BSD](LICENSE) — essentially "do what you want, but don't blame me." No permission, credit, or upstream approval is needed: fork it, change anything, ship it under your own name. Make it your own!

## Before You Submit

1. Open a [bug report](https://github.com/kunukn/singing-experience/issues/new/choose) first — this confirms it's a bug and avoids wasted effort on PRs that won't be merged.
2. Follow the existing code style and conventions (see `AGENTS.md` for details).
3. Use [Conventional Commits](https://www.conventionalcommits.org/) for your commit messages (usually `fix:`, plus `test:` for a regression test). A `commit-msg` hook runs commitlint and rejects messages that don't follow the format.
4. Run `npm run check` to verify your changes don't introduce errors. (Pre-commit auto-formats staged files and lints staged `src` files; pre-push runs `check` automatically. Lint allows zero warnings in both.)
5. Fill out the PR template completely.

## Development Setup

```sh
git clone https://github.com/kunukn/singing-experience.git
cd singing-experience
npm install
npm run dev
```

## Available Scripts

### Naming convention

When adding a new script to `package.json`, follow these rules so the list stays scannable:

- **Format**: `<group>:<action>` — colon-separated, lowercase, no camelCase, no kebab inside the name (`build:validate`, not `validateBuild` or `validate-build`).
- **Groups**: `dev`, `build`, `test`, `e2e`, `check`, `format`. Pick one — do not invent new groups without discussion.
- **Bare names** (no colon) are reserved for the canonical action of a group: `dev`, `build`, `preview`, `typecheck`, `lint`, `format`, `test`, `e2e`, `check`. Everything else must have a group prefix.
- **Action describes intent, not tooling.** Use `build:validate` (not `playwright:smoke`), `check:fix` (not `format-and-check`). The reader should understand the script without opening its body.
- **No duplicates / aliases.** If two scripts run the same command, delete one and update callers (CI, hooks, docs).
- **When you rename a script**, grep the repo for the old name — the husky hooks in [.husky/](.husky/), the GitHub workflow [.github/workflows/ci.yml](.github/workflows/ci.yml), and the docs ([AGENTS.md](AGENTS.md) and this file) all reference scripts by name.

### Scripts

- `npm run dev` — Start the development server on port 5555
- `npm run build` — Type-check and build for production
- `npm run build:pages` — Build the GitHub Pages mirror into `dist/` (subfolder base path, hash routing, noindex)
- `npm run build:preview` — Build then preview the production bundle locally
- `npm run build:validate` — Build then run a Playwright smoke test against the preview server
- `npm run preview` — Preview the production build locally (build first)
- `npm run typecheck` — Run TypeScript type checking with timing output
- `npm run lint` — Run linting with timing output
- `npm run lint:fix` — Run linting and auto-fix
- `npm run format` — Format files using Oxfmt
- `npm test` — Run tests once
- `npm run test:watch` — Run tests in watch mode
- `npm run test:ui` — Run tests with the Vitest UI
- `npm run e2e` — Run the Playwright end-to-end specs in `e2e/` (headless Chromium; starts Vite or reuses a running `npm run dev`). Not part of `check` or CI — run it when you change a flow a spec covers.
- `npm run e2e:pages` — Test the GitHub Pages build (`e2e/pages/`) in headless Chromium. Run `npm run build:pages` first; CI runs both before it deploys.
- `npm run e2e:ui` — Run the end-to-end specs in Playwright's UI mode
- `npm run check` — Run all pre-push checks (typecheck + lint + knip unused-file/dependency scan + tests + build + validate) in parallel. Pre-push runs this automatically; humans run it manually only when verifying before pushing.
- `npm run check:fix` — Format then run `check`. Intended for AI/agent workflows that bypass the husky hooks — agents should run this before handing control back. Humans normally don't need it: pre-commit auto-formats and lints staged files via lint-staged, and pre-push runs `check`.
- `npm run social-preview` — Regenerate `public/social-preview.png` (the 1280×640 link-share card) from the real Pitch Detector via Vite + headless Chromium. Run after visible changes to the Pitch Detector or the brand mark.

## License

By contributing, you agree that your contributions will be licensed under the [0BSD License](LICENSE).
