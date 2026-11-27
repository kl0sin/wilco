#!/usr/bin/env bash
# Runs a command while N busy loops keep the machine loaded, to check that a timing-sensitive test holds on a busy machine.
# Usage: scripts/under-load.sh [N] -- command args...   (N defaults to 12, a little under one loop per core on the 14-core Mac. Measured there on 2026-11-27, 1-minute load average after 60 s: 6 loops about 10, 14 loops about 66, 24 loops beside a test suite 100 to 230. The load average is not linear in N once the cores are full.)
# The loops are killed when the command ends, fails or is interrupted. The command's exit status is returned.
set -uo pipefail

n=12
if [[ ${1:-} =~ ^[0-9]+$ ]]; then n=$1; shift; fi
[[ ${1:-} == -- ]] && shift
(($#)) || { echo "usage: $0 [N] -- command..." >&2; exit 2; }

pids=()
# KILL, not TERM: a loop signalled while still a forked copy of this shell would run this script's TERM trap instead of dying, and the wait would hang.
stop() {
  ((${#pids[@]})) || return 0
  kill -KILL "${pids[@]}" 2>/dev/null
  wait "${pids[@]}" 2>/dev/null
  pids=()
}
trap stop EXIT
trap 'stop; exit 130' INT TERM HUP

for ((i = 0; i < n; i++)); do
  yes >/dev/null &
  pids+=($!)
done

"$@"
