#!/bin/bash
# Deploys the signup service, keeping its secrets. Usage: [WELCOME_MODE=live] ./deploy.sh [extra allowed origin]
# WELCOME_MODE defaults to test: welcome emails only go to mike.s.merrell+ test addresses until launch.
# Run from this folder with a Cloudflare token that can edit Workers (H is the saved-credential handle used by our build tools).
H=${CF_CRED:-custom-cred:3d0119bb-4081-4982-8797-9caba73744c0@api.cloudflare.com}; A=341b2e37a2a3b91f05920d319f86f808
F=$(python3 -c "import json;print(json.dumps(json.dumps(json.load(open('fields.json')))))")
O="https://thesmokiesbrief.com,https://www.thesmokiesbrief.com${1:+,$1}"
cat > /tmp/meta.json <<M
{"main_module":"join.js","compatibility_date":"2026-11-01","bindings":[{"type":"plain_text","name":"LOCATION_ID","text":"LdYOHzLkwCThgriL5BoY"},{"type":"plain_text","name":"ALLOWED_ORIGINS","text":"$O"},{"type":"plain_text","name":"FIELDS","text":$F},{"type":"plain_text","name":"WT_LOCATION_ID","text":"SvzNmih7ZRnddXI3R3ix"},{"type":"plain_text","name":"TEAM_CONTACT_ID","text":"FhSVNTccvrm3vCZmTgy3"},{"type":"plain_text","name":"TEST_TEAM_CONTACT_ID","text":"${TEST_TEAM:-ZSPOlksF5IUoIXVo52hM}"},{"type":"d1","name":"DB","id":"874dad1e-0b66-4111-af81-5865b2af700a"},{"type":"plain_text","name":"WELCOME_MODE","text":"${WELCOME_MODE:-test}"}],"keep_bindings":["secret_text"],"observability":{"enabled":true}}
M
pplx credentials run $H -- curl -s -X PUT "https://api.cloudflare.com/client/v4/accounts/$A/workers/scripts/smokies-brief-join" -F "metadata=@/tmp/meta.json;type=application/json" -F "join.js=@join.js;type=application/javascript+module" | python3 -c "import sys,json;d=json.load(sys.stdin);print('deploy',d['success'],d.get('errors'))"
# Every 15 minutes: Cabin Watch welcome emails (day 3 and day 7)
pplx credentials run $H -- curl -s -X PUT "https://api.cloudflare.com/client/v4/accounts/$A/workers/scripts/smokies-brief-join/schedules" -H "Content-Type: application/json" -d '[{"cron":"*/15 * * * *"}]' | python3 -c "import sys,json;d=json.load(sys.stdin);print('schedule',d['success'],d.get('errors'))"
