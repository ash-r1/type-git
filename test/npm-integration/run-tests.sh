#!/usr/bin/env bash
#
# npm Integration Tests
#
# This script verifies that the built package works correctly when installed
# via npm in ESM, CJS, and TypeScript environments.
#
# Usage:
#   ./test/npm-integration/run-tests.sh
#   pnpm test:npm-integration
#

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

log_info() {
  echo -e "${YELLOW}→${NC} $1"
}

log_success() {
  echo -e "${GREEN}✓${NC} $1"
}

log_error() {
  echo -e "${RED}✗${NC} $1"
}

cleanup() {
  log_info "Cleaning up..."
  rm -f "$ROOT_DIR"/*.tgz
  rm -rf "$SCRIPT_DIR/esm/node_modules"
  rm -rf "$SCRIPT_DIR/cjs/node_modules"
  rm -rf "$SCRIPT_DIR/typescript/node_modules"
  rm -f "$SCRIPT_DIR/esm/package-lock.json"
  rm -f "$SCRIPT_DIR/cjs/package-lock.json"
  rm -f "$SCRIPT_DIR/typescript/package-lock.json"
}

# Cleanup on exit
trap cleanup EXIT

echo ""
echo "========================================"
echo "  npm Integration Tests"
echo "========================================"
echo ""

cd "$ROOT_DIR"

# Step 1: Build the package
log_info "Building package..."
pnpm build
log_success "Package built"

# Entry points must stay thin: shared code belongs in chunks emitted once per
# format, not inlined into every entry bundle. The strict entry is the only
# importer of the generated command tables, so it alone may carry them.
# With splitting the main entry holds only its own functions (about 270 KB as CJS); without it,
# the shared chunk is inlined and the entry exceeds 500 KB. The limit sits between the two.
OVERSIZED_ENTRIES="$(find "$ROOT_DIR/dist" -path "$ROOT_DIR/dist/strict" -prune -o \( -name 'index.js' -o -name 'index.cjs' \) -size +384k -print)"
if [ -n "$OVERSIZED_ENTRIES" ]; then
  log_error "Entry bundles duplicate shared code (enable tsup splitting):"
  echo "$OVERSIZED_ENTRIES"
  exit 1
fi
log_success "Entry bundles share chunks"

# Step 2: Create tarball
log_info "Creating npm tarball..."
# npm 10.8.2's bundled pacote runs prepare even with --ignore-scripts.
# The pinned pnpm honors this setting; installation below still uses npm.
TARBALL="type-git-integration.tgz"
TARBALL_PATH="$ROOT_DIR/$TARBALL"
pnpm --config.ignore-scripts=true pack --out "$TARBALL_PATH" >/dev/null
log_success "Created $TARBALL"

# Step 3: Run ESM tests
echo ""
log_info "Running ESM integration tests..."
cd "$SCRIPT_DIR/esm"
npm install "$TARBALL_PATH" --silent --no-save --include=dev
node test.mjs
log_success "ESM tests passed"

# Step 4: Run CJS tests
echo ""
log_info "Running CJS integration tests..."
cd "$SCRIPT_DIR/cjs"
npm install "$TARBALL_PATH" --silent --no-save --include=dev
node test.cjs
log_success "CJS tests passed"

# Step 5: Run TypeScript type tests
echo ""
log_info "Running TypeScript type definition tests..."
cd "$SCRIPT_DIR/typescript"
npm install "$TARBALL_PATH" --silent --no-save --include=dev
# Each check runs with the lowest supported TypeScript (5.9, this package's devDependency) and
# with TypeScript 7, the repository's own compiler, already installed in the root.
TSC_LOWEST="$SCRIPT_DIR/typescript/node_modules/.bin/tsc"
TSC_7="$ROOT_DIR/node_modules/.bin/tsc"
for TSC in "$TSC_LOWEST" "$TSC_7"; do
  log_info "TypeScript $("$TSC" --version)"
  "$TSC" --noEmit
  # The same file under the stricter settings applications turn on, such as
  # exactOptionalPropertyTypes: correct calls must still compile there.
  "$TSC" --noEmit -p tsconfig.strictest.json
  # Explicit undefined options under exactOptionalPropertyTypes
  "$TSC" --noEmit -p tsconfig.exact-optional.json
  # The packaged declarations themselves, checked under the strictest settings (skipLibCheck
  # off). They use AbortSignal and AsyncDisposable, so this lib includes DOM and
  # ESNext.Disposable.
  "$TSC" --noEmit -p tsconfig.lib-check.json
done
log_success "TypeScript type definitions are valid, also under the strictest settings"

echo ""
echo "========================================"
echo -e "  ${GREEN}All npm integration tests passed!${NC}"
echo "========================================"
echo ""
