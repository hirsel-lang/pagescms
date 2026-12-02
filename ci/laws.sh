#!/bin/bash
# Checks every workspace member and runs the laws of each member that declares tests, against
# the Hirsel in $HIRSEL. `hirsel check` takes a package directory, not the workspace root.
set -euo pipefail

hirsel=${HIRSEL:-hirsel}
cd "$(dirname "$0")/.."
members=$(sed -n '/members:/,/]/p' hirsel.hcfg | grep -o '"[^"]*"' | tr -d '"')
echo "== fmt --check"
# The e2e/dev Places are not workspace members but are formatted the same way.
"$hirsel" fmt --check $members e2e/dev/repo e2e/dev/directory
for m in $members; do
    echo "== check $m"
    "$hirsel" check "$m" --locked
done
for m in $members; do
    if grep -q 'tests:' "$m/hirsel.hcfg"; then
        echo "== test $m"
        # Hirsel gap: building the laws member's tests needs more than the default 4 GiB
        # memory guard (HIRSEL_MEMORY_LIMIT; ~6.5 GiB resident at 32 jobs on 09ef229a)
        HIRSEL_MEMORY_LIMIT=${HIRSEL_MEMORY_LIMIT:-32G} "$hirsel" test "$m" --locked --test-timeout 300
    fi
done

# The M0 browser gate's dev Places (e2e/dev) build against copies of `iface` and `kernel/repo`,
# made here as e2e/harness/stack.ts makes them, so a kernel change that breaks them fails here.
dev=e2e/dev
for m in iface kernel/repo; do
    rm -rf "${dev:?}/$m"
    mkdir -p "$(dirname "$dev/$m")"
    cp -r "$m" "$dev/$m"
    rm -rf "$dev/$m/.hirsel-core" "$dev/$m/.hirsel-dev"
done
for m in repo directory; do
    echo "== check e2e/dev/$m"
    (cd "$dev" && "$hirsel" check "$m" --locked)
done
