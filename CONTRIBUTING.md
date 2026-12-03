# Contributing to Colspan

Thank you for your interest in contributing to Colspan. Bug reports, email-client compatibility fixes, tests, documentation improvements, and integration examples are all welcome.

For substantial changes — especially anything affecting the `TemplateExportV1` JSON contract, `Block -> Row -> Cell -> Atom` structure, or the `?embed=1` `postMessage` protocol — please open a GitHub Issue or start a discussion in [GitHub Discussions](https://github.com/colspan-dev/colspan/discussions) before writing a large PR.

## Local Setup

Requirements: Node.js 22+ and `pnpm` 10+.

```sh
pnpm install
pnpm dev
```

## Checks Before Opening a PR

Run all checks from the repository root:

```sh
pnpm lint    # vue-tsc --noEmit && eslint .
pnpm test    # Vitest unit tests
pnpm build   # Production static build check
```

## Commit Style

Commit messages are checked with `commitlint` and follow Conventional Commits:

`feat`, `fix`, `docs`, `refactor`, `test`, `ci`, `chore`, `build`, `style`, `types`, `polish`, `revert`.

Examples:

- `fix(email): preserve button padding in Outlook Classic`
- `docs(readme): clarify embed postMessage response format`

## Licensing

By submitting a contribution, you agree that your work will be licensed under **AGPL-3.0** (`LICENSE`), subject to the attribution notice in `NOTICE`.
