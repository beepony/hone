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

TMP_DIR="$(mktemp -d /tmp/hone-install.XXXXXX)"
MOUNT_DIR=""
cleanup() {
  if [[ -n "$MOUNT_DIR" && -d "$MOUNT_DIR" ]]; then
    hdiutil detach "$MOUNT_DIR" -quiet || true
  fi
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

echo "Downloading Hone ${TAG} (mac-${DMG_ARCH}) from GitHub Release..."
gh release download "$TAG" --pattern "*mac-${DMG_ARCH}.dmg" --dir "$TMP_DIR"

DMG_FILE="$(find "$TMP_DIR" -maxdepth 1 -name "*.dmg" | head -n 1)"
if [[ -z "$DMG_FILE" ]]; then
  echo "Error: No mac-${DMG_ARCH}.dmg found for ${TAG}." >&2
  exit 1
fi

echo "Mounting ${DMG_FILE}..."
MOUNT_DIR="$(hdiutil attach "$DMG_FILE" -nobrowse | awk -F'\t' '/\/Volumes\// {print $NF; exit}')"
if [[ -z "$MOUNT_DIR" || ! -d "${MOUNT_DIR}/Hone.app" ]]; then
  echo "Error: Failed to locate Hone.app in mounted DMG." >&2
  exit 1
fi

for APP_NAME in Hone Retouch; do
  if pgrep -x "$APP_NAME" >/dev/null 2>&1; then
    echo "Closing running ${APP_NAME}..."
    osascript -e "tell application \"${APP_NAME}\" to quit" >/dev/null 2>&1 || true
    sleep 1
    pkill -x "$APP_NAME" >/dev/null 2>&1 || true
  fi
done

echo "Installing to /Applications/Hone.app..."
rm -rf /Applications/Hone.app
ditto "${MOUNT_DIR}/Hone.app" /Applications/Hone.app
xattr -cr /Applications/Hone.app || true

SIGN_IDENTITY="${HONE_CODESIGN_IDENTITY:-Hone Local Sign}"
if security find-identity -p codesigning 2>/dev/null | grep -Fq "\"${SIGN_IDENTITY}\""; then
  echo "Re-signing /Applications/Hone.app with '${SIGN_IDENTITY}' to preserve macOS Accessibility permission..."
  codesign --force --deep --sign "${SIGN_IDENTITY}" /Applications/Hone.app
fi

if [[ -d /Applications/Retouch.app ]]; then
  echo "Removing legacy /Applications/Retouch.app..."
  rm -rf /Applications/Retouch.app
fi

echo "Launching Hone ${TAG}..."
open -a /Applications/Hone.app
echo "Installed Hone ${TAG} successfully."
