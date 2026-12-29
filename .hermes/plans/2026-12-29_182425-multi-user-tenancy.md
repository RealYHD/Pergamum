# Pergamum — User-Friendly Multi-User Support Implementation Plan

> **For Hermes:** Implement this plan phase-by-phase. Each phase ends with a
> `**Gate:**` — verify it before starting the next phase; the user validates
> at each gate. Delegate with the direct-edit model (disjoint file ownership,
> children never commit; parent reviews, gates, and commits). Delegation
> ladder: `local` (muse-glimmer-1.5) → `cloud-general` (mimo-v2.6-flash,
> default); record every child result in the routing ledger.

**Goal:** Turn Pergamum from a single-owner instance into a user-friendly
multi-user app where an instance admin can invite users, and library owners
can share libraries with teammates at owner/editor/viewer roles — without
breaking the single-user experience or the extension/LO clients.

**Architecture:** The library stays the tenant unit. A new `library_member`
table (`userId`, `libraryId`, `role`) replaces `ownerId` as the access check;
`resolveLibraryId` becomes `resolveLibraryAccess(user, requested)` returning
`{ libraryId, role }`, and write paths require `editor` or `owner`. Sharing is
library-level in v1 (Zotero-group-shaped); collection-level sharing is a
later, optional phase. Instance administration is env-gated
(`PERGAMUM_ADMIN_EMAILS`) — no admin-role migration needed.

**Tech Stack:** SvelteKit 3, Drizzle ORM (Postgres, CloudNativePG),
Better Auth (drizzle adapter, genericOAuth/Keystone), shadcn-svelte,
Playwright smoke + vitest service tests.

**Rev 1 (2026-12-29):** Initial plan, grounded in a delegated read-only
authorization audit (`deleg_5f197f3c`): isolation today is correct (every
library-touching handler goes through `requireUser` + `resolveLibraryId`,
foreign ids 404), but authorization lives only at the route layer and
services trust `libraryId` blindly.

---

## Current state (verified, 2026-12-29)

- `library.ownerId` (no unique index) is the sole access rule;
  `getOrCreateDefaultLibrary` does select-then-insert (race can create
  duplicate default libraries; `resolveLibraryId(user, null)` then returns
  an arbitrary `.limit(1)` row).
- 13 API route files pin `?libraryId`; annotations, `/api/csl/render`, and
  all `(app)` page loads hardcode the default library. MCP bypasses
  `hooks.server.ts` with its own PAT check and always uses the owner's
  default library. `api_token.scope` is never enforced.
- PATs are full-access, user-scoped only. Device-flow `poll` returns a
  plaintext PAT to anyone holding the code (192-bit, 10-min TTL,
  consume-once).
- Sign-up is closed when OIDC is configured unless
  `PERGAMUM_ALLOW_SIGNUP=true` (`src/lib/auth.ts:22-24`,
  `src/hooks.server.ts:44-54`).

## Phase 0 — Product decisions (answered 2026-12-29: all recommendations accepted)

| #   | Decision            | Answer                                    | Rationale                                                                                                             |
| --- | ------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| D1  | Sharing granularity | **Library-level** (whole library shared)  | Matches existing tenancy; collection-level sharing multiplies permission checks for little gain in v1.                |
| D2  | Roles               | **owner / editor / viewer**               | Editor = full write incl. annotations/attachments; viewer = read-only. Owner-only member management.                  |
| D3  | Invites             | **Admin invites by email → token link**   | No open sign-up; invitee signs in via OIDC (or password if allowed) and the pending invite is claimed by email match. |
| D4  | Instance admin      | **`PERGAMUM_ADMIN_EMAILS` env allowlist** | Follows existing env-gated patterns (`PERGAMUM_ALLOW_SIGNUP`); no schema change.                                      |
| D5  | Sign-up policy      | **Invites only** (keep edge gate)         | Preserves the current closed-sign-up posture; admins invite.                                                          |
| D6  | Viewer annotations  | **Read-only** (no create/edit)            | Simplest consistent rule; annotations are writes.                                                                     |
| D7  | PAT scoping         | **Bind PAT to one library + max role**    | Extension/LO clients act inside one library; prevents a leaked PAT from spanning all libraries.                       |
| D8  | Quotas              | **Deferred** (revisit after usage data)   | PVC is 5Gi shared; per-user quotas are premature until there are users.                                               |

## Phase 1 — Membership model + authorization refactor (no UI change)

**Objective:** Introduce `library_member` and make access checks
membership-based, while owners retain exactly today's behaviour.

### Task 1.1 — Schema + migration

