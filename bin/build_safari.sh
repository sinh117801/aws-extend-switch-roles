#!/bin/bash
#--
# build_safari.sh
#
# Wraps dist/safari in a macOS app with Apple's Safari Web Extension
# converter and builds it with Xcode. Run `npm run build` first, or use
# `npm run build:safari`, which runs both.
#
# Requires macOS with full Xcode (not only the Command Line Tools).
#
# Environment:
#   BUNDLE_ID          App bundle identifier (default: dev.local.aesr-safari).
#                      The extension gets "$BUNDLE_ID.Extension".
#   DEVELOPMENT_TEAM   Apple Developer team ID. When set, Xcode signs with
#                      that team. When empty, the app is signed to run
#                      locally only, and Safari needs
#                      Developer > Allow Unsigned Extensions.
#
# Output: dist/safari-app/AWS Extend Switch Roles.app
#--
set -euo pipefail

app_name="AWS Extend Switch Roles"
bundle_id="${BUNDLE_ID:-dev.local.aesr-safari}"
team="${DEVELOPMENT_TEAM:-}"
src=dist/safari
project_dir=dist/safari-xcode
derived=dist/safari-build
out=dist/safari-app

if [ ! -f "$src/manifest.json" ]; then
  echo "$src/manifest.json not found. Run 'npm run build' first." >&2
  exit 1
fi

if ! xcrun --find safari-web-extension-converter >/dev/null 2>&1; then
  echo "safari-web-extension-converter not found. Install Xcode and run:" >&2
  echo "  sudo xcode-select -s /Applications/Xcode.app/Contents/Developer" >&2
  exit 1
fi

version=$(node -p "require('./manifest.json').version")

rm -rf "$project_dir" "$derived" "$out"

xcrun safari-web-extension-converter "$src" \
  --project-location "$project_dir" \
  --app-name "$app_name" \
  --bundle-identifier "$bundle_id" \
  --macos-only --swift --copy-resources \
  --no-open --no-prompt --force

# The converter can give the containing app a bundle identifier derived from
# the app name instead of --bundle-identifier, which breaks the build
# ("Embedded binary's bundle identifier is not prefixed with the parent app's").
# Set every non-extension PRODUCT_BUNDLE_IDENTIFIER to $bundle_id.
# Xcode 27 writes project.xcproj; earlier versions write project.pbxproj.
for proj in "$project_dir/$app_name/$app_name.xcodeproj/project.xcproj" \
            "$project_dir/$app_name/$app_name.xcodeproj/project.pbxproj"; do
  [ -f "$proj" ] || continue
  BUNDLE_ID="$bundle_id" perl -pi -e \
    's/(PRODUCT_BUNDLE_IDENTIFIER"?\s*[:=]\s*"?)(?![^";,\s]*\.Extension\b)[^";,\s]+/$1$ENV{BUNDLE_ID}/' \
    "$proj"
done

if [ -n "$team" ]; then
  signing=(DEVELOPMENT_TEAM="$team" CODE_SIGN_STYLE=Automatic)
else
  signing=(CODE_SIGN_IDENTITY="-" CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM="")
fi

xcodebuild \
  -project "$project_dir/$app_name/$app_name.xcodeproj" \
  -scheme "$app_name" \
  -configuration Release \
  -derivedDataPath "$derived" \
  MARKETING_VERSION="$version" \
  CURRENT_PROJECT_VERSION="$version" \
  "${signing[@]}" \
  build

mkdir -p "$out"
ditto "$derived/Build/Products/Release/$app_name.app" "$out/$app_name.app"
echo "safari build done: $out/$app_name.app"
