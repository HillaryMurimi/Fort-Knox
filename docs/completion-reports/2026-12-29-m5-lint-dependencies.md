# M5 development dependency remediation

Prepared 2026-12-29 17:48 (Africa/Nairobi). Local and hosted verification complete.

## Delivery evidence

Verified remote main at [`7b9a1c579f877b2717ce628509fc1eac8cad1cdb`](https://github.com/HillaryMurimi/Fort-Knox/commit/7b9a1c579f877b2717ce628509fc1eac8cad1cdb) on 2026-12-29 17:57 (Africa/Nairobi). [Quality 52545173416](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52545173416) passed on this exact implementation SHA. Both clean `npm ci` installs and lint steps succeeded on Node 22.

- [backend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52545173416/job/162572896522) passed 632 unit tests, 520 E2E tests, the production build and static release certification.
- [frontend](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52545173416/job/162572896686) passed 357 tests, the production build, status checks and both browser journeys. The sales run recorded zero console errors.
- [coolify-images](https://github.com/HillaryMurimi/Fort-Knox/actions/runs/52545173416/job/162572895931) passed image builds and synthetic smoke tests without deployment.

## Result

After the referral baseline increment, npm reported nine moderate backend entries and seven frontend entries. Both dependency trees resolved minimatch 10.2.6 through lint tooling. These counts included dependent packages for two advisories, [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) and [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4).

The affected paths now resolve minimatch 11.0.30. Backend ESLint moved from 10.10.0 to 10.17.0. Both workspaces moved TypeScript ESLint from 8.70.1 to 8.79.0. Frontend ESLint stayed at 9.39.5. The separate frontend minimatch 3.1.5 and 5.1.9 paths stayed unchanged.

The update used `npm --prefix apps/backend update eslint typescript-eslint` and `npm --prefix apps/frontend update typescript-eslint` with install scripts, automatic auditing and funding output disabled. Audits ran separately. No changes to manifest ranges, dependency overrides, lint rules or tests.

## Validation

- Compared lockfile package entries against `28810c3e6aa5de28380d555993290d61121435fa`. All 22 backend and 16 frontend changed paths, including additions and removals, were development-only. Production entries were identical.
- `npm ls minimatch typescript-eslint --depth=4` and `npm ci --dry-run --offline --ignore-scripts --no-audit --no-fund` passed in both workspaces.
- `npm audit --audit-level=moderate` passed in each workspace with both `--include=dev` and `--omit=dev`. All four reports returned zero findings.
- Both workspaces passed `npm run typecheck`, `npm run lint` and `npm run build`. The 810 backend and 27 frontend warnings matched the previous run by file, line, rule and message. Four backend column locations changed. No lint errors.
- Backend `npm test` passed 632 tests with 513 gated skips. `npm run test:e2e` passed all 520 tests across 23 files with transactions enabled. `npm run certify:release` returned CERTIFIED_STATIC.
- Frontend `npm test` passed 357 tests. `npm run verify:status-system` passed 66 tests and 12 responsive cases across both themes.
- `npm run verify:platform-business` passed the desktop and mobile administrator journeys. `npm run verify:sales-demo` passed 14 journey groups including keyboard checks with zero console errors.

## Files and operational impact

Added `docs/completion-reports/2026-12-29-m5-lint-dependencies.md`. Modified the following files. No files deleted.

- `apps/backend/package-lock.json`
- `apps/frontend/package-lock.json`
- `docs/AI_REVENUE_GROWTH_ROADMAP.md`
- `docs/TESTING_STRATEGY.md`
- `docs/CODEX_EXECUTION_TRACKER.md`

No user-facing, API, schema, migration, index, environment, permission, approval or AI execution changes. Existing tests and package graph checks cover this tooling-only change. No staging or production deployment or live outbound communication. No owner intervention or credentials required.

## Next

Audit results reflect the registry at verification time. Existing lint warnings remain. M5 continues with approved experiment design, assignment and exposure evidence, per-arm sample requirements and final integration acceptance before M6 Coolify staging readiness.
