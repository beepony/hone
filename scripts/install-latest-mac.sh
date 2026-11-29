#!/usr/bin/env bash
set -euo pipefail

TAG="${1:-}"
ARCH="$(uname -m)"
if [[ "$ARCH" == "arm64" ]]; then
  DMG_ARCH="arm64"
else
  DMG_ARCH="x64"
fi

if [[ -z "$TAG" ]]; then
  TAG="$(gh release list --limit 1 --json tagName --jq '.[0].tagName')"
fi

if [[ -z "$TAG" ]]; then
  echo "Error: Could not resolve latest release tag." >&2
  exit 1
fi

TMP_DIR="$(mktemp -d /tmp/retouch-install.XXXXXX)"
MOUNT_DIR=""
cleanup() {
  if [[ -n "$MOUNT_DIR" && -d "$MOUNT_DIR" ]]; then
    hdiutil detach "$MOUNT_DIR" -quiet || true
  fi
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

echo "Downloading Retouch ${TAG} (mac-${DMG_ARCH}) from GitHub Release..."
gh release download "$TAG" --pattern "*mac-${DMG_ARCH}.dmg" --dir "$TMP_DIR"

DMG_FILE="$(find "$TMP_DIR" -maxdepth 1 -name "*.dmg" | head -n 1)"
if [[ -z "$DMG_FILE" ]]; then
  echo "Error: No mac-${DMG_ARCH}.dmg found for ${TAG}." >&2
  exit 1
fi

echo "Mounting ${DMG_FILE}..."
MOUNT_DIR="$(hdiutil attach "$DMG_FILE" -nobrowse | awk -F'\t' '/\/Volumes\// {print $NF; exit}')"
if [[ -z "$MOUNT_DIR" || ! -d "${MOUNT_DIR}/Retouch.app" ]]; then
  echo "Error: Failed to locate Retouch.app in mounted DMG." >&2
  exit 1
fi

if pgrep -x "Retouch" >/dev/null 2>&1; then
  echo "Closing running Retouch..."
  osascript -e 'tell application "Retouch" to quit' >/dev/null 2>&1 || true
  sleep 1
  pkill -x "Retouch" >/dev/null 2>&1 || true
fi

echo "Installing to /Applications/Retouch.app..."
rm -rf /Applications/Retouch.app
ditto "${MOUNT_DIR}/Retouch.app" /Applications/Retouch.app
xattr -cr /Applications/Retouch.app || true

echo "Launching Retouch ${TAG}..."
open -a /Applications/Retouch.app
echo "Installed Retouch ${TAG} successfully."
