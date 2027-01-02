#!/usr/bin/env python3
"""Smokies Brief signup service: publish it. Run from worker/: pplx credentials run <cloudflare handle> -- python3 deploy.py keep|hl|own [--dry]
keep = publish the code and leave the mail service as it is. hl = HighLevel sends and stores. own = our own store, Resend and Buffer (needs Mike's OK).
Running hl again is the way back from own. Every other live setting and all secrets stay as they are.
Stops if live isn't this file or the last committed one, so another session's release isn't overwritten."""
import json, subprocess, sys, requests
A = "341b2e37a2a3b91f05920d319f86f808"; N = "smokies-brief-join"; U = f"https://api.cloudflare.com/client/v4/accounts/{A}/workers/scripts/{N}"
mode = sys.argv[1] if len(sys.argv) > 1 else ""; assert mode in ("keep", "hl", "own"), "say keep, hl or own"
S = requests.Session(); cur = S.get(U + "/settings").json()["result"]["bindings"]; live = S.get(U + "/content/v2").content
known = [open("join.js", "rb").read()]
for c in subprocess.run(["git", "log", "-2", "--format=%h", "--", "join.js"], capture_output=True, text=True).stdout.split():
    r = subprocess.run(["git", "show", c + ":./join.js"], capture_output=True)
    if r.returncode == 0: known.append(r.stdout)
assert any(k in live for k in known), "STOPPED: live is not this file or the last committed one. Compare first."
val = {b["name"]: b.get("text") for b in cur if b["type"] == "plain_text"}; names = {b["name"] for b in cur if b["type"] == "secret_text"}
if mode == "keep": mode = val.get("STORE") or "hl"
if mode == "own": miss = {"RESEND_KEY", "RESEND_HOOK_SECRET", "BUFFER_KEY", "HL_TOKEN"} - names; assert not miss, f"STOPPED: missing {miss}"
new = {"STORE": mode, "MIRROR": val.get("MIRROR") or "yes", "BUFFER_CHANNEL": val.get("BUFFER_CHANNEL") or "6b0323488541f09ecb66d749"}
bind = [b for b in cur if b["type"] in ("plain_text", "d1") and b["name"] not in new] + [{"type": "plain_text", "name": k, "text": v} for k, v in new.items()]
meta = {"main_module": "join.js", "compatibility_date": "2026-11-01", "observability": {"enabled": True}, "keep_bindings": ["secret_text"], "bindings": bind}
print("mode", mode, "| welcome", val.get("WELCOME_MODE"), "| settings", sorted(b["name"] for b in bind), "| secrets kept", sorted(names))
if "--dry" in sys.argv: raise SystemExit
r = S.put(U, files=[("metadata", (None, json.dumps(meta), "application/json"))] + [(f, (f, open(f, "rb").read(), "application/javascript+module")) for f in ("join.js", "own.js")]).json()
print("deploy", r["success"], r.get("errors"))
