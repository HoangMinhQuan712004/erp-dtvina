#!/usr/bin/env bash
# DT Vina: the test files of tests/dtv-affected.txt, or part $1 of $2 of them, one a line.
set -euo pipefail
shopt -s failglob
cd "$(dirname "$0")/.."
take=()
leave=()
while IFS= read -r line; do
  line=${line%$'\r'}
  case $line in
    '' | '#'*) ;;
    # Unquoted on purpose: the shell writes out the names, and stops at a pattern that matches none.
    '!'*) leave+=(${line#!}) ;;
    *) take+=($line) ;;
  esac
done < tests/dtv-affected.txt
printf '%s\n' "${take[@]}" | sort -u \
  | grep -vxFf <(printf '%s\n' "${leave[@]}") \
  | awk -v part="${1:-1}" -v parts="${2:-1}" 'NR % parts == part - 1'