**Files:** Modify `src/lib/server/db/app-schema.ts` (add `libraryMember`
table after `library`; unique `(libraryId, userId)`; role enum
`owner|editor|viewer`; indexes), create migration `drizzle/0007_*.sql`
via `npm run db:generate`.

Backfill: insert one `owner` member row per existing `library` from
`ownerId`. Keep `ownerId` column for now (drop in Phase 3 once nothing
reads it). Add unique index on `library.owner_id`? No — keep `ownerId`
nullable-safe; instead make `getOrCreateDefaultLibrary` race-safe with an
`ON CONFLICT`-style guard via the new unique index on
`library_member(libraryId, userId)` plus a unique partial index
`library_member(library_id) WHERE role='owner'` is overkill — simpler:
unique index on `(userId)` for `library_member` rows with role='owner'
is wrong (user may own several libraries). Use an advisory lock keyed by
userId around the select-then-insert in `getOrCreateDefaultLibrary`.

**Tests:** migration applies cleanly on dev DB; existing test suite green.

### Task 1.2 — `resolveLibraryAccess` + role helpers

**Files:** Modify `src/lib/server/services/library.ts`; tests in
`src/lib/server/services.test.ts`.

New API:

```ts
export type LibraryRole = 'owner' | 'editor' | 'viewer';
export async function resolveLibraryAccess(
	user: Pick<User, 'id'>,
	requested?: string | null
): Promise<{ libraryId: string; role: LibraryRole }>; // throws LibraryNotFoundError (404) if not a member
export function requireRole(access: { role: LibraryRole }, ...roles: LibraryRole[]): void; // throws ForbiddenError
```

`requested === null` → default library (owner-created), role `owner`.
Explicit id → membership lookup (any role). Services that mutate
(references, collections, tags, attachments, annotations, import)
get a `requireRole(access, 'editor', 'owner')` call in their route
handlers; reads pass. Keep `resolveLibraryId` as a thin wrapper returning
`access.libraryId` for the read-only call sites migrated first.

**Tests (TDD first):** second user gets 404-equivalent for a foreign
library; member with `viewer` role can list but `requireRole` rejects
writes; owner backfill gives role `owner`; duplicate default-library
race is safe (two concurrent `getOrCreateDefaultLibrary` calls → one row).

**Gate:** Phase 1 deployed to dev only. Full gate suite green
(check/lint/test/build + smoke). A second test user can read a shared
library via the API but every write returns 403 — proven by service
tests, not yet by UI.

## Phase 2 — Admin + invites

**Objective:** An admin can invite users by email; invitees claim the
invite at sign-in; no open sign-up.

### Task 2.1 — Admin gate + invite table

**Files:** Create `src/lib/server/services/admin.ts` (`isAdmin(email)`
from `PERGAMUM_ADMIN_EMAILS`, comma-separated, case-insensitive);
schema: `library_invite` (`id`, `libraryId`, `email`, `role`, `tokenHash`,
`createdBy`, `expiresAt`, `acceptedAt`) in `app-schema.ts` + migration
`drizzle/0008_*.sql`. Routes: `POST /api/libraries/[id]/invites`
(owner-only), `GET /api/libraries/[id]/invites`, `DELETE …/[inviteId]`.

### Task 2.2 — Invite claim at sign-in

**Files:** Modify `src/hooks.server.ts` (after session resolution, claim
pending invites matching `locals.user.email`, inserting `library_member`
rows, marking accepted); `src/routes/login/+page.server.ts` (surface
"you have pending invites" only after auth — no unauthenticated leak).

**Tests:** invite creates a hashed-token row; claiming by matching email
adds membership; claiming by a different email does not; expired invite
does not claim; non-owner invite creation → 403.

**Gate:** Admin invites a test user by email; that user signs in and
sees the shared library in their library list (via API in this phase).

## Phase 3 — Shared-library UI (the user-friendly part)

**Objective:** Users can switch libraries, see who has access, change
roles, and remove members — in the existing visual language.

### Task 3.1 — Library switcher

**Files:** Modify `src/routes/(app)/+layout.server.ts` (return all
memberships: id, name, role), `+layout.svelte` (switcher dropdown in
header; sets `?libraryId=` on navigation), all `(app)` page loads that
currently hardcode `null` (`library`, `references/[id]`,
`references/new`, `view/[attachmentId]`, `cite`) → resolve from the
query param. `src/lib/api.ts`: every call passes `libraryId` from the
current context (single source of truth: a `library` module in
`src/lib/`).

### Task 3.2 — Members page

