#!/bin/bash
cd "$(dirname "$0")"
TAG=$1; shift
for w in "$@"; do
  flock /tmp/erp2-heavy.lock timeout 1450 node sweep.cjs $TAG ../shots all $w > run-$TAG-$w.log 2>&1
done
echo ALLDONE > run-$TAG.done
