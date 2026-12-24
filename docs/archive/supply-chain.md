> **ARCHIVED 2026-12-24 — superseded.** Pergamum is its own software (independent reference manager, no altero/Zotero-protocol deployment). This record is kept for history only.

# Pergamum — Supply-Chain Verification Record (Task 0.1)

Date: 2026-12-24. Verified by: Murphy (main session).
Original report: delegated subagent (coop profile, sandboxed). Its artifact files never landed on the host (delegation sandboxes are isolated from the host filesystem), so every load-bearing claim below was independently re-verified on the host before being recorded.

## Canonical source

- Repo: `github.com/eseifert/altero` (default branch `master`; pushed 2026-12-23; ~273 stars — subagent-reported).
- Lookalike repos (ar-jan, sadgen, alpichlabs, philmcneely, abcg5ju6zp, utsmok accounts) were never consulted.
- Docs: altero.run, links back to the repo (subagent-reported).

## Tag landscape

- Git tags (verified on host via `git ls-remote --tags`): v0.1.0–v0.9.0 stable semver; v1.0.0-alpha.1-3, beta.1-8, rc.1-7 prereleases. Newest: `v1.0.0-rc.7` (tag commit `5f70e888cc0e72a95ab259188a1ea6c7599ab538`).
- GitHub API flags every release v0.1.0–v1.0.0-rc.7 as `prerelease:true` (subagent-reported; likely a bulk-backfill artifact of 2026-08-20).

## GHCR image reality (verified on host, 2026-12-24)

Via registry API with anonymous pull token:

- Tag list (`tags/list?n=1000`): exactly 19 tags — `dev`, `latest`, `1.0.0-alpha.2/3`, `1.0.0-beta.1-8`, `1.0.0-rc.1-7`. **No stable-tag image exists.**
- `manifests/v0.9.0` → HTTP 404; `manifests/0.9.0` → HTTP 404.
- `manifests/1.0.0-rc.7` digest: `sha256:5b2e2fbd2415a19eadcb7bbf23d1c9b8acd49475e6c0ef55885f90953d28dcab`
- `manifests/latest` digest: **identical** to rc.7 — confirms `latest` ships prereleases.
- Platform digests (subagent-reported, not re-verified): amd64 `sha256:f0ce7c8484a4cd7ded716291d177c22be184ad9ac2080ce6d71e5833236cfe85`, arm64 `sha256:e369d97a20a4d07cb90e064a9269ada00d710b2ceefe2506725047b0cd58a2a6`.

## License

- LICENSE file: AGPL v3 (subagent-reported; GitHub SPDX agrees). README badge claims AGPL-3.0-or-later. Recorded as **AGPL-3.0** per the LICENSE file. Pergamum's MIT repo must never vendor or patch altero source (Decision 8 boundary).

## Decision — image pin (recorded exception to the plan gate)

The plan gate ("stable release tag, never latest/dev") is **unsatisfiable**: no stable container image exists.

- **Spike (throwaway): pin `ghcr.io/eseifert/altero:1.0.0-rc.7` by digest `sha256:5b2e2fbd…8dcab`.** Explicit exception; RC status was already an accepted plan risk with mitigations (spike-first, encrypted backups, digest pinning, restore testing).
- **Production: gate stays UNRESOLVED.** Accepting an RC for production requires spike validation + explicit user approval, or waiting for the v1.0.0 stable image. Task 5.2's upgrade path moves the pin when stable ships.
- Alternatives considered: run v0.9.0 from source (no container; diverges from the compose/k8s path); wait for v1.0.0 stable (timeline unknown; blocks execution).

## Host verification commands

```bash
git ls-remote --tags https://github.com/eseifert/altero | tail
curl -s "https://ghcr.io/token?scope=repository:eseifert/altero:pull" | jq -r .token   # anonymous pull token
curl -s -H "Authorization: Bearer $T" "https://ghcr.io/v2/eseifert/altero/tags/list?n=1000"
curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $T" ".../manifests/v0.9.0"
curl -sI -H "Authorization: Bearer $T" -H 'Accept: application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json' ".../manifests/<tag>" | grep -i docker-content-digest
```
