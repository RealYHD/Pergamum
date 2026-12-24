#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p dist
rm -f dist/pergamum-citations.oxt
cd src
zip -r ../dist/pergamum-citations.oxt . -x '*.pyc' -x '*__pycache__*'
cd ..
echo "Built dist/pergamum-citations.oxt"
