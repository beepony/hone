# Release & Local Install Workflow

When releasing a new version of Retouch:
1. Bump `version` in `package.json` and `package-lock.json`.
2. Add a concise bilingual (**English** + **中文**) section for `vX.Y.Z` at the top of `CHANGELOG.md`.
3. Run `npm run typecheck && npm run build`.
4. Commit, tag `vX.Y.Z`, and push both `main` and `vX.Y.Z` to trigger `.github/workflows/release.yml`.
5. Wait for the `vX.Y.Z` GitHub Release DMG asset to finish publishing, then run `npm run install:latest -- vX.Y.Z` (or `bash scripts/install-latest-mac.sh vX.Y.Z`) to download and install the new version into `/Applications/Retouch.app` on this machine.
