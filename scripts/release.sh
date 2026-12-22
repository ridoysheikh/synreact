#!/usr/bin/env bash
# Usage: scripts/release.sh [patch|minor|major|x.y.z] [--dry-run] [--e2e] [--no-release] [--no-publish]
set -euo pipefail
cd "$(dirname "$0")/.."

die() { echo "release: $*" >&2; exit 1; }
step() { echo "==> $*"; }

# Whatever stops the script, a half-made release is not left behind.
stage=checks
notes=''
cleanup() {
  local status=$?
  [ -z "$notes" ] || rm -f "$notes"
  [ "$status" = 0 ] && return
  case $stage in
    files) git checkout -- package.json package-lock.json CHANGELOG.md 2>/dev/null || true; echo "release: failed. The files are restored." >&2 ;;
    committed) echo "release: nothing was pushed. Push by hand, or undo with: git tag -d v$version; git reset --hard HEAD~1" >&2 ;;
    github) echo "release: pushed, but the GitHub release failed. Run: gh release create v$version --notes-from-tag --latest" >&2 ;;
    npm) echo "release: pushed, but npm publish failed. Run: cd dist && npm publish --access public" >&2 ;;
  esac
}
trap cleanup EXIT

how=''; dry=0; e2e=0; github=1; publish=1
for arg in "$@"; do
  case "$arg" in
    --dry-run) dry=1 ;;
    --e2e) e2e=1 ;;
    --no-release) github=0 ;;
    --no-publish) publish=0 ;;
    -*) die "unknown option $arg" ;;
    *) [ -z "$how" ] || die "one version at a time"; how="$arg" ;;
  esac
done

for tool in git node npm; do command -v "$tool" >/dev/null || die "$tool is not installed"; done
[ "$github" = 0 ] || [ "$dry" = 1 ] || command -v gh >/dev/null || die "gh is not installed. Install it, or use --no-release"

step "Checking the repository"
branch=$(git branch --show-current)
[ "$branch" = main ] || die "release from main, not ${branch:-a detached head}"
[ -z "$(git status --porcelain)" ] || die "the working tree is not clean"
git remote get-url origin >/dev/null 2>&1 || die "there is no origin remote"
git fetch --quiet --tags origin || die "cannot reach origin"
if git rev-parse -q --verify refs/remotes/origin/main >/dev/null; then
  [ "$(git rev-list --count HEAD..origin/main)" = 0 ] || die "main is behind origin/main. Pull first"
fi
if [ "$publish" = 1 ]; then npm whoami >/dev/null 2>&1 || die "npm is not signed in. Run npm login, or use --no-publish"; fi
if [ "$github" = 1 ] && [ "$dry" = 0 ]; then gh auth status >/dev/null 2>&1 || die "gh is not signed in. Run gh auth login, or use --no-release"; fi

last=$(git describe --tags --abbrev=0 --match 'v[0-9]*' 2>/dev/null || true)
range="${last:+$last..}HEAD"
log() { git log --no-merges --format='%H%x1f%s%x1f%b%x1e' "$range"; }
[ -n "$(git rev-list --no-merges --max-count=1 "$range")" ] || die "no commits since ${last}"

step "Checking the commits since ${last:-the start}"
log | node scripts/changelog.ts check || die "fix those subjects first"

current=$(node -p "JSON.parse(fs.readFileSync('package.json', 'utf8')).version")
version=$(log | node scripts/changelog.ts next "$current" ${how:+"$how"}) || exit 1
date=$(date -u +%F)
git rev-parse -q --verify "refs/tags/v$version" >/dev/null && die "tag v$version already exists"
git ls-remote --exit-code --tags origin "v$version" >/dev/null 2>&1 && die "tag v$version already exists on origin"
name=$(node -p "JSON.parse(fs.readFileSync('package.json', 'utf8')).name")
if [ "$publish" = 1 ] && [ -n "$(npm view "$name@$version" version 2>/dev/null)" ]; then die "$name@$version is already on npm"; fi
echo "$current -> $version"

if [ "$dry" = 1 ]; then
  echo
  log | node scripts/changelog.ts section "$version" "$date"
  echo "Dry run: nothing was changed."
  exit 0
fi

step "Running the tests"
npm test
if [ "$e2e" = 1 ]; then
  for file in test/e2e/*.test.ts; do node --test --test-concurrency=1 "$file"; done
fi

stage=files

step "Making v$version"
npm version "$version" --no-git-tag-version >/dev/null
[ -f CHANGELOG.md ] || printf '# Changelog\n\nAll notable changes, newest first. Written by scripts/release.sh from the commits.\n\n' > CHANGELOG.md
log | node scripts/changelog.ts add CHANGELOG.md "$version" "$date"
npm run --silent package >/dev/null
[ "$(node -p "JSON.parse(fs.readFileSync('dist/package.json', 'utf8')).version")" = "$version" ] || die "the built package is not $version"

notes=$(mktemp)
log | node scripts/changelog.ts section "$version" "$date" | sed 1,2d > "$notes"
git add package.json package-lock.json CHANGELOG.md
git commit -q -m "chore: release $version"
stage=committed
# Signed when the signing key is set up.
if git config --get user.signingkey >/dev/null; then flag=-s; else flag=-a; fi
git tag "$flag" "v$version" -F "$notes"

step "Pushing main and v$version"
git push --atomic origin main "v$version"
stage=github
if [ "$github" = 1 ]; then
  step "Creating the GitHub release"
  gh release create "v$version" --title "v$version" --notes-file "$notes" --latest --verify-tag
fi
if [ "$publish" = 1 ]; then
  stage=npm
  step "Publishing $name@$version to npm"
  # npm asks for the second factor itself, so this is for a terminal.
  (cd dist && npm publish --access public)
fi
echo "Released v$version"
