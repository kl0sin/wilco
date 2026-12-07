#!/usr/bin/env bash
# Puts the public site (scripts/site.mjs) on the branch gh-pages as one new commit, built from the commit checked out here. It never pushes: publishing is a push made by hand.
#
# The first time:
#   1. Set the repository's address in REPO in scripts/site.mjs.
#   2. Run scripts/site-publish.sh from a clean tree on the commit to publish (usually main). It creates gh-pages with no history of its own, holding only the built site and .nojekyll, so GitHub does not run Jekyll over it.
#   3. git push origin gh-pages
#   4. On GitHub, Settings › Pages: Source "Deploy from a branch", branch gh-pages, folder / (root). The site is then at https://<owner>.github.io/wilco/; every link in it is relative, so the folder does not matter.
# Each later time: steps 2 and 3. A build that changes nothing makes no commit.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "$(git status --porcelain)" ]; then
  echo "site-publish: the tree has changes; commit or stash them, so the site is built from a commit." >&2
  exit 1
fi
SOURCE=$(git rev-parse --short HEAD)
node scripts/site.mjs

WORK=$(mktemp -d)
trap 'git worktree remove --force "$WORK" >/dev/null 2>&1 || true; rm -rf "$WORK"' EXIT
if git show-ref --verify --quiet refs/heads/gh-pages; then
  git worktree add --quiet "$WORK" gh-pages
else
  git worktree add --quiet --orphan -b gh-pages "$WORK"
fi
# The branch holds the build only: what an earlier build had and this one has not goes.
find "$WORK" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -R site/dist/. "$WORK"/
git -C "$WORK" add --all
if git -C "$WORK" diff --cached --quiet; then
  echo "site-publish: gh-pages already holds this build."
  exit 0
fi
git -C "$WORK" commit --quiet -m "Publish the site from $SOURCE"
echo "site-publish: gh-pages is at $(git rev-parse --short gh-pages). Push it with: git push origin gh-pages"
