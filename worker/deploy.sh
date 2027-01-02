#!/bin/bash
# Publishes the signup service with its live settings and secrets kept as they are. See deploy.py (keep, hl or own).
# The old version of this script uploaded join.js alone. That would now break the service, which also needs own.js.
H=${CF_CRED:-custom-cred:3d0119bb-4081-4982-8797-9caba73744c0@api.cloudflare.com}
cd "$(dirname "$0")" && pplx credentials run $H -- python3 deploy.py "${1:-keep}" "${@:2}"
