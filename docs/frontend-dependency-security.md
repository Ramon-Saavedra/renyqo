# Frontend dependency security

This document records direct dependency choices, `package.json` overrides, and
CI audit policy for the Next.js frontend. Versions and integrity hashes live in
`package-lock.json`; production runtime uses the standalone output from `npm run
build` (see `Dockerfile`).

## HTTP security headers

`next.config.ts` applies `Referrer-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Permissions-Policy`, and a staged `Content-Security-Policy` that allows Next.js inline script/style requirements, `connect-src` to the configured public API and WebSocket origin, and Cloudinary images. Deployable HTTPS production builds also emit `Strict-Transport-Security`. Synthetic E2E production builds and local development omit HSTS so loopback HTTP remains usable. `Permissions-Policy` allows `microphone=(self)` so provider AI listing voice capture (`getUserMedia` / `MediaRecorder`) works while other sensitive capabilities remain disabled.

The maintained smoke command is `node e2e/scripts/permissions-policy-voice-smoke.mjs`.
It reuses the E2E production-build fixture and checks real response headers,
client hydration, CSP, and `getUserMedia`/`MediaRecorder` with Chromium's fake
audio device. It also verifies track cleanup and rejection under a denying
Permissions-Policy; it never requires the physical microphone.

## Node.js and TypeScript toolchain

| Topic                | Policy                                                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js release line | 22 LTS only (no Node 23+ in CI or Docker).                                                                                                  |
| Pinned runtime       | **22.24.0** — `.nvmrc`, `package.json` `engines.node` (`>=22.24.0 <23`), GitHub Actions `node-version`, and `Dockerfile` base image digest. |
| `@types/node`        | Major **22** aligned with the runtime; upgrade with Node 22 image bumps.                                                                    |
| TypeScript           | `typescript@^5` in `devDependencies`; keep frontend and backend majors independent unless a framework requires a coordinated bump.          |
| Upgrades             | Bump `.nvmrc`, `engines`, CI, and Docker digest together; run `npm ci`, typecheck, build, and security gates before merge.                  |

## Direct dependencies (classification)

| Package                                            | Section                    | Role                                                                                                                                                                                                                                                                 |
| -------------------------------------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lucide-react`                                     | `dependencies`             | UI icons rendered in the app (not the unused `lucide` icon source package).                                                                                                                                                                                          |
| `socket.io-client`                                 | `dependencies`             | Applicant/provider realtime invalidation channel.                                                                                                                                                                                                                    |
| `next`, `react`, `react-dom`, `zod`, `react-icons` | `dependencies`             | Application runtime and validation.                                                                                                                                                                                                                                  |
| `@types/react`, `@types/react-dom`                 | `devDependencies`          | TypeScript compile-time only.                                                                                                                                                                                                                                        |
| `babel-plugin-react-compiler`                      | `devDependencies`          | Build-time React Compiler (`reactCompiler: true` in `next.config.ts`).                                                                                                                                                                                               |
| `postcss` (transitive)                             | Build                      | Via `@tailwindcss/postcss` in `postcss.config.mjs`; pinned by override.                                                                                                                                                                                              |
| `sharp`                                            | Transitive (override only) | Optional dependency of `next` for image optimization; not listed as a direct dependency. Override keeps patched versions aligned with `@img/sharp-*` binaries. Evaluate adding a direct `dependencies` entry only if standalone tracing omits `sharp` in production. |
| `ws`                                               | Transitive (override)      | Socket.IO engine and Vitest tooling; override enforces a patched release.                                                                                                                                                                                            |

Phase 03A removed the unused direct dependency `lucide`. Icon usage is exclusively through `lucide-react`.

## Overrides

Root `overrides` pin vulnerable or inconsistent transitive versions. Do not remove
an override without confirming that every lockfile copy is on a patched release
and that `npm audit` / `audit-dev-high.mjs` still pass.

| Override                | Rationale                                                                        |
| ----------------------- | -------------------------------------------------------------------------------- |
| `minimatch@11.0.12`     | ESLint / Vitest / glob-style tooling; minimatch advisories on older majors.      |
| `postcss@8.5.26`        | Consistent PostCSS across Next.js and Tailwind v4 toolchain.                     |
| `sharp@0.35.5`          | Image stack advisory alignment with Next optional `sharp` and platform packages. |
| `js-yaml@4.3.2`         | Parser advisories in dev tooling.                                                |
| `vite@>=8.3.5`          | Vitest bundler; security floor for dev test runs.                                |
| `@vitest/mocker@4.1.12` | Matches pinned Vitest major for compatible mocking.                              |
| `browserslist@4.28.8`   | Transitive browserslist updates from build tooling.                              |
| `cross-spawn@7.1.2`     | Windows batch injection advisory (critical); used by ESLint-related tooling.     |
| `ws@8.23.2`             | WebSocket advisory alignment for `socket.io-client` and test `socket.io`.        |

## Development audit allowlist

`.github/scripts/audit-dev-high.mjs` runs on full lockfile audits in CI. It allows
exactly one GHSA identifier that `npm audit` may still flag in the dev dependency
tree even though the advisory is no longer actionable:

- [GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm) —
  withdrawn GitHub advisory for transitive **`braces`** (micromatch / glob-style dev
  tooling such as ESLint and file matchers), not Vitest or Vite. GitHub withdrew it
  as not practically exploitable; npm may continue to surface it at high severity
  with no patched release. The allowlist avoids a false failing `audit-deps-dev`
  job until the audit database and lockfile resolution no longer report it. Revisit
  when `npm audit` stops listing this GHSA; do not treat it as an open production
  vulnerability.

Production PR checks use `npm audit --package-lock-only --omit=dev --audit-level=high`
(`audit-deps-prod`). Do not use `npm audit fix` or `npm audit fix --force` in
remediation; prefer compatible range updates, targeted lockfile changes, and
overrides with evidence.

## Validation commands

```sh
npm ci
npm run typecheck
npm run format:check
npm run lint
npm audit --package-lock-only --omit=dev --audit-level=high
node .github/scripts/audit-dev-high.mjs
npm run build
```

Docker and Trivy gates run in `.github/workflows/pr-validation.yml`; local
changes should pass the commands above before publication.
