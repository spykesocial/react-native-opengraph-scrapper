# Security and build repair report

## Result

The project builds successfully. All three reported `glob` advisories are resolved in the manifest, lockfile, and installed dependency tree. Existing changes were inspected and retained, with targeted regression fixes and additional verification.

## Reported vulnerabilities

| Advisory | Required fixed version | Verified result |
| --- | --- | --- |
| Absolute `ignore` patterns bypassed when `root` contains a literal backslash on POSIX (`glob` >=14.0.0, <14.0.9) | 14.0.9 | 15.0.20 |
| `includeChildMatches:false` leaks children and suppresses siblings (`glob` >=10.4.0, <=15.0.4) | 15.0.5 | 15.0.20 |
| Literal path prefixes bypass `childrenIgnored()` (`glob` >=9.2.0, <15.0.14) | 15.0.14 | 15.0.20 |

- `package.json` directly declares `glob: "^15.0.14"` in `devDependencies`; its minimum declared version is **15.0.14**, satisfying all three acceptance criteria.
- The sole `glob` lockfile entry combines `glob@^10.4.5`, `glob@^13.0.6`, and `glob@^15.0.14`, and resolves **15.0.20** in `yarn.lock`. The installed `glob/package.json` also reports **15.0.20**.
- The blanket `glob` resolution was replaced with scoped resolutions: `**/mocha/glob` and `**/test-exclude/glob`, both `^15.0.14`.
- A semver check confirms that the resolved version is outside each vulnerable range, including prerelease evaluation.
- An independent dependency review confirmed that the scoped Yarn resolutions match their intended parents and found **no unintended resolved-version downgrades against `HEAD`**.

## Additional repairs

- Updated vulnerable transitive dependencies, including `domutils` 4.1.2, `parse5` 8.1.1, `css-what` 8.1.0, vulnerable `semver` copies, and Metro's `image-size`. The existing patched `ws` 7.5.16 resolution is preserved.
- Restored Cheerio's seven DOM type-guard exports without replacing the patched `domutils` implementation. The idempotent install hook `scripts/restore-domutils-adapter.mjs` is included in the published package.
- Fixed scraper option defaults, empty HTML input, missing/null options, image-height handling, response-body timeouts, charset/header handling, and URL/media edge cases. Added regression tests for these behaviors.
- Fixed two regressions found in review: undefined/empty duplicate headers no longer overwrite a valid `Content-Type`, and null/false `html` values no longer prevent URL scraping. Explicit empty HTML strings remain supported.
- Repaired fresh-install type checking and stale unit-test imports.
- Aligned CI and release workflows with the committed Yarn lockfile and Node 22/24 requirements. Replaced publishing's invalid Yarn 1 `yarn run build --if-present` invocation with `yarn run build`.
- Rebuilt the checked-in distribution files from the repaired source.

## Verification

| Check | Result |
| --- | --- |
| `bash .engine/agents/build.sh` | **BUILD PASS**, rerun after the final regression fixes; log `.engine/agents/out/build-1798758032.log` |
| `npm run typecheck` | **PASS**, source and test TypeScript configurations |
| Fresh `yarn install --frozen-lockfile --production=false`, typecheck, ESLint, and build | **PASS** from a clean copy of the current working tree, without regenerating the lockfile |
| `npm run eslint` | **PASS** |
| Type checking with Node 22.13.0 and 24.3.0 | **PASS**, both minimum supported Node versions |
| `npm test` | **PASS**: 252 unit, 108 integration, and 4 React Native compatibility tests; **364 passing**, **12 pre-existing pending** |
| Full test suite and audit after a fresh frozen install | **PASS**, zero vulnerabilities |
| `yarn audit --json` | **PASS**: 0 info, low, moderate, high, or critical vulnerabilities across 580 dependencies |
| Fresh `npm pack` and clean installed-package consumer | **PASS**: ESM and CommonJS imports, HTML parsing, null/false HTML URL-scraping behavior, patched DOM guards, and included install hook verified |
| Clean installed-package `npm audit --json` | **PASS**: 0 vulnerabilities |
| Independent source and dependency reviews, followed by confirmation of the repairs | **PASS**: both edge-input regressions and the publishing build invocation were fixed; no remaining material defect found in the reviewed changes |

The current-package consumer used explicit overrides for `domutils` 4.1.2, `parse5` 8.1.1, and `css-what` 8.1.0. These overrides were necessary to retain the patched DOM stack outside the repository; the package was not tested by disabling the install hook or excluding vulnerable dependencies.

## Notes

- Yarn still prints compatibility warnings for security resolutions that deliberately cross dependency major-version ranges. These warnings were not suppressed or addressed by disabling auditing; the build, tests, and audit pass.
- React Native compatibility was verified with the repository's mocked runtime tests, not on a physical device. The pending YouTube integration tests were already skipped before these repairs.
- Changes remain in the working tree; no commit, publish, deployment, or remote repository modification was performed.