**Files:** Create `src/routes/(app)/library/[id]/members/+page.server.ts`

- `+page.svelte` (shadcn Table + Select for role, Invite form,
  Remove button; owner-only controls disabled for non-owners with the
  standard error-banner pattern). API: `PATCH /api/libraries/[id]/members/[userId]`
  (role change; cannot demote the last owner), `DELETE …` (remove).

### Task 3.3 — Viewer read-only UI

**Files:** Modify `src/routes/(app)/library/+page.svelte` and
`src/lib/components/editor/reference-drawer.svelte`: hide/disable
pencil/trash, Save/Delete, tag/collection pickers, attachment upload,
annotation create when role is `viewer`. Server-side enforcement from
Phase 1 remains the authority; this is UX only.

**Tests:** Playwright smoke extended: two accounts (create via
`POST /api/auth/sign-up/email` with `PERGAMUM_ALLOW_SIGNUP=true` in the
test env), admin invites second user, second user sees library in
switcher, viewer cannot edit (UI hidden + API 403).

**Gate:** Two-user headed check (computer_use, end-user flow): invite →
switch → viewer reads, editor edits, owner manages members. Drop
`library.ownerId` reads if fully migrated (keep column until verified).

## Phase 4 — PAT + sync scoping

**Objective:** Tokens and delta sync respect library + role.

### Task 4.1 — PAT library binding

**Files:** `api_token` gains `libraryId` (nullable; null = all libraries
the user is a member of, legacy) and `maxRole`. `verifyToken` returns
`{ userId, libraryId, maxRole }`; MCP and hooks enforce the binding
(MCP gets a `libraryId` param, defaulting to the token's bound library).
`src/routes/(app)/settings` token creation form gains a library select.

### Task 4.2 — Delta correctness for shared libraries

**Files:** `src/lib/server/services/delta.ts` — already filtered by
`libraryId`; add tests that a member's delta pull returns only that
library's rows and that a viewer pull is read-only (no writes via delta
— delta is pull-only today; assert it stays that way).

**Gate:** Extension connect flow tested against a shared library as an
editor; a viewer-bound PAT gets 403 on writes.

## Phase 5 — Hardening + deploy

- Two-user smoke in CI (postgres service container, `PERGAMUM_ALLOW_SIGNUP=true`).
- Audit pass on every route: `resolveLibraryAccess` present, write
  routes role-checked (scripted grep gate in CI, following the audit's
  21-route inventory).
- Deploy with migrations `0007`/`0008` applied via the established
  kubectl Job pattern; verify `/health` and a live two-account check.

**Gate:** CI green, deployed, headed two-user verification recorded.

## Delegation shape

| Workstream                                        | Owner files (disjoint)                                                               | Route                                                                                                |
| ------------------------------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Schema + `resolveLibraryAccess` + library service | `db/app-schema.ts`, `services/library.ts`, `services.test.ts` (new describe blocks)  | Parent writes seam first; child implements to contract                                               |
| Route migration to `resolveLibraryAccess`         | `src/routes/api/**`                                                                  | Split by resource group (references / collections+tags / attachments+annotations) — max 3 concurrent |
| Admin + invites service/routes                    | `services/admin.ts`, `routes/api/libraries/**`, `hooks.server.ts` (claim block only) | cloud-general, high risk                                                                             |
| UI: switcher + members page + viewer mode         | `routes/(app)/**`, `src/lib/api.ts`                                                  | cloud-general, after Phase 1 seam lands                                                              |
| PAT/delta scoping                                 | `services/tokens.ts`, `services/delta.ts`, `routes/api/mcp/**`                       | Parent (coupled to auth flow)                                                                        |

Parent holds: migration generation, gate runs, commits, deploys,
integration review of every child diff.

## Risks / tradeoffs / open questions

- **Role checks at route layer only** (today's structure): a new route
  that forgets `resolveLibraryAccess` silently leaks. Mitigate with the
  Phase 5 grep gate and by moving role checks into the service layer
  where cheap (mutation services taking `access` instead of `libraryId`
  — evaluate in Phase 1; full move is a larger refactor).
- **MCP alternate auth path** already bypasses `hooks.server.ts`; it must
  be re-audited whenever access rules change (Phase 4).
- **Attachment blobs are hash-deduped globally** — deleting a shared
  library's last attachment row must not delete a blob another library
  uses (already handled by reference-count check in `deleteAttachment`;
  re-verify under sharing).
- **Open question:** should a library owner be able to delete a shared
  library with other members' data? Recommend: owner-only, requires
  confirming all members, and members keep their own libraries intact.
