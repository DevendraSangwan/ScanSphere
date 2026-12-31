#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")" && pwd)"
npm ci --prefix "$root/server"
npm ci --prefix "$root/client"
