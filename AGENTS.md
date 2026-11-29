# Release & Local Install Workflow

每一次的修改都进行发布，并且提交到 github 上

When releasing a new version of Hone:
1. Bump `version` in `package.json` and `package-lock.json`.
2. Add a concise bilingual (**English** + **中文**) section for `vX.Y.Z` at the top of `CHANGELOG.md`.
3. Run `npm run typecheck && npm run build`.
4. Commit, tag `vX.Y.Z`, and push both `main` and `vX.Y.Z` to trigger `.github/workflows/release.yml`.
5. Wait for the `vX.Y.Z` GitHub Release DMG asset to finish publishing, then run `npm run install:latest -- vX.Y.Z` (or `bash scripts/install-latest-mac.sh vX.Y.Z`) to download and install the new version into `/Applications/Hone.app` on this machine.

# Download and install
Every new release or new version of this app should be download and reinstall in this local machine.