# Pages CMS 3.0 on Hirsel: Fleet-managed two-Place port

Design specification, 2026-12-01. Supersedes the single-Place + Datastar proposal in
[SCOPING.md](SCOPING.md). Architecture ratified by Sam on 2026-12-01 (§2.1). This
document is design only: nothing here was compiled or run, and no repository was created.

How to read the evidence marks:

| Mark | Meaning |
|---|---|
| **[V]** | Verified by reading the named file at the commit in §1. Not executed. |
| **[S]** | Specified in a Hirsel spec or brief, not built on `origin/main`. |
| **[E]** | Estimate. |
| **[U]** | Unverified. Each one is listed again in §7.3 with how to settle it. |

---

## 1. Inputs and baseline

### 1.1 Sources read

| Source | Commit | Notes |
|---|---|---|
| `hunvreus/pagescms` (upstream) | `e23a34b`, 2026-11-30, "Merge 3.x account access management" | Shallow clone at `/tmp/ref-pagescms-design`, deleted after this document was written. MIT, © 2025 Ronan Berder. |
| `hirsellang` `origin/main` | read at `28422f41`; `origin/main` had moved to `3f1fe958` by the time of writing | The local checkout is 1,107 commits behind; everything was read from an export of `origin/main`. Changes between the two commits were not re-read. |
| `hirsel-lang/react` `origin/main` | `b8767f6` | `packages/hirsel-react`, `example/` (SignalDesk). |
| `hirsel-lang/fank` `origin/main` | `77a89fd`, toolchain pin `152d2c33` | The reference for a two-Place Directory + Repo program. `docs/SPEC.md` was ruled by Sam on 2026-12-01. |
| Briefs | — | `programmatic-place-design/DESIGN.md`, `orchestrators/runtime/9021/ENTRY.md`, lane ledgers `orchestrators/{network,runtime,fleet,fank}/lanes.md`, `SCOPING.md`. Ledger state is as read on 2026-12-01. |

### 1.2 Upstream in numbers [V]

Non-test TypeScript lines, counted in the clone:

| Tree | Lines | Fate (detail in §5.1) |
|---|---|---|
| `src/features` | 24,145 | stays, ~59 files edited |
| `src/components` | 16,680 | stays, ~10 files edited |
| `src/server` | 21,309 | deleted, reimplemented in Hirsel |
| `src/shared` | 4,554 | stays (serialization, validation, allowlist types) |
| `src/lib` | 4,440 | stays, 1 file edited |
| `src/routes` | 1,651 | stays, 18 of 22 files edited |
| `src/client` | 1,144 | deleted, replaced by `src/place` |
| `src/plugins` | 840 | deleted (D10) |

Also: 18 SQL tables in two databases (application + cache), 18 Hono route modules, 22
TanStack Router file routes, 7 Lingui catalogs (`de`, `en`, `es`, `fr`, `ja`, `pt-BR`,
`zh-CN`), 64 files under `tests/e2e` (Playwright specs plus an in-process GitHub fixture),
and a build-time performance gate (`pnpm performance:check`: 257,000 B gzip initial
JavaScript, 200,000 B largest chunk).

### 1.3 Corrections to the task's vocabulary

These are naming corrections, not design changes. The rest of the document uses the real
names.

| Task wording | What is on `origin/main` |
|---|---|
| `useView` / `useCall` | `@hirsel/react` exports `openPlace`, `PlaceProvider`, `usePlace`, `usePlaceStatus`, `useLive`, `useAction`, `useEventFeed`, `usePresence`, `settle`, `readyOr`, `shallowEqual`. `useView` → `useLive`, `useCall` → `useAction`. [V `packages/hirsel-react/src/{live,action,place}.ts`] |
| `secret.aead_seal` for OAuth tokens | Persist tokens with `secret.wrap` / `secret.unwrap` (§4.3). The AEAD sink is used only for email codes. [V `docs/spec/tls.md` TLS-5] |
| "~512 B dormant" | 512 B is the G8c target for a *live, dormant, packed* Place (lane 9025; measured 548.29 B). A *cold* class child is catalog rows only and holds no memory. [V ledger; S launch.md "Place classes"] |
| `std.assets` SPA fallback to `index.html` | `std.assets.respond` answers 404 for an unknown path; there is no built-in fallback. The Directory adds it (§5.6). [V `core/std/assets.hirsel:578-596`] |
| `POST /webhook/github` | The port keeps upstream's path `POST /api/webhook/github`, which is the URL upstream's GitHub App setup registers. |

---

## 2. Fleet topology, the two-Place boundary and browser wiring

### 2.1 Ratified architecture and where this design stands on it

Ratified (Sam, 2026-12-01): a singleton `Directory` Place plus one `Repo` Place per
repository, created on demand with `places.ensure` on a Pack Host under Fleet; the upstream
React 19 SPA kept over `@hirsel/react` and the generated TypeScript SDK; upstream's
authentication behaviour kept 1:1 with no Node or Better Auth sidecar.

I agree with the direction, with high confidence for the Place split and the SPA choice.
The strongest case for it: the one unit of isolation, wake and cost that matters for a
CMS is the repository, and Place classes make that the unit the platform already
supervises; and keeping the SPA removes the largest fidelity risk (55,000 lines of editor,
field and media UI) from the port. One refinement of the ratified wording is logged as D1
below and is the only place this design departs from the text Sam approved.

### 2.2 Decisions

Each decision names the /wholehog end-state, what was chosen, and how reversible it is.

| # | Decision | Why | Reversibility |
|---|---|---|---|
| **D1** | **`Repo` Places hold no `Net` and no `Secret`.** The durable GitHub outbox (rows, ordering, retries, conflict state) lives and commits in the `Repo` Store. The HTTP executor and every credential live in the `Directory`, which claims work from the Repo's queue. This refines "Repo holds the durable GitHub commit/workflow outbox worker". | A recipe that reaches a `Secret` or `Cred` runs in a dedicated OS process; one that does not is packable [S launch.md executor selection]. Tokens in 10,000 Repo processes would end packing, dormant density and the 512 B target, and would put bearer tokens in every Repo's call tape. Fank made the same call (SPEC D1). This is the /wholehog option: one place for credentials, like things treated alike. | Reversible: grant `Net` + `Secret` to the class and move the executor. Costs density, not data. |
| **D2** | **One browser origin.** `Directory` at `/hirsel` and `/api/*`; each `Repo` at `/place/<PlaceKey>/hirsel`. The session cookie never leaves the Directory. | The generated `openPlace` refuses any endpoint not on the page's origin and requires `https` outside the dev profile [V `crates/hirsel-sdk/src/sdk_place.js:20-31`]. The Front serves `/place/<key>/hirsel` on every listener [V launch.md "Place routes"; 9012 slice 1 `42b00d30`]. | Fixed by the SDK. |
| **D3** | **One credential mechanism for both Places:** a ≤300 s EdDSA scoped token minted by the Directory from the cookie session (`auth.mint_scoped`), fetched by the SDK `credential` callback. | It is the documented pattern [V `docs/spec/sdk.md` "Scoped bearer credentials"], and an HTTP-only cookie cannot be read by JavaScript to feed a Hello. | Reversible per Place. |
| **D4** | **Authorization truth for repository content is the `Repo` Store** (`admissions`, `collaborators`). The Directory keeps a derived routing index (`memberships`). | RUNNER-SPEC rule 13: an entry reads what it authorizes on in its own transaction. Removing a collaborator ends their streams at the commit that deletes the row. | Structural. |
| **D5** | **Drafts are a `Repo` Store table**, not IndexedDB (§5.5). | Ratified table list names `drafts` in `Repo`. Cross-tab and cross-device consistency come from the Store instead of 2,739 lines of client conflict code. | Reversible until M1 ships; after that, data shape. |
| **D6** | **Serialization stays in the browser.** `src/shared/content-serialization.ts` and `configuration-yaml.ts` are kept; the SPA sends raw file text. Hirsel parses YAML/TOML/JSON only to build the listing index and the typed config. | Byte-identical output to upstream by construction, including merge mode that preserves unmanaged data. The port then needs Hirsel *parsers* only; the YAML/TOML emitters (4143, 4144) and the markdown renderer (4146) are off the critical path. | Reversible: a later server-side write API would use the landed emitters. |
| **D7** | **Media bytes never enter a Store.** Upload and preview stream through Directory raw routes to and from the GitHub API. `hirsel.ai/blob@1` and `std.http_multipart` are not used. | Upstream's limit is 20 MB decoded; Store `VALUE_LIMIT` is 16,711,680 B [V]. Upstream itself uploads base64 JSON, not multipart [V `src/server/routes/media.ts`], and has no resumable upload to preserve. A raw request body is simpler than either. | Reversible: add blob staging if resumable upload is wanted. |
| **D8** | **Eager, bounded mirror.** On first open and on each push the Directory executor syncs the tree and the text of files under the roots `.pages.yml` names. Upstream's lazy per-directory cache database is deleted. | The lazy cache was the answer to request/response. A live view needs the rows. | Reversible. |
| **D9** | **`.pages.yml` policy is parsed into a typed `Config` once per `(branch, sha)`.** Kernels take `Config`, never YAML. | Only one small package depends on `hirsel.ai/yaml`, so the registry publish backlog (§6.1) gates one lane instead of the kernel. | Reversible. |
| **D10** | **The deployment plugin system is deleted** (`pagescms.config.ts`, `/api/plugins/*`, external media providers and their upload tickets, the Cloudflare email plugin). Resend is built in; SMTP is a package gap (§7.1 G3). | Plugins are composed at build time from TypeScript server modules that no longer exist. | Reversible only by designing a Hirsel plugin seam. Outward-facing for self-hosters who use an external media provider: listed for Sam in §7.2. |
| **D11** | **Sign-in allowlist `pattern` rules use the `hirsel.ai/regex` dialect** (`github:hirsel-lang/regex` at `96bc5273`, Rust `regex-syntax`: no look-around, no back-references). A rule that does not compile is refused when the admin adds it. | Linear-time matching makes upstream's `safe-regex2` check unnecessary. | A deviation for patterns that used look-around (§3.9). |
| **D12** | **Repository deletion wipes the Repo's own rows** (`purge` entry) and leaves the catalog entry `Keep`. | `retire: Delete` is refused today pending Sam's F1 ruling [S]. Purging rows meets upstream's privacy behaviour without it. | Reversible; when F1 lands, `places.remove` replaces the tombstone. |

### 2.3 Topology

```
                         one origin: https://cms.example
 browser (React 19 SPA)
   │  GET /, /assets/*                 static dist/ + SPA fallback ─────┐
   │  /api/auth/*, /api/session, /api/token, /api/media*, …  (cookie)   │
   │  WS /hirsel                        typed views + calls             ├─► Directory Place
   │                                                                    │    dedicated process
   │  WS /place/<PlaceKey>/hirsel       typed views + calls ──► Front ──┼─►  Secret + Net + Places
   ▼                                                            │       │
 GitHub ── POST /api/webhook/github ────────────────────────────┼───────┘
                                                                │
                                              ┌─────────────────┴──────────────────┐
                                              ▼                 ▼                  ▼
                                        Repo(r-101.0)     Repo(r-102.0)  …   Repo(r-N.0)
                                        packed, no Net, no Secret; cold when unused

 Directory ──(EdDSA bearer, keyed calls)──► Repo:   identify, admit, revoke, ingest, mirror_*, complete, purge
 Directory ◄──(claim on queue "directory")── Repo:   GitHub ops, sync requests, membership notices
 Directory ──► api.github.com, github.com, Google, api.resend.com
```

- **Pack Host.** One Hirsel host runs the `Directory` group and the `repos` class.
  `Directory` is a dedicated OS process (it reaches `Secret`). Class children are packed
  [S]. Multi-host is Fleet placement of the same groups; the program has no single-node
  branch.
- **Cold and dormant.** A Repo nobody has open is catalog rows only. A request to
  `/place/<key>/hirsel`, a Directory call or a due trigger wakes it [S launch.md "Place
  routes"; RUNNER-SPEC §14.3].
- **Executor boundary.** Every outbound byte and every secret is in the Directory. A Repo
  is a deterministic state machine over its Store.

### 2.4 `Directory` Place

One authority group, one Store. Grants: `Dir` (data), `Dir("web/dist")`, `Clock`,
`Random`, `Tasks`, `Stderr`, `Net` (§4.2), `Secret` × 9 (§4.3), `Places` bound to class
`repos`.

**Prerequisite, not on the commit read.** The Directory serves the WebSocket wire
(views and calls), raw HTTP routes (OAuth callbacks, the webhook, media, the session
endpoints) and static assets from one Place. On `28422f41` a wire Place
(`runner.PlaceConfig`) serves only a static `site` over HTTP, and an HTTP Place
(`runner.HttpPlaceConfig`) has raw and managed routes and no wire [V]. One Place with
both is the stated outcome of Runtime 9012 slice 2 [S]. The Directory *kernel* does not
depend on it; the Directory *shell* (M1) does. See §6.1 and gap G1 (§7.1).

#### Tables

Keys are byte-ordered. `uid` is a 26-character ULID (`std.ulid`), which fits
`SUBJECT_MAX` = 64 [V].

**The frozen types are `iface/`.** Every id, row, call, reply and effect that more than one
lane uses is declared there (`iface.hirsel` ids, limits, refusals and the `ensure` answers;
`wire.hirsel` what the two Places say to each other; `config.hirsel` the typed `Config`;
`rows.hirsel` the shared rows), and where a name there differs from these tables `iface/`
is right. Every time is a `u64` of Unix milliseconds: a column written `*_at` here is the
field `*_ms` there. A table that one lane owns alone (`session_meta`, `oauth_states`,
`email_codes`, `http_rate`, `allow_rules`, `installations`, `repos`, `deliveries`) keeps
its row type in that lane's kernel.

| Table | Key | Value | Indexes |
|---|---|---|---|
| `users` | `uid` | `name`, `email` (lowercased), `email_verified`, `image` (data URL ≤100 KB or `https` avatar URL), `github_login?`, `onboarding_completed_at?`, `preferences` (typed), `language?`, `created_at`, `updated_at` | `by_email` unique |
| `identities` | `(provider, account_id)`; provider ∈ `GitHub`, `Google` | `uid`, `scope`, `access_wrapped?`, `access_expires_at?`, timestamps. No refresh token: nothing refreshes a GitHub user token (§3.4). Google tokens are not stored: nothing uses them after sign-in. | `by_user (uid, provider)` |
| `auth.*` | — | The `auth` package's own tables from `auth.declare` (sessions, OIDC state, provider cache). Session principal = `uid`. [V `core/programs/auth/auth.hirsel:31`] | — |
| `session_meta` | session id (22 chars) | `uid`, `created_at`, `renewed_at`, `ip`, `user_agent` | `by_user (uid, created_at)` |
| `oauth_states` | state (43 chars) | `provider`, `pkce_verifier`, `callback_url`, `error_callback_url`, `link_uid?`, `browser_binding`, `expires_at` (10 min). GitHub only; Google uses `auth.begin_oidc`. | — |
| `email_codes` | lowercased email | `sealed_code`, `attempts` (≤5), `expires_at` (send + 300 s), `sent_at` | — |
| `email_rate` | `(kind, window_start)`; kind is `Otp(hmac(email))`, `InviteUser(uid)` or `InviteRepo(repo_id)` | `count` | — |
| `http_rate` | `(route_class, client_key, window_start)` | `count` | — |
| `allow_rules` | `(type, value)`; type ∈ `Email`, `Domain`, `Pattern` | `id`, `created_at` | — |
| `settings` | cell | `default_language`, `admin_emails` (from deployment config, read at start), `methods` (which of GitHub, Google and email sign-in are offered) | — |
| `installations` | `installation_id` | `account_id`, `account_login`, `account_type`, `selection` (`All`/`Selected`), `suspended`, `token_wrapped?`, `token_expires_at?` | `by_account` |
| `repos` | `repo_id` (GitHub's opaque id, u64) | `owner_id`, `owner`, `name`, `default_branch`, `installation_id?`, `epoch`, `reach?` (opaque, from `ensure`), `state` (`Live`/`Purging`/`Purged`), `last_opened_at`, `work` (`Idle`/`MaybeWork`/`PollAt(ms)`), `claim_open`, `claim_guard_ms` and `poked` (the one open `claim`, §2.7), `revoking` (member revokes still to reach the Repo, §2.6), `seq` (version counter for admissions and for `identify`) | `by_address (lower(owner), lower(name))` unique; `by_work` |
| `memberships` | `(repo_id, lowercased email)` | `uid?`, `version`. Derived routing index (D4). | `by_user (uid)`, `by_email` |
| `live_admissions` | `(uid, repo_id)` | `good_until_ms`, `version` | `by_repo` |
| `deliveries` | GitHub delivery id | `event`, `repo_id?`, normalized event (≤64 KiB), `state` (`Pending`/`Routed`/`Dropped`), `received_at` | `by_state` |
| `ops` | op id (ULID) | A Directory-orchestrated multi-step operation: `starter?`, a body (`Invite(repo, items with per-item progress)`, `RemoveCollaborator(repo, email)`, `DeleteAccount(uid, email, repos left)`, `PurgeRepo(repo)`), a phase (`Running(step)`/`Succeeded`/`Failed(reason)`), timestamps | `by_state` |
| `mail_outbox` | ULID | `to`, `template` (`SignInCode(sealed)`, `Invite(…)` or `Added(…)`: the template carries its own parameters), `locale`, `attempts`, `next_at`, `op?` | `by_next` |

Derived state, not stored: instance admin = `email_verified` and email ∈ `admin_emails`
(upstream rule, `isDeploymentAdmin`).

#### Typed views (live)

| View | Argument | Caller | Returns |
|---|---|---|---|
| `me` | — | signed-in | `AuthState`: user, `is_admin`, `profile_completed`, methods `{github, google, email}`, locale |
| `dashboard` | — | signed-in | Recently opened repos, shared projects (from `memberships`), installations summary |
| `account_settings` | — | signed-in | Linked identities, preferences, shared projects |
| `admin_users` | `(search, page)` | admin | Page of users with session counts; page size = upstream `ADMIN_PAGE_SIZE` |
| `admin_repos` | `(search, page)` | admin | Page of repos with collaborator counts |
| `admin_allowlist` | `(page)` | admin | Page of allow rules |
| `op` | op id | its starter | Progress and result of a multi-step operation |

#### Typed calls

Transact calls unless marked *granted* (`runner.granted`: an attempt that holds `Net` and
may call GitHub outside the transaction).

| Call | Kind | Purpose |
|---|---|---|
| `account.update`, `account.preferences`, `account.language`, `account.complete_onboarding` | transact | Profile and preferences |
| `account.unlink(provider)` | transact | Upstream's checks: session younger than 24 h, the identity exists, and the user has more than one identity (`allowUnlinkingAll: false`; email codes do not count as an identity) (§3.2) |
| `account.delete(email_confirmation)` | granted | Starts a `DeleteAccount` op (§3.6) |
| `admin.allow_add`, `admin.allow_add_emails`, `admin.allow_remove` | transact | Allowlist |
| `admin.revoke_all`, `admin.revoke_user(uid)` | transact | Session revocation; returns `signed_out` when it includes the caller |
| `admin.reset_cache(target)` | granted | Fans `cache_reset` to every live Repo |
| `repos.search(query, owner?)`, `repos.installations()`, `repos.branches(repo)`, `repos.branch_create(...)` | granted | GitHub discovery with the caller's own token |
| `repos.open(owner, name)` | granted | Admission (§2.6); returns `repo_id`, `PlaceKey`, `source` |
| `collab.invite(repo_id, emails)`, `collab.remove(repo_id, email)` | granted | Starts an op (§3.7) |
| `history(repo_id, branch, path, page)` | granted | GitHub commits for a path; not stored |

Note (F4, SPA pages): the pages call `admin_allowlist(search, page)` (upstream's allowlist search box), `repos.search(account, query)` with the account's `RepoAccount` record (installation id and collaborator-only flag), and `repos.from_template(account, name, template_owner, template_name)` (the dashboard's "use a template", granted, answers `owner, name, default_branch`); `account.delete` refuses a stale session with `PermissionDenied("reauthentication-required")`. Types in `web/src/place/directory-api.ts`.

Note (11027, iface): `iface.image_max_of(max_frame)` is the one frame bound both kernels page under, and `AuthError.OAuthCallback(CallbackFailure)` carries the §3.10 E5 codes `invalid_code`, `unable_to_get_user_info`, `email_not_found` and `internal_server_error`. `RepoCall.CollabRevoke(op, CollabMatch)` and the op body `RevokeCollaborators(CollabMatch, repos)` end the members of a repository whose installation was removed, or that was transferred, in the Repo's own transaction (D4), as upstream's `revokeCollaborators` does; §2.8 did not list it.

Note (11028, iface): `PushEvent.head_ms` is the push payload's `head_commit.timestamp`, so an entry's `commit_ms` is the head commit's date and not the delivery's arrival.

#### Raw HTTP routes

Raw routes exist where a cookie is set or cleared, where a third party calls, or where
bytes stream. Everything else is typed.

| Route | Purpose |
|---|---|
| `GET /`, `GET /assets/*`, any other `GET` without a file extension | `std.assets` + SPA fallback (§5.6) |
| `GET /api/session` | `AuthState`, `cache-control: no-store`; renews the session (§3.3) |
| `POST /api/auth/sign-in/social`, `GET /api/auth/callback/{github,google}` | OAuth (§3.4) |
| `POST /api/auth/email-otp/send-verification-otp`, `POST /api/auth/sign-in/email-otp` | Emailed code (§3.5) |
| `POST /api/auth/sign-out`, `POST /api/auth/unlink-account` | Session end, unlink |
| `GET /api/token?aud=<PlaceKey\|directory>` | Scoped token for a Hello (§2.6); `cache-control: no-store` |
| `GET /api/github-app/install` | Redirect to the GitHub App install page |
| `POST /api/webhook/github` | Webhook (§2.8) |
| `GET /api/media-preview/:owner/:repo/:branch/:name/*`, `PUT`/`DELETE /api/media/:repo_id/:branch/*` | Media bytes (§5.4) |
| `POST /api/account/deleted-local` | Local-data receipts check (§3.6) |
| `GET /api/health` | Liveness |

Every mutating raw route and every upgrade runs `auth.check_request` (cookie, `Origin`
equal to the configured origin, `Sec-Fetch-Site: same-origin`) [V
`core/programs/auth/browser.hirsel:23`].

#### Workers

All are trigger attempts with `Net + Tasks + Clock + Secret`, re-armed with rows, so a
restart resumes from the Store.

| Worker | Driven by | Does |
|---|---|---|
| `fanout` | `deliveries.by_state = Pending` | Routes a normalized `push`, branch `delete` or `workflow_run` to `Repo.ingest`, keyed by delivery id. A rename, transfer or default-branch change updates `repos` and is sent as `Repo.identify` |
| `github` | `repos.by_work` | For each repo with `MaybeWork` or a due `PollAt`: sends one `claim` with a 25 s lease, executes, completes and claims again; sets `Idle` when the claim answers `Idle` (§2.7 "The queue costs nothing while idle") |
| `mail` | `mail_outbox.by_next` | Sends through Resend; backoff; reports to the owning op |
| `ops` | `ops.by_state` | Advances multi-step operations and their compensations |
| `sweep` | `std.cron`, hourly | Deletes expired codes, rate windows, states, deliveries older than 7 days |

### 2.5 `Repo` Place

One per repository. Class `repos`, key `"r-" ‖ decimal(repo_id) ‖ "." ‖ decimal(epoch)`.
Grants: `Clock`, `Random`, `Tasks`, `places.Seed`. No `Net`, no `Secret`, no `Dir`
(its Store backing comes from the host).

#### Tables

| Table | Key | Value | Indexes |
|---|---|---|---|
| `identity` | cell | `repo_id` (from the seed at genesis), `facts?` (`owner_id`, `owner`, `name`, `default_branch`, `version`; absent until the first `identify`), `state` (`Live`/`Purged`) | — |
| `directory_keys` | cell | Directory issuer, Ed25519 verification keys, version (genesis from `Seed`) | — |
| `admissions` | `uid` | `name`, `image`, `email`, `email_verified`, `github_login?`, `source` (`User`/`Installation`), `version`, `good_until_ms` | — |
| `admission_floor` | `uid` | The highest `version` an `admit` or `revoke` of this user carried, so an older `admit` arriving late grants nothing; `forget` leaves the maximum | — |
| `access_seq` | cell | Counter for `activity` ids and `Membership` notice versions | — |
| `collaborators` | lowercased email | `uid?`, `name?`, `invited_by`, `created_at`, `installation_id`, `owner_id`, `role` (§3.7 Roles) | — (`forget` scans; a Repo has few members) |
| `branches` | branch | `head_sha`, `protected?`, `sync` (`Fresh(sha)`/`Syncing(target)`/`Failed(err)`), `synced_at` | — |
| `configs` | branch | `sha`, `version`, `config: Option[Config]`, `errors`, `checked_at`. The YAML text is not copied here: it is the `file_parts` of `.pages.yml` (area `Config`) | — |
| `tree` | `(branch, path)` | `sha`, `size`, `kind` (`File`/`Dir`), `area` (`Content(collection)`/`File(name)`/`Media(name)`/`Config`/`Other`), `parts` (number of `file_parts` rows; 0 when the text is not held) | `by_parent (branch, parent_path, name)` |
| `file_parts` | `(branch, path, n)` | ≤ 32 KiB of file text (`PART_MAX`); only for `Content`, `File` and `Config` areas, and only when the file is ≤ `FILE_MAX` | — |
| `entries` | `(branch, collection, path)` | `sha`, `fields` (the listing, sort and search fields the config names, as `(name, value)` pairs, ≤ 2 KiB), `parse_error?`, `commit_at?` | table `entry_order (branch, collection, parent, sort_key, path)`, kept by hand for the configured default sort (a declared index cannot key on a value read through the config) |
| `dir_meta` | `(branch, area, parent_path)` | `commit_sha`, `refreshed_at`, `status`, `error?` | — |
| `drafts` | `(uid, branch, entry_id)`; `entry_id` is `Entry(collection, path)`, `File(name)`, `New(collection, ulid)` or `Config` | `base_sha?`, `rev`, `state` (`Editing`/`Saving(op, rev)`/`Conflict(latest_sha)`), `updated_at`, `size`, and the number of parts in each slot | `by_user_recent (uid, branch, updated_at)` |
| `draft_parts` | `(uid, branch, entry_id, slot, n)`; slot ∈ `Base`, `Local`, `Latest` | ≤ 32 KiB | — |
| `visits` | `(uid, branch, visited_at)` | `entry_id`, `title`; trimmed to 50 per user and branch | — |
| `outbox` | op id (monotonic u64) | `uid`, `source`, `kind`, `branch`, `files` (count), `message`, `author` (`App` or a person's name and email), `state` (`Queued`/`Leased(until, holder)`/`Done(result)`/`Dead(reason)`), `attempts`, `not_before`, `created_at` | `by_state (state, op)` |
| `outbox_files` | `(op, file_no)` | `path`, `base?` (the blob the author saw; absent asserts the path does not exist), `change` (`Put(parts, size)`/`Remove`/`MoveFrom(old_path)`) | `by_path (path, op)` |
| `outbox_parts` | `(op, file_no, n)` | ≤ 32 KiB of submitted content | — |
| `activity` | `(branch, occurred_at, id)`; branch `""` is repo-wide | `kind`, `area`, `subject` (upstream's `resource`, a reserved word in Hirsel), `path`, `previous_path?`, `actor`, `actor_image`, `actor_id`, `title`, `commit_sha?`, `origin` | — |
| `action_runs` | run key | `ref`, `workflow`, `workflow_run_id?`, `action_name`, context, `status`, `conclusion?`, `html_url?`, `triggered_by`, `actor` (name and email when started), `inputs`, `failure?`, timestamps | `by_run_id` unique; `by_context` |
| `seen` | `(kind, key)` | The committed reply of a Directory entry, returned to a retry: delivery ids, `(uid, version)`, mirror batch ids, leases | — |

Note (11029, iface): `CollaboratorRow` and `CollabItem` carry the member's `Role` (`EntryOps`, `MediaOps`, action names; `iface.collaborator()` is upstream's collaborator), and `MediaAsk.path` is documented as the full repository path the policy checks.

View notes (K5, 11029): `shell`, `entry.read`, `file` and `configuration` are built by `kernel/repo/views.hirsel`. Each answers whole or refuses `TooLarge(image_max)`: `shell` when the branch list does not fit, an entry when its text and the caller's draft together do not. Decision: no paged text read, because every editor page needs the whole text; reversible by adding a parts view. `File(name)` names a fixed file in its default locale. Its file of another locale is the entry `Entry(name, path)`: the `file` view answers with that `id`, and that locale's draft, save and pending commit are under it, so a draft of one locale is never shown for another. The mirror gives each of a fixed file's per-locale paths the area `File(name)`, so their text is held. An absent fixed file answers `sha: None` and empty text when its item allows `create`, and is refused `Invalid("This file does not exist and creating it is disabled")` otherwise, as upstream's editor was (11034).

Mirror notes (K4): a tree node whose path is over 1,024 bytes or whose sha is over 64 hex characters is not mirrored. A mirror batch is idempotent by `(target, seq)` against the staged row and takes no `seen` row. `MirrorSeal` always leaves the branch `Fresh(target)`; a newer head re-queues a sync through `ingest`.

`FILE_MAX` = 512 KiB (D-limit, §2.10). Upstream's `collaborator_invite` token table has
no successor: a 3.x invite is membership by email, and the invitee signs in with a code
or Google.

#### Typed views

All are `query_as`: the Caller is the subject of the bound token, and every view first
reads `admissions[caller]` and, for `source = Installation`, `collaborators[email]`. That
read is in the view's read set, so deleting either row re-runs the view and ends it.

| View | Argument | Returns |
|---|---|---|
| `shell` | `branch` | Repo identity, branches, config status and typed navigation (collections, files, media roots), the caller's capability set as `permissions` (§3.7 Roles), sync status |
| `collection` | `(branch, name, folder, search, sort, dir, page, size ≤ 100)` | One page of `entries` rows plus `total` (§5.3) |
| `entry.read` | `(branch, entry_id)` | The `id` the entry is drafted under, its `path`, mirror text (parts), `sha`, the caller's draft header and parts, pending op state |
| `file` | `(branch, name, locale?)` | Same shape for a single-file content item, in `locale` when it keeps one file per locale (`None` is its default) |
| `media.list` | `(branch, name, folder, search, extensions?, sort, dir, page, size)` | One page of `tree` rows under a media root, without the files outside the root's `extensions` or the asked `extensions` (a field's picker), filtered before paging (11034) |
| `references` | `(branch, collection, search, page)` | Option rows for reference fields |
| `references_lookup` | `(branch, collection, field, values ≤ 25)` | The entries whose `field` (a listed field, `name` or `path`) is one of `values`: the options a reference field's stored values name |
| `translations` | `(branch, entry_id)` | Sibling entries by locale |
| `overview` | `branch` | The caller's drafts and recent visits |
| `collaborators` | — | Members (managers only): email, name, avatar, `Invited`/`Joined` and role |
| `configuration` | `branch` | Raw YAML parts, `sha`, parse errors, draft |
| `cache_status` | `branch` | `dir_meta` rows |
| `activity` | `(branch, before, size)` | One page |
| `actions`, `action_statuses` | `(branch, context)` | Configured actions and their latest runs |

Access notes (11038, 11040, 11041, proofs): `kernel/repo` owns `DraftTables`, `MirrorTables` and `AccessTables` as opaque types, so a Place holds a Repo's tables only to pass them back to an entry with the proof it takes; no Place reads or writes a table or cell. A body never sees a raw Caller: the Place registers every entry through `repo_kernel.transact_unrecovered` / `query_as`, which hand the body a scoped `Principal`. From it `caller` gives `Who` (the admitted user and its `Can`), `authorize(branch, ask)` gives `Allowed` (the user, the branch and the policy `Decision`; a purged Repo answers `Purged` first), and `directory` gives `Directory`. Each is scoped to the call and cannot be built outside the module. Draft and visit calls take the `Principal`, so a draft is keyed by the caller's own uid. `entry.save`, `entry.resolve`, `submit`, `action.run` and `cache_refresh` take `Allowed`; `submit` refuses a file the proof does not cover, and `action_cancel` authorizes `Run` of the run's own action itself. The mirror views (`collection_page`, `references_*`, `media_page`, `branches_page`, `cache_status`), `config_at` and `create_path` take `Who`. Every Directory-only entry takes `Directory` in its kernel signature: `start`, `identify`, `wake`, `admit`, `revoke`, `collab_*`, `forget_user`, `authorize_media`, `ingest_event`, `apply_batch`, `mirror_seal`, `branches_put`, `config_put`, `claim`, `claim_hold`, `complete`, `release`, `queued`, `outbox_*`, `purge`, `rotate_keys` and `cache_reset`. In `kernel/directory`, user entries (`account_*`, `unlink`, `delete_begin`, `shared_projects`, `accounts`, `dashboard`, `search`, `open`, `mint`, `invite`, `remove`) take a scoped opaque `Session` minted from `session_meta` and `users` by `session(tx, t, now_ms, sid)`, and admin entries (`allow_*`, `admin_*`) take a scoped opaque `Admin` minted by `admin(tx, t, s)`; no Directory entry trusts a caller-supplied uid. `e2e/dev/directory` registers every entry through its own opaque `Tables`, `Principal` and `Directory` adapters. Kernel dependents grant `[Dir, Clock, Random]` because runner@1's via forms reach them. No law mints a `Principal`: the laws that need private bodies are kernel/repo's own test sources (`kernel/repo/tests`, PROG-4), which register them through `transact_unrecovered` on a memory-backed Place (`runner.fixture`) and call each one in a session opened with the credential of the user or Directory it acts as, so the Place's adapter makes the `Principal` from the bound Caller as it does in production. The cross-kernel sim (`laws/sim.hirsel`) runs each Repo child as such a Place and calls it in the session of each step's Caller.

#### Typed calls (browser)

| Call | Purpose |
|---|---|
| `draft.put(key, expected_rev, patch)`, `draft.discard(key)` | Draft writes (§5.5). `patch` is `Whole(bytes)` or `Part{n, of, bytes}` |
| `entry.save(key, rev, message?)`, `entry.resolve(key, rev, merged)` | Enqueue a commit from a draft; resolve a conflict |
| `entry.create`, `entry.delete`, `entry.rename`, `entry.move`, `folder.create` | Structural content operations; each enqueues one outbox op. Rename with reference rewrites is one multi-file commit op |
| `entry.rename_plan(branch, collection, path, new_path)` | Compute call: which files a rename rewrites (the entry, then its translations) |
| `media.folder`, `media.rename`, `media.move`, `media.delete` | Media operations that carry no bytes |
| `config.save(branch, rev)` | Commit `.pages.yml` from its draft |
| `action.run(...)`, `action.cancel(run)` | Workflow dispatch and cancel |
| `cache.refresh(branch, scope)` | Enqueue a sync |
| `visit(branch, entry_id, title)` | Recently visited |

#### Directory-only entries

Admitted only for a Caller bound from a Directory bearer (`auth.mint_scoped`, issuer =
Directory, audience = this `PlaceKey`, action `directory`), verified in `bind_app` against
`directory_keys`. All are recovered transact entries with a key, so a retry returns the
committed reply.

| Entry | Key | Effect |
|---|---|---|
| `identify(RepoFacts)` | `version` | Sets `identity.facts` when `version` (the Directory's `repos.seq`) is newer. The first one queues `Sync(default_branch, Opened)` and `Branches`. Called after `ensure` on first open and whenever `repos` changes address or default branch |
| `admit(Admission)` | `(uid, version)` | Upserts `admissions[uid]` when `version` is newer; binds `collaborators[email].uid` when the email is verified and the row has none |
| `revoke(uid, version)` | `(uid, version)` | Deletes `admissions[uid]` |
| `collab_put(op, items)`, `collab_remove(op, email)`, `forget(uid, email)` | op id | Membership changes; emit `Membership` notices and `activity` rows. `collab_put` answers `Added` or `Duplicate` per email |
| `ingest(delivery, event)` | delivery id | Applies a webhook: `Push` (branch head), `BranchDelete`, `WorkflowRun` |
| `branches_put(heads, version)` | `version` | Replaces the branch list with GitHub's (the answer to a `Branches` item) |
| `mirror_apply(batch)` | `(branch, target, seq)` | One batch of ≤ 128 KiB of tree nodes and text parts. `Stage` rows wait for the seal; `Patch` rows replace the named paths at once (the latest text before a `Conflict`; an uploaded media file, attributed by `by`). Answers `Want`: the positions in the batch of the nodes whose text the Repo wants |
| `mirror_seal(branch, target)` | `(branch, target)` | Makes the staged tree the branch's tree, deletes every row it does not name, moves `branches.head_sha` and derives `entries` |
| `config_put(branch, sha, Option[Config], errors)` | `(branch, sha)` | Typed config for a config file revision. A typed config over 128 KiB is put as `None` with one error |
| `claim(within_ms)`, `complete(lease, result)`, `release(lease, not_before)` | lease | The S&R 3953 task queue [S] on queue `"directory"`. `claim` answers `Idle` or `Work(lease, until, item)`; `within_ms` is the lease it asks for; a lease is `(item, grant)` and `grant` changes at every claim. The shell keeps a claim that answered `Idle` while `claim_hold` gives a time (§2.7). `claim` re-checks the op's author still has access and marks it `Dead(Denied)` if not |
| `outbox_op(op)`, `outbox_files(op, from)`, `outbox_part(op, file_no, n)` | — | Reads of a leased op: its row, its files from `file_no = from` (as many as fit one reply), one content part |
| `authorize_media(uid, branch, media, path, verb, upload_key?, rename?)` (`rename`: the field's override of the root's policy, sent as the upload's `rename` query value) | — | Read: policy decision, the repository path after the rename policy, the blob there now, and for a write the commit message and author |
| `cache_reset(scope)`, `keys(keyset, signature)`, `purge(op)` | op id / version | Admin reset; key rotation signed by a key of the current set; D12 |

`iface.RepoCall` is the union of these with their arguments and `iface.RepoReply` the union
of their replies. A reply is one call reply, at most `runner.REPLY_CEILING` = 52,376 B
(§2.10), so no reply carries a list that grows with the repository: the wants of a batch
are positions, and an op's files are read in pages.

#### Effects

The kernel returns effects as data and the shell writes them in the same transaction.
A Repo kernel returns `iface.RepoEffect`: `Queue(DirectoryItem)` or `Wake(at_ms)` for
lease expiry. It has no other variant, so a Repo kernel cannot ask for the network (D1).
`DirectoryItem` is `GitHubOp(op)`, `Sync(branch, reason)`, `Branches`,
`ParseConfig(branch, sha)`, `Membership{email, uid?, present, version}` or
`Touched(last_opened_ms)`. The Directory's kernels return `iface.DirectoryEffect` (§2.9).

### 2.6 Browser to Place wiring and capability propagation

**URLs.** The SPA's own routes are unchanged (`/github/$owner/$repo/$branch/…`).

| What | URL | Place | Credential |
|---|---|---|---|
| Static app | `/`, `/assets/*` | Directory raw | none |
| Session, OAuth, codes, media, token | `/api/*` | Directory raw | cookie |
| Directory wire | `wss://<origin>/hirsel` | Directory | scoped token, audience `directory` |
| Repo wire | `wss://<origin>/place/<PlaceKey>/hirsel` | Repo | scoped token, audience `<PlaceKey>` |

**Session cookie.** Created by `auth.create`: 22-character id, `.`, 43-character secret
[V]. Sent as `__Host-pagescms_session; Path=/; Secure; HttpOnly; SameSite=Lax;
Max-Age=604800`. It is presented only to Directory raw routes.

**Opening a repository.**

```
SPA route /github/acme/site/main
 1. directory.repos.open("acme","site")                       (granted call)
      a. repos.by_address → repo_id; on a miss resolve through GitHub (user token, else
         App JWT GET /repos/acme/site/installation), then check the id matches
      b. admission: user token → GET /repositories/{id} → permissions.push  ⇒ source User
                    else memberships[(repo_id, email)] and email_verified    ⇒ source Installation
                    else Refused(PermissionDenied)  ("You do not have permission to access …")
      c. provision(repo_id) → places.ensure(...) on first open (§2.9); store reach
      d. returns {repo_id, place_key, source}
 2. openPlace("/place/<place_key>/hirsel", { credential })
      credential(): GET /api/token?aud=<place_key>
        Directory, in one transaction: verify cookie session; repeat step b from its cache
        (re-checked against GitHub when older than 60 s); version = ++repos.seq;
        write live_admissions
        then: Repo.admit(Admission{…, version, good_until_ms = now + 300 s})   keyed (uid, version);
              its answer has the Repo's queue claimed (§2.7)
        then: auth.mint_scoped(signer, EdDSA, Scope{issuer, audience: place_key, action: "repo"},
                               session, ttl 300 s)  → compact token as the response body
 3. Repo bind_app: auth.scoped_credential verifies key, issuer, audience, action;
      Caller = (issuer 3, subject = uid); expiry forwarded to the Runner
 4. every Repo view and call reads admissions[caller] (and collaborators[email]) itself
```

`auth.bind_scoped` gives a digest as the default subject, so the Repo's `bind_app` maps
the token's principal to `uid` explicitly, as the `auth` README's binder example does [V
`core/programs/auth/README.md` "Scoped bearer credentials"].

When the token expires the Runner closes the binding with 4401 and the SDK asks
`credential()` again [V sdk.md "Shared client runtime"], which re-runs admission. An open
tab therefore re-proves access at most every 300 s.

**Revocation and removal.**

| Event | Mechanism | Latency |
|---|---|---|
| Sign-out, admin revoke, session expiry | `auth.revoke_and_notify` in the Directory; `Repo.revoke(uid, version)` to each repo in `live_admissions.by_user`; the Repo deletes `admissions[uid]`, every view of that Caller re-runs and ends, and the watched binding closes 4401 at its next probe (≤100 ms apart while idle [V RUNNER-SPEC §3]) | Normal: under a second. Worst case, if the Directory cannot reach the Repo: token expiry, ≤ 300 s |
| Collaborator removed | `collab_remove` deletes `collaborators[email]` in the Repo. Streams end at that commit. The Directory drops `memberships` and `live_admissions`, so no new token is minted | At the commit |
| Installation deleted, repository taken out of it, or transferred | Webhook → `RevokeCollaborators` op → `collab_revoke` in each Repo, which deletes the members that grant covered. From the webhook's commit until the Repo answers (`repos.revoking`), membership admits nobody to that repository, so no new token is minted for a member the index still names. The `collab_revoke` waits for the answer to any invite's `collab_put` to that repository, which is sent under the installation and owner the invite began with, and no invite starts meanwhile: an invitation the event overtook ends with the other members | Normal: under a second. Worst case, if the Directory cannot reach the Repo: token expiry, ≤ 300 s |
| GitHub push access lost (direct user) | Found at the next token mint (≤ 300 s), or immediately when a GitHub write answers 403/404, which makes the executor complete the op `Denied` and call `revoke` | ≤ 300 s |
| Account deleted | `DeleteAccount` op: revoke everywhere, then `forget(uid, email)` in each repo of `memberships.by_user` | Op completion |
| Repository deleted on GitHub | Webhook → `PurgeRepo` op → `Repo.purge` | Op completion |

Upstream's worst case for a revoked session is its 60 s cookie cache
(`SESSION_CACHE_SECONDS`). The port's normal case is faster and its worst case is 300 s.
That is the one bounded security deviation; it can be shortened by lowering the token
lifetime at the cost of a reconnect per lifetime.

**Two Places in React.** `useLive` reads the nearest `PlaceProvider` and takes no Place
argument [V `packages/hirsel-react/src/live.ts:66`]. Providers nest, so the SPA wraps the
app in the Directory provider and each repository route in a Repo provider, and wraps the
few Directory-bound widgets inside a repository page (account menu, repository switcher)
in a small `<InDirectory>` component that re-provides the Directory. No adapter change is
needed.

### 2.7 Directory to Repo and back

- **Directory → Repo:** a wire client per Repo, opened on demand, Hello credential =
  `auth.mint_scoped` bearer with action `directory`. Base URL = `repos.reach`, which is
  data; no code inspects its shape.
- **Repo → Directory:** never a connection. A Repo writes queue items; the Directory
  `github` worker claims them. The Directory knows which Repos may have work without
  holding 10,000 sessions: it claims a Repo when the answer to a call that can queue an
  item arrives (`admit`, `identify`, a routed `ingest`, an op step), after each item it
  was handed, and when a retry in a `PollAt` row is due.
- **The queue costs nothing while idle.** A `claim` that answers `Idle` says the Repo has no
  work and cannot come to have any before the Directory calls it again; the Directory then
  sets `repos.work = Idle` and sends nothing until it has a reason above. To make that true
  the Repo's shell does not answer `Idle` while the Repo can come to have work by itself:
  `claim_hold` gives a time while an item is leased or waits for its release time, or
  else while a Caller's admission is good. The shell keeps the claim, runs it again at that
  time and after every commit that returned a `Queue` effect, and answers when it yields
  `Work` or there is no hold. A Repo keeps one claim; a newer one closes the connection of
  the older. The Directory's shell does not time out a claim the Repo has taken, and
  reports a closed connection as `Unreachable`. So an item is claimed when it is queued,
  and an item whose `Work` answer was lost, or whose holder died, is claimed again when
  its lease ends (25 s), by the claim the Repo keeps or by the retry 30 s after the
  failure: the bound is the lease, and no timer runs for a Repo nobody uses.
  One claim is open per Repo. An answer the Directory hears while a claim is open
  (`repos.poked`) has the queue claimed once more after that claim's `Idle`, since the
  `Idle` may have been read first. A claim with no answer after `ADMISSION_MS + 30 s` is
  taken for lost and sent again; a Repo keeps a claim that long only while it holds an
  item that is not due.
- **Executor rules** (ported from `src/server/access/repository.ts` [V]): a `User`-source
  op runs with that user's unwrapped token; an `Installation`-source op runs with the
  installation token. A single-file write rejected for the user token is retried once with
  the installation token when the author is also a collaborator. Before any installation
  call the executor checks the repository id and owner id still match the address, and
  refuses with "The repository at this address changed. Reload before continuing."
- **Results:** `complete(lease, Op(result))` where `result` is
  `Committed{commit_sha, files}`, `Dispatched(run_id?)` or `Cancelled` for the two action
  ops, `Conflict(path, latest_sha)` preceded by a `Patch` `mirror_apply` of the latest
  text, `Denied`, or `Rejected(reason)` for a failure no retry can fix (GitHub 422, a
  missing workflow), which ends the op `Dead`; or `release(lease, not_before)` for a
  retryable failure (secondary rate limit, 5xx, network). Every other item ends
  `complete(lease, Done)`.
- **Repository facts.** The seed holds only what never changes for `(repo_id, epoch)`
  (§2.9). Owner, name and default branch reach a Repo through `identify`, versioned by
  `repos.seq`, so a rename is one Directory write and one keyed call, not a webhook the
  Repo has to interpret.

### 2.8 Webhook fan-out

`POST /api/webhook/github`, statuses as upstream [V `src/server/github/webhook-response.ts`]:

| Step | Behaviour |
|---|---|
| Not configured | `503 {"error":"GitHub webhooks are not configured"}` |
| Body over 10,000,000 B | `413 {"error":"Payload too large"}` (route `body_max`) |
| Signature | `secret.verify_hmac_sha256` of the raw body against `X-Hub-Signature-256`, once, in the Directory. Failure: `401 {"error":"Invalid signature"}` |
| Missing `X-GitHub-Event` / bad JSON | `400` with upstream's messages |
| Accept | One transaction: insert `deliveries[X-GitHub-Delivery]` with the normalized event (a duplicate id changes nothing), apply Directory-level effects. Then `200 {"accepted":true}` |

Normalization keeps only what the kernels use: event, action, repository id and names,
installation and account, `ref`, `before`, `after`, per-commit added/modified/removed
paths (when more than 3,000 paths, or when they would take the event over 64 KiB, a
`truncated` flag that forces a tree sync), and the `workflow_run` fields. The result is
`iface.Event`; a verified delivery nothing uses is `Other` and is stored `Dropped`.

| Event | Directory | Repo (`ingest`) |
|---|---|---|
| `installation`, `installation_repositories`, `installation_target` | `installations`, `repos.installation_id`, owner rename | — |
| `repository` renamed / transferred / default branch edited | `repos`, `by_address`, `++repos.seq` | `identify` with the new facts |
| `repository` deleted | `PurgeRepo` op; `memberships` rows deleted | `purge` |
| `push` to a branch | — | New head → `Sync` item; a change to `.pages.yml` → `ParseConfig` item |
| `delete` of a branch | — | Branch rows removed |
| `workflow_run` | — | `action_runs` |

An event for a repository with no `repos` row is marked `Dropped`. A webhook never
creates a Place: only an admitted user opening a repository does.

Upstream answers `push` before processing finishes and other events after. The port
answers every event after the durable `deliveries` commit, which is at least as strong.

### 2.9 `places.ensure`, and building both kernels before 9021

**Target [S `docs/spec/capabilities.md:221-248`, launch.md "Place classes"].** The
Directory's host group declares one class:

```
places: [(param: "repos", template: <Repo program>, grants: [Clock, Random, Tasks],
          children: <limit>, memory_bytes: <per child>, retire: Keep)]
```

The Directory calls `places.ensure` in exactly one function:

```hirsel
fn provision(p: places.Places, repo_id: u64, epoch: u32, seed: Bytes)
    -> Result[places.Reach, Provision]
// key  = "r-<repo_id>.<epoch>"
// seed = encode(iface.Seed{ repo_id, epoch, issuer, directory_store, genesis_key (32 bytes), origin })
```

| `ensure` answer | Directory behaviour |
|---|---|
| `Created(reach)`, `Exists(reach)` | Store `repos.reach` (idempotent); `identify`; continue |
| `Full(limit)`; limit is `Class(n)`, `Tenant(bytes)`, `KeyBytes(n)` or `SeedBytes(n)` | `Class` and `Tenant`: refuse with `Capacity`; the SPA shows "This server is at capacity"; shown on the admin page. `KeyBytes` and `SeedBytes` cannot happen for this key and seed: a bug, handled as `Conflict` |
| `Conflict` | Same key, different seed: a bug. Refuse the open with `Unavailable`, log, count |
| `Gone` | Refuse with `Retired`. Not reached under `retire: Keep` |
| `Denied` | The Directory's `Places` grant does not cover class `repos`: a deployment fault. Refuse with `Unavailable`, log, count |
| `Unavailable` | The host could not answer now. Refuse the open with `Unavailable`; the next open retries |

These seven are the answer union of `places.ensure` in the frozen S1 spec (`18c5fa03`,
`capabilities.md` CAP-5: `Ensured = Created | Exists`, `Refused = Full(Limit) | Conflict |
Gone | Denied | Unavailable`), copied into `iface` as `Ensured` and `EnsureRefused` with
iface's own `PlaceKey` and `Reach`, because `places.PlaceKey` is opaque and the kernels
and the sim must not need the `places` package.

The Repo reads `places.seed_bytes` at every start and writes `identity` and
`directory_keys` at genesis only. Key rotation is the `keys` entry signed by the previous
key, so the seed never changes and `ensure` never answers `Conflict` for a rotation.

**Wave 1 needs none of 9021, 3960, 3953 or 9012.** The structure that makes this true is
Fank's, verified in `kernel/`, `laws/sim.hirsel` and `laws/repo_sim.hirsel` at `77a89fd`:

1. **Pure kernels.** Every operation is
   `fn(mut tx: store.Tx, t: Tables, now_ms: u64, input: I) -> Result[List[Effect], Refusal]`.
   No grant, clock, randomness, network or `places` value reaches a kernel. Ids and codes
   that need randomness arrive in the input.
   The `Refusal` in `iface` is what crosses the wire; a kernel that also needs
   `store.Error` wraps the two in a type of its own.
2. **Effects are data.** A Repo kernel returns `RepoEffect` (§2.5). A Directory kernel
   returns `DirectoryEffect`: `EnsureRepo(ticket, seed)`, `CallRepo(ticket, repo_id,
   RepoCall)`, `GitHub(ticket, request)`, `Token(ticket, ask)`, `SendMail(ticket, mail)`,
   `Wake(at)`. The `ticket` is bytes the kernel chooses; the shell hands it back unread
   with the `Answer`, so the kernel finds the row the answer belongs to. A GitHub request
   is HTTP-shaped (`host`, `method`, `path`, `query`, `body`, `cred`), built and decoded
   by `github/`, and its credential is `Anonymous`, `AppJwt` or `Wrapped(blob)`: the
   stored wrapped token, which only the executor unwraps. Obtaining a token is its own
   effect because the executor must wrap the new token before a kernel sees the answer
   (`TokenGrant{wrapped, scope, expires_ms}`).
3. **One sim.** `laws/sim.hirsel` holds one Directory kernel and N Repo kernels on
   `memory@1` stores with a virtual clock and a seeded scheduler. It implements
   `EnsureRepo` by creating a store and returning a reach, with the seven answers above
   written from the frozen S1 spec (`18c5fa03`), and it implements the queue as
   `claim`/`complete`/`release` kernel inputs. A crash discards volatile state and rebuilds
   from rows. GitHub and mail are models written from their API documentation, not from
   the code under test.
4. **Shells come later.** `places/directory` and `places/repo` are thin: they bind
   credentials, run kernels in entries, and turn each effect into a trigger row, queue
   item or `places.ensure` call. They are M1 work and are the only code that waits for
   the lanes in §6.1.

**Dev before the harness provider (S&R 3960) lands:** the Repo program runs alone under
`hirsel dev` with a dev starter token (`hirsel dev token`) and a seed file, and a
test-only executor process plays the Directory side of the queue against the fake GitHub
server. This is the M0 browser gate (§6.3). It uses no code that ships.

### 2.10 Limits that shape the design

| Limit | Value | Source | Consequence |
|---|---|---|---|
| Store value | 16,711,680 B | [V] `VALUE_LIMIT` | Media never in a Store (D7) |
| Wire frame | `socket.max_frame` 256 KiB default | [V] RUNNER-SPEC Settings | Directory → Repo batches ≤ 128 KiB (`BATCH_MAX`) |
| Largest call item | `min(max_frame − 12, place.call_window.item_bytes (786,432 default), pool)` | [V] §3.1 | `draft.put` uses `Part` above 128 KiB |
| Call reply | `REPLY_CEILING` = ⌊(262,144 − 24)/5⌋ − 48 = 52,376 B | [V] §1.3 | Lists are views or paged calls, never one reply. Text moves in ≤ 32 KiB parts (`PART_MAX`), because the executor reads an op's content one part per call reply |
| Publication budget | 1 MiB per session, 128 subscriptions | [V] Settings | `FILE_MAX` = 512 KiB; pages ≤ 100 rows × ≤ 2 KiB |
| Query cover | 16 spans, 2³⁰ steps | [V] Settings | Listing views scan one collection span |
| Scoped token | ≤ 300,000 ms and ≤ session expiry | [V] `auth/token.hirsel` | Re-admission interval |
| Raw route body | 1 MiB default, per-route override | [V] http.md | Webhook 10 MB, media 20 MB overrides |

A text file above `FILE_MAX` is listed but opens read-only with a link to GitHub.
Upstream's 30 MiB bound on entry requests is a transport ceiling, not a product promise;
this is recorded as deviation P4 in §3.9. Whether one row of 32 KiB and a 512 KiB view
deliver at default settings is spike S2 (§6.2).

---

## 3. Authentication: 1:1 parity matrix

Upstream facts in this section are **[V]** from `src/server/auth/*`,
`src/server/account/*`, `src/server/collaborators/collaborators.ts`,
`src/server/github/app.ts`, `src/server/csrf.ts` and
`docs/development/authentication.md` at `e23a34b`, unless marked. Better Auth's own
behaviour under upstream's configuration is **[V]** from the published npm tarballs
`better-auth@1.7.25` (the version pinned in upstream `package.json:305`),
`@better-auth/core@1.7.25`, `better-call@1.4.5` and `@better-fetch/fetch@1.3.3` (lane
W0-d, 2026-12-01). Citations are `ba:` = `better-auth/dist/`, `core:` =
`@better-auth/core/src/`, `bc:` = `better-call/dist/`, `bf:` = `@better-fetch/fetch/dist/`,
`up:` = upstream at `e23a34b`. §3.10 has the full list.

The SPA's sign-in code keeps its call shape. `src/client/api/auth.ts` (8 lines, a Better
Auth client) is replaced by a module of the same exports (`signIn.social`,
`emailOtp.sendVerificationOtp`, `signIn.emailOtp`, `signOut`, `unlinkAccount`) that
`fetch`es the same paths and returns the same `{data, error: {code, message}}` shape, so
`sign-in-form.tsx`, `user-settings.tsx`, `account-menu.tsx` and `delete-account.tsx`
change only their import.

### 3.1 Providers and configuration

| Upstream | Port |
|---|---|
| Methods offered = providers configured: GitHub (`GITHUB_APP_CLIENT_ID/SECRET`), Google (`GOOGLE_CLIENT_ID/SECRET`), email code (an email provider exists) | Same rule, from the Directory's deployment config and which `Secret` grants are present. `AuthState.methods` is unchanged. |
| `BETTER_AUTH_URL` is the one public origin; loopback accepts any port | `origin` in deployment config → `auth.browser_origin` (https only [V]); the dev profile allows loopback. |
| `BETTER_AUTH_SECRET` (≥32 chars) derives the token-encryption key, signs local-data receipts and rate keys | Three separate `Secret` grants (§4.3): token KEK (`wrap`), receipt and rate MAC key (`hmac`), email-code AEAD key. No key derivation in the program. |
| `ADMIN_EMAILS`, `PAGESCMS_DEFAULT_LANGUAGE`, invite limit variables, `PAGESCMS_REQUIRE_ACCESS_POLICY` | Deployment config fields of the same meaning. |

### 3.2 Endpoints

"Raw" = Directory raw HTTP route. "Call" / "View" = typed entry on the named Place.

| Upstream endpoint | Port | Parity notes |
|---|---|---|
| `GET /api/session` | Raw, same path | Same JSON: `locale`, `localDataReceipt?`, `profileCompleted`, `user{id,name,email,image,githubUsername}`, `isAdmin`, `methods`. `cache-control: no-store`. The SPA also subscribes to `Directory.me` so a revoked session updates the UI without a poll. |
| `POST /api/auth/sign-in/social` `{provider, callbackURL, errorCallbackURL, disableRedirect}` | Raw, same path | Returns `{url}`. Writes `oauth_states` (GitHub) or `auth.begin_oidc` (Google). `callbackURL` passes upstream's `getSafeRedirect` rule (same-origin path only). |
| `GET /api/auth/callback/github`, `/google` | Raw, same paths | Same registered redirect URIs. Flow in §3.4. |
| `POST /api/auth/email-otp/send-verification-otp` | Raw, same path | §3.5 |
| `POST /api/auth/sign-in/email-otp` | Raw, same path | §3.5 |
| `POST /api/auth/sign-out` | Raw, same path | `auth.revoke_and_notify`; cookie cleared with `Max-Age=0`; `Repo.revoke` fan-out (§2.6). |
| `POST /api/auth/unlink-account` `{accountId}` | Raw, same path | Deletes the identity and its wrapped tokens. Upstream [V]: needs a session created < 24 h ago (`freshAge` 86400 s), else 403 `SESSION_NOT_FRESH`; refused with 400 `FAILED_TO_UNLINK_LAST_ACCOUNT` "You can't unlink your last account" when the user has exactly one `account` row, even though email codes still work for that user (email-code users have no `account` row); unknown id → 400 `ACCOUNT_NOT_FOUND` [`ba:api/routes/account.mjs:272,286-288`, `ba:api/routes/session.mjs:334-346`, `ba:context/create-context.mjs:149`]. Port keeps the same three checks and codes. |
| Disabled upstream: `/email-otp/check-verification-otp`, `/email-otp/verify-email`, `/email-otp/request-password-reset`, `/forget-password/email-otp`, `/email-otp/reset-password`, `/email-otp/request-email-change`, `/email-otp/change-email`, `/get-access-token`, `/refresh-token` | Not routed: 404 | Same reachable surface. No endpoint returns an OAuth token to the browser. |
| `GET /api/github-app/install` | Raw, same path | Redirect to `https://github.com/apps/<name>/installations/new`. |
| `GET /api/account/settings`, `GET /api/account/shared-projects` | View `Directory.account_settings` | |
| `DELETE /api/account/shared-projects` | Call `Directory.collab.remove(repo_id, own email)` | Leaving a shared project. |
| `PATCH /api/account`, `GET/PATCH /api/account/preferences`, `PATCH /api/account/language` | Calls `Directory.account.*` | Name ≤120 chars; picture PNG/JPEG/WebP cropped in the browser to 256×256 WebP, validated ≤100 KB, stored as a data URL in `users.image`. Language also written to the locale cookie by the SPA as today. |
| `DELETE /api/account` | Call `Directory.account.delete` | §3.6 |
| `POST /api/account/deleted-local` | Raw, same path | §3.6 |
| `GET/POST /api/admin/allowlist`, `GET /api/admin/dashboard`, `POST /api/admin/actions` | Views `admin_*`; calls `admin.*` | Admin = verified email in `ADMIN_EMAILS`, checked in each entry's own transaction. `revoke-all` and revoke-user return `signedOut`. |
| `GET/POST/DELETE /api/collaborators` | View `Repo.collaborators`; calls `Directory.collab.invite` / `collab.remove` | §3.7 |
| `POST /api/webhook/github` | Raw, same path | §2.8 |

Non-auth endpoints are mapped in §5.2.

### 3.3 Sessions and cookies

| Rule | Upstream | Port | Regression? |
|---|---|---|---|
| Cookie | `__Secure-better-auth.session_token` = `<32-char token>.<HMAC-SHA256 signature>`; `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800`. On a loopback origin (`authBaseUrl` passes `protocol: 'http'`) there is no prefix and no `Secure`. Sign-out sends `Max-Age=0` for `session_token`, `session_data` and `dont_remember`. `dont_remember` is never set upstream (only email/password `rememberMe:false` sets it). **[V]** §3.10 C1–C4 | `__Host-pagescms_session`, `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800` | No. The name is not user-visible. `__Host-` adds a host-only guarantee. |
| Cookie cache | `__Secure-better-auth.session_data`, same attributes, `Max-Age=60` (`SESSION_CACHE_SECONDS`, Better Auth default 300); `compact` strategy: base64url JSON `{session, expiresAt, signature}` with an HMAC-SHA256 under the secret, chunked as `.0`, `.1`… when large. While it is valid, `getSession` answers from it without reading the database. **[V]** §3.10 C2, S3 | None. The Directory reads its own Store on every request. | Stricter: no 60 s window on Directory routes. |
| Lifetime | `expiresIn` 604800 s, `updateAge` 86400 s (Better Auth defaults; upstream overrides neither). Sliding: a `getSession` that reads the database (the cookie cache is absent or expired, so at most once a minute) with `expiresAt − 7 d + 1 d ≤ now` sets `expiresAt = now + 7 d` and re-sends `session_token` with `Max-Age=604800`. The token is **not** rotated (same row, same value). Upstream calls `auth.api.getSession` on every request that needs the user. **[V]** §3.10 S1–S4 | 7 days, renewed by `GET /api/session` when `renewed_at` is older than 1 day | Needs gap G2 (§7.1). `auth.create` takes a fixed `ttl_ms` and nothing on `origin/main` extends a session [V `auth.hirsel:71`]. |
| Session creation checks | `assertUserCanSignIn` re-checks the allowlist on every session creation | Same check in the transaction that calls `auth.create` | No |
| CSRF | `Sec-Fetch-Site` must be `same-origin` when present; `Origin` must equal the configured origin when present; else `Referer`; a request with neither is allowed only with `Sec-Fetch-Site: same-origin` | `auth.check_request`: a mutation or upgrade *requires* `Origin` match and `Sec-Fetch-Site: same-origin` [V `browser.hirsel:23`] | Stricter. A non-browser client that sent neither header and relied on `Referer` is refused. No supported upstream flow does that. |
| WebSocket | none upstream | `Origin` checked by the registrant's `OriginPolicy`; Caller bound from a scoped token, never from the cookie | New surface, covered by §2.6 |
| IP and user agent | Stored on the session | `session_meta` | No |
| Client IP header | Optional `clientIpHeader` | Runner trusted-proxy prefixes (`PlaceConfig.proxies` [V `runner.hirsel:128`]) | Same purpose |
| Revocation | Session rows deleted; other servers notice within the cookie cache | §2.6 table | Bounded deviation P1 |

### 3.4 OAuth flows

**GitHub** (a GitHub App's user authorization; scope sent `read:user user:email repo user:email`, because upstream adds `repo user:email` to Better Auth's default `read:user user:email` [V `core:social-providers/github.ts:76-80`, `up:src/server/auth/index.ts:178`]. The port sends `read:user user:email repo`):

| Step | Upstream | Port |
|---|---|---|
| Start | 32-char state; a `verification` row (identifier from the state, 600 s) holds `{callbackURL, codeVerifier (128 chars), errorURL, …}`; the state is also set as a signed cookie `__Secure-better-auth.state`, `Max-Age=300`, same attributes as the session cookie. The callback requires the cookie to equal `state`, then expires it and deletes the row. PKCE lives only in the row, never in a cookie. Returns the authorize URL. **[V]** §3.10 C5 | `oauth_states` row (10 min), state bound to a short-lived `__Host-pagescms_oauth` cookie; returns the URL |
| Callback | Exchange code; read profile and emails | `POST https://github.com/login/oauth/access_token` with the client secret as a `Sealed(secret, Form)` body segment; `GET https://api.github.com/user` and `/user/emails` |
| Email | `requireEmailVerification: true`; unverified → `email_not_verified` | Same error code to `errorCallbackURL` (default `/auth/error`) |
| Allowlist | Not allowed → `access_denied`, "This email address is not allowed to sign in." | Same code and message |
| User | Created with name (`name ?? login`), image `avatar_url`, `githubUsername: login`; `overrideUserInfoOnSignIn: false` | Same; an existing user's name and image are not overwritten |
| Linking | Enabled; `trustedProviders: []`; `updateUserInfoOnLink: false`. **[V] Correction:** `trustedProviders: []` does *not* turn off implicit linking. A sign-in whose provider email matches an existing user without that identity **links** when the provider marks the email verified and the local user is verified (`requireLocalEmailVerified` defaults to true). Otherwise it redirects to the error URL with `?error=account_not_linked` (no description). For GitHub, "verified" is the `/user/emails` entry equal to the profile email (the primary when the profile email is null). The settings page's "Connect GitHub" calls `signIn.social`, which never carries the session's user, so it follows the same email rule: a GitHub account whose email differs from the user's signs in as, or creates, a *different* user. §3.10 L1–L4 | Same email rule: link when both emails are verified, else `account_not_linked` to `errorCallbackURL`. A callback started while signed in links the identity to the session's user, whatever its email (deviation P10). |
| Tokens | Access/refresh/id tokens encrypted with AES-GCM under a key derived from the app secret. Columns: `access_token`, `refresh_token`, `id_token`, `access_token_expires_at`, `refresh_token_expires_at`, `scope` [V `up:src/server/db/schema.ts:63-68`]. Every GitHub sign-in overwrites the tokens and expiries (`updateAccountOnSignIn` default). **[V] U9: nothing refreshes a GitHub user token.** Better Auth refreshes only inside `/get-access-token` and `/refresh-token`. Both are disabled upstream, and upstream never calls `auth.api.getAccessToken` or `refreshToken`. Once `access_token_expires_at` has passed, upstream's reader throws "GitHub credentials have expired. Reconnect GitHub." [`up:src/server/auth/oauth-account.ts:115-116`]. §3.10 G1–G3 | `secret.wrap` under the token KEK (§4.3). The id token is not stored. Same no-refresh rule and same message. `identities` has no refresh columns (§2.4). |
| After session | `syncGitHubProfile`, best effort | Same, as a non-blocking follow-up in the callback attempt |

**Google** (scope `openid email profile`, default scope disabled):

`auth.begin_oidc` → redirect → `auth.exchange_oidc` (code for id token at
`oauth2.googleapis.com/token`) → `auth.finish_oidc` (signature against the cached JWKS,
issuer, audience, nonce, expiry) [V `core/programs/auth/{oidc,exchange}.hirsel`]. The
email must be verified (`email_verified` claim), then the same allowlist, user and
linking rules as GitHub. The port verifies the id token and does not call the userinfo
endpoint, so the outbound hosts are `oauth2.googleapis.com` and the JWKS host (§4.2).

The `auth` package has OIDC and passkey ceremonies but no plain OAuth 2.0 code flow, so
the GitHub state table and exchange are port code (about 200 lines [E]). Not a blocker;
it could move into `auth` later.

### 3.5 Emailed code

| Rule | Upstream | Port |
|---|---|---|
| Request body | `{type: "sign-in", email}`; email lowercased and validated; else 400 "Invalid sign-in email" | Same |
| Per-recipient limit | 3 sends per 10 min, key `HMAC-SHA256(secret, "auth-email-rate\0" + email)`; over → 429 "Too many sign-in emails; try again later" | `email_rate[Otp(hmac)]` with the same window, count, status and message; the MAC is `secret.hmac_sha256` under the MAC key |
| Enumeration | An email not on the allowlist gets `{success: true}` and no mail, *after* the rate limit is consumed | Same order |
| Code | 6 digits `0-9`, 300 s, 5 attempts, stored encrypted as `<sealed code>:<attempts>` under identifier `sign-in-otp-<email>`. A resend while the code is unexpired and has fewer than 5 attempts reuses the code **and resets its expiry to now + 300 s**; otherwise a new code replaces it. Extra send limit: Better Auth's own 3 per 60 s per client IP on `/email-otp/send-verification-otp` (§3.9). **[V]** §3.10 O1–O3 | `email_codes`: code from `Random`, sealed with `secret.aead_seal` under the code key, opened to resend and to compare. Reuse requires a recoverable code, so it is sealed, not hashed. |
| Verify | Expired code → 400 `OTP_EXPIRED` "OTP expired" (row deleted). Wrong code → 400 `INVALID_OTP` "Invalid OTP", attempts + 1, original expiry kept. No row (never sent, already used, address not allowed, so no code was stored) → 400 `INVALID_OTP`. A verify when 5 wrong attempts are already recorded → **403** `TOO_MANY_ATTEMPTS` "Too many attempts", and the row stays deleted, so later tries get `INVALID_OTP`. A correct code consumes the row. An existing user later removed from the allowlist → 403 `{message: "This email address is not allowed to sign in."}` with no `code` (session-create hook). **[V]** §3.10 E1–E4 | Same codes, statuses and messages, including the 403 for `TOO_MANY_ATTEMPTS`. A verified code creates the user if new (allowlist checked at user creation), sets `email_verified`, creates the session. |
| Mail | Resend, SMTP or Cloudflare plugin; locale from the locale cookie, then `Accept-Language`, then default | Resend from `mail_outbox`; same locale rule; same templates (the strings move from TypeScript to the Directory's catalogs). SMTP: gap G3. |
| Send failure | Error to the user | The send for a code is attempted inline once before answering, so a failure still answers "Email sign-in is temporarily unavailable. Try again." |

### 3.6 Account deletion and local-data receipts

| Rule | Upstream | Port |
|---|---|---|
| Preconditions | Signed-in account id matches; email confirmation matches; session younger than 24 h, else `reauthentication-required` | Same, using `session_meta.created_at` |
| Effect | One atomic batch: invites by email, collaborator rows by user or email, `invited_by` cleared, verification rows, sessions, accounts, user | `DeleteAccount` op. Step 1, one Directory transaction: mark the user `Deleting`, revoke all sessions, delete identities, codes and states. Step 2: `Repo.forget(uid, email)` for each repo in `memberships.by_user` and `by_email` (keyed; deletes collaborator rows, drafts and visits, clears `invited_by`). Step 3: delete the user and `memberships` rows. |
| Atomicity | One SQL batch | Not one transaction across Places. The user can do nothing after step 1, and the op resumes after a crash. Deviation P2. |
| Receipt | `base64url(accountId) . base64url(HMAC-SHA256(secret, "pagescms:local-account-data:v1:" + id))`; `POST /api/account/deleted-local` says which receipted accounts no longer exist | Same format under the MAC key. With drafts in the Store (D5) the browser holds only UI preferences and the warm cache, so the SPA's local cleanup shrinks but the endpoint stays. |

### 3.7 Collaborators and invites

| Rule | Upstream | Port |
|---|---|---|
| Who manages | A GitHub user (`githubUsername`) acting with a **user token** that has push access, and a GitHub App installation whose account matches the owner. Errors: 403 "Only GitHub users can manage collaborators", 403 "A GitHub user token is required to manage collaborators", "You do not have write access to …", 503 "GitHub App credentials are required to manage collaborators", "Repository installation owner does not match" | `Directory.collab.*` checks the same five conditions in the same order, with the same messages, using the caller's unwrapped token and the App JWT |
| Batch | Emails normalized and deduplicated; ≤50 per request | Same |
| Daily limits | Sender 100, repository 200, reserved atomically per UTC day; 429 naming the limit and "resets at 00:00 UTC" | Both counters in `email_rate`, reserved in one Directory transaction |
| Duplicate | 409 "`<email>` is already a collaborator" | Answered by `Repo.collab_put` per email and returned unchanged |
| No email provider | Only existing verified users can be added; else 503 "An email provider is required to invite new users" | Same |
| Row | Keyed by `(repo_id, lower(email))`; `user_id` bound when a verified user exists, else at that user's first admission | `collaborators[lower(email)]` in the Repo; bound by `collab_put` when the Directory knows a verified user, else by `admit` |
| Mail | New user: invite mail linking to `/github/<owner>/<repo>` (no token). Existing user: "added" mail, failure only logged. Invite mail failure rolls back the membership. | `Invite` op: reserve limits → `collab_put` → mail. A permanent failure of an invite mail runs `collab_remove` and releases the reservation; a failure of an "added" mail is logged. |
| Remove | Invite rows and membership in one transaction | `collab_remove`; streams end at the commit (§2.6) |
| Activity | `collaborator` `invited` / `added` / `removed` | Written by the Repo kernel in the membership transaction |
| Access by a collaborator | Membership by verified email → installation token; policy checked per branch, resource and path | `source = Installation`; the Repo kernel applies the member's role and then the typed `Config` policy on every call and view (Roles, below) |

**Roles (11029).** Upstream's access policy answers each request with an operation set per resource (create, update, rename, delete for content; write, replace, rename, delete for media; run for actions). Its shipped policy gives a collaborator every content and media operation and no action, but the SPA already reads a `replace` capability apart from `write`, and its media spec covers a member who may upload and not replace. The port has one capability set, and the same function answers for every call and every view.

- **Stored.** `collaborators[email].role` is an `iface.Role`: one boolean per content operation (`create`, `update`, `rename`, `delete`), one per media operation (`write`, `replace`, `rename`, `delete`) and the names of the configured actions the member may run. `collab_put` sets it from `CollabItem.role`. An invite passes `iface.collaborator()`, which is upstream's collaborator.
- **Derived.** `caller()` builds `Can` once per request: `Manager` for `source = User` (a GitHub user with push access), `Member(role)` for `source = Installation`. `allows(can, operation)` is the only place a role is read. `decide` asks it for the operation a request needs before it looks at `.pages.yml`, and `shell.permissions` is `allows` over every operation, with `runnable` the configured actions it holds. A view and a call therefore cannot disagree.

| Request | Operation |
|---|---|
| `Manage` (save `.pages.yml`, cache, collaborators) | `Manage`: managers only |
| `Entry(Create)`, `Folder` | `EntryCreate` |
| `Entry(Update)` | `EntryUpdate` |
| `EntryMove` | `EntryRename` |
| `Entry(Delete)` | `EntryDelete` |
| `Media(Write)`, `MediaFolder` | `MediaWrite` |
| `Media(Replace)` | `MediaReplace` |
| `MediaMove` | `MediaRename` |
| `Media(Delete)` | `MediaDelete` |
| `Run(name)` | `Run(name)`: managers, and members whose role names it |
| `Open`, `Listing`, `Entry(Look)`, `Entry(History)`, `Media(Read)` | none: every admitted caller reads |

- **Refusals.** `Manage` and `Run` without the operation: `PermissionDenied("Only GitHub users with repository write access can manage this repository")`. A content or media operation the role lacks: `PermissionDenied("Access denied")`. An action the configuration does not define, asked by a caller who holds it: `NotFound("Action <name> was not found")`.
- **Decisions.** (1) A role narrows operations and never reading or resources: a member reads everything `.pages.yml` exposes. Upstream's policy input has resource and path, and its shipped policy ignores both. Reversible by adding scope fields to `Role`. (2) A role is changed by `collab_remove` then `collab_put`; there is no role editor, because upstream has none. Reversible by adding a call and a page. (3) The K5 write calls check admission, and the Place binding calls `authorize` for the request before them, as it does for views; the role is not checked twice. (4) No migration: a `collaborators` row written before `role` is refused and the Repo is redeployed.

### 3.8 GitHub App tokens

| Rule | Upstream | Port |
|---|---|---|
| App JWT | RS256, `iat = now − 60 s`, `exp = iat + 600 s`, `iss = app id`; cached until `exp − 1 s` | `std.jwt.signer(RS256, random, key)` with the same claims; cached in memory in the Directory |
| Key format | Accepts PKCS#1 and PKCS#8 PEM | PKCS#8 DER only (§4.1) |
| Installation token | `POST /app/installations/{id}/access_tokens`; cached encrypted (`CRYPTO_KEY`) until expiry | `installations.token_wrapped` under the token KEK; refreshed 60 s before `token_expires_at` |
| Headers | `accept: application/vnd.github+json`, `user-agent: pagescms`, `x-github-api-version: 2022-11-28` | Same |
| Which credential | User token first when the user has one and it can push; otherwise installation by membership. "A GitHub user token must establish write access before it can be used for repository reads or mutations." One retry of a single-file write with installation credentials. | §2.6 step b and §2.7 executor rules |
| Identity check | Repository id and owner id compared before an installation token is used; mismatch → "The repository at this address changed. Reload before continuing." | Same, in the executor |

### 3.9 Rate limits, and the complete list of deviations

| Limit | Upstream | Port |
|---|---|---|
| Auth endpoint limiter | Better Auth built-in, `enabled: true`, `storage: 'database'` (`rateLimit` table: `key`, `count`, `lastRequest`). Key `<client IP>\|<path>`. The IP comes from `clientIpHeader`, else `x-forwarded-for`, and only when that header holds a single valid address. IPv6 is grouped by /64. With no usable IP in production every client shares the bucket `no-trusted-ip\|<path>`. Rules: 100 per 10 s on any `/api/auth/*` path; 3 per 10 s on `/sign-in*` (so `/sign-in/social`), `/sign-up*`, `/change-password*`, `/change-email*`; 3 per 60 s on `/email-otp/send-verification-otp` and `/sign-in/email-otp` (email-OTP plugin rules override the 10 s rule). The count resets once `window` seconds have passed since the last *allowed* request. A refused request does not move it. Over the limit: **429** `{"message":"Too many requests. Please try again later."}` (no `code`) with header **`X-Retry-After: <seconds>`** (not `Retry-After`). It runs only for HTTP requests through the handler, after the disabled-path check (disabled paths answer 404 `text/plain` "Not Found" without counting). Upstream's own `auth.api.getSession` calls are never limited. **[V]** §3.10 R1–R6 | `http_rate` on `/api/auth/*` with the same key, rules, status, body and `X-Retry-After` header. A fixed window is acceptable: it is at most one window more permissive than upstream's restart-on-allow rule. |
| Sign-in mail | 3 per 10 min per recipient | Same |
| Code attempts | 5 | Same |
| Invites | 50 per batch; 100 per sender per day; 200 per repository per day | Same |
| Body sizes | 1 MiB default; webhook 10 MB; entries 30 MiB; configuration, media delivery, references 6 MiB; media upload 28 MiB | Raw routes: 1 MiB default, webhook 10 MB, media 20 MB of raw bytes. Typed calls: §2.10. |

**No UX regression is intended.** These are all the places behaviour differs:

| # | Deviation | Direction |
|---|---|---|
| P1 | Worst-case revocation of an open repository tab is 300 s (upstream 60 s); the normal case is under a second | Bounded, tunable |
| P2 | Account deletion is a resumable operation across Places, not one transaction | Same end state |
| P3 | Allowlist `pattern` uses the `hirsel.ai/regex` dialect; look-around and back-references are refused when the rule is added | Narrower syntax, no ReDoS |
| P4 | A text file above 512 KiB is read-only in the CMS | Narrower |
| P5 | CSRF check requires `Origin` and `Sec-Fetch-Site` on mutations | Stricter |
| P6 | PKCS#1 keys are converted once at provisioning | Operator step |
| P7 | Drafts are stored on the server (§5.5) | Changes a stated upstream property |
| P8 | Plugins, external media providers and the Cloudflare mail adapter are gone; SMTP waits for G3 | Narrower for some self-hosters |
| P9 | Sliding session renewal waits for G2; until then sessions last a fixed 7 days | Temporary |
| P10 | "Connect GitHub" while signed in links to the session's user. Upstream uses `signIn.social`, which links only by matching verified email and otherwise signs in as, or creates, a different user (§3.4 Linking) | Stricter, no account switch. Reversible: drop the session binding to restore upstream's rule. W0-d recorded this; the lead ratifies it. |

### 3.10 Better Auth facts under upstream's configuration [V]

Read by W0-d on 2026-12-01 from the npm tarballs named in §3's preamble. Upstream config:
`up:src/server/auth/index.ts:80-279`. It sets `session.cookieCache {enabled, maxAge 60}`,
`rateLimit {enabled, storage: 'database'}`, `disabledPaths` (9), `account.accountLinking
{enabled, trustedProviders: [], updateUserInfoOnLink: false, allowUnlinkingAll: false}`,
`encryptOAuthTokens: false` (its own hooks encrypt), `onAPIError.errorURL: '/auth/error'`,
and `emailOTP {expiresIn 300, otpLength 6, allowedAttempts 5, storeOTP 'encrypted',
resendStrategy 'reuse'}`. It leaves `cookiePrefix`, `useSecureCookies`, `expiresIn`,
`updateAge` and `freshAge` at their defaults.

| # | Fact | Citation |
|---|---|---|
| C1 | Cookie name = `__Secure-` (when `baseURL` is https or `protocol: 'https'`) + `better-auth.` + name. Default attributes `secure` (= prefix present), `sameSite: lax`, `path: /`, `httpOnly: true` | `ba:cookies/index.mjs:20-46`, `ba:cookies/cookie-utils.mjs:10` |
| C2 | `session_token` maxAge = `expiresIn` (604800); `session_data` maxAge = `cookieCache.maxAge` (upstream 60, default 300); `dont_remember` has no maxAge | `ba:cookies/index.mjs:49-52` |
| C3 | The session cookie is signed: `<token>.<base64 HMAC-SHA256(secret)>`; token = `generateId(32)` | `ba:cookies/index.mjs:169-183`, `bc:crypto.mjs:26-28`, `ba:db/internal-adapter.mjs:304` |
| C4 | Sign-out and invalid-session paths expire `session_token`, `session_data` (all chunks) and `dont_remember` with `Max-Age=0` | `ba:cookies/index.mjs:237-258` |
| C5 | OAuth state with a database: `storeStateStrategy = 'database'`; signed `state` cookie `maxAge 300`; `verification` row 600 s holding `codeVerifier` (128 chars); callback checks the cookie, expires it and deletes the row; failures redirect `?error=state_mismatch` / `state_not_found` / `state_invalid` | `ba:context/create-context.mjs:137`, `ba:oauth2/state.mjs:17-65`, `ba:state.mjs:57-149` |
| S1 | `expiresIn` 604800, `updateAge` 86400, `freshAge` 86400 | `ba:context/create-context.mjs:146-149` |
| S2 | Refresh condition `expiresAt − expiresIn + updateAge ≤ now` → `updateSession(token, {expiresAt: now + expiresIn})` and the same token re-set with `maxAge = expiresIn`; there is no rotation | `ba:api/routes/session.mjs:180-223` |
| S3 | A valid `session_data` cookie (signature, token match, not expired) short-circuits `getSession` with no database read and no refresh (`refreshCache` is forced off with a database) | `ba:api/routes/session.mjs:41-153`, `ba:context/create-context.mjs:150-166` |
| S4 | An expired or missing session row → cookies deleted, `null` returned, expired row deleted; `getSession` sets `cache-control: no-store` | `ba:api/routes/session.mjs:34,155-166` |
| R1 | Defaults `window 10`, `max 100`; upstream's `storage: 'database'` | `ba:context/create-context.mjs:170-176` |
| R2 | Special rules: `/sign-in*`, `/sign-up*`, `/change-password*`, `/change-email*` → 10 s / 3; `/request-password-reset`, `/send-verification-email`, `/forget-password*`, `/email-otp/send-verification-otp`, `/email-otp/request-password-reset` → 60 s / 3 | `ba:api/rate-limiter/index.mjs:305-319` |
| R3 | Email-OTP plugin rules (checked after R2, first match wins) → 60 s / 3 on its nine paths, including `/sign-in/email-otp` and `/email-otp/send-verification-otp` | `ba:plugins/email-otp/index.mjs:75-139`, `ba:api/rate-limiter/index.mjs:249-261` |
| R4 | Database consume: insert `count 1`; reset when `now − lastRequest ≥ window`; else increment only while `count < max`, setting `lastRequest = now`; refused → `retryAfter = ceil((lastRequest + window − now)/1 s)` | `ba:api/rate-limiter/index.mjs:79-186` |
| R5 | 429 body and `X-Retry-After` header | `ba:api/rate-limiter/index.mjs:64-73,302-303` |
| R6 | Key and IP: `createRateLimitKey(ip ?? 'no-trusted-ip', path)`; IP headers default `['x-forwarded-for']`; a multi-hop list without `trustedProxies` → no IP; IPv6 /64; localhost only in dev and test. The limiter is in the router's `onRequest`, after the disabled-path 404 | `ba:api/rate-limiter/index.mjs:236-285`, `core:utils/ip.ts:200,333-399`, `ba:api/index.mjs:168-176` |
| E1 | Error body: `APIError.from(status, {code, message})` → JSON `{code, message}`; `APIError(status, {message})` → `{message}` with no `code`; HTTP status from the status name | `core:error/index.ts:29-53`, `bc:error.mjs:97-123`, `bc:to-response.mjs:127-129` |
| E2 | Client shape: `{data: null, error: {...body, status, statusText}}`, so `error.code` exists only when the body had one | `bf:index.js:593-599` |
| E3 | Email-OTP codes: `OTP_EXPIRED` "OTP expired", `INVALID_OTP` "Invalid OTP", `TOO_MANY_ATTEMPTS` "Too many attempts" | `ba:plugins/email-otp/error-codes.mjs:3-7` |
| E4 | Verify order: expired → 400 `OTP_EXPIRED`; atomic consume, none → 400 `INVALID_OTP`; `attempts ≥ allowedAttempts` → 403 `TOO_MANY_ATTEMPTS` (row stays consumed); mismatch → row restored with `attempts + 1` and the old expiry, then 400 `INVALID_OTP` | `ba:plugins/email-otp/routes.mjs:746-773` |
| E5 | OAuth callback failures are `302` to `errorCallbackURL` (else `onAPIError.errorURL`) with `?error=<code>[&error_description=…]`: a provider `error` is passed through (for example `access_denied` when the user cancels at GitHub); `no_code`, `oauth_provider_not_found`, `invalid_code` (token exchange failed), `unable_to_get_user_info`, `email_not_found`, `email_not_verified`, `account_not_linked`, `unable_to_link_account`, `unable_to_create_user`, `internal_server_error`; an `APIError` with a `code` raised while handling user info (for example upstream's `validateUserInfo` → `access_denied`) is redirected with its code and message | `ba:oauth2/errors.mjs:9-39`, `ba:api/routes/callback.mjs:72-158`, `ba:utils/validate-user-info.mjs:24-41` |
| E6 | Unlink errors: 401 `UNAUTHORIZED`, 403 `SESSION_NOT_FRESH` "Session is not fresh", 400 `FAILED_TO_UNLINK_LAST_ACCOUNT` "You can't unlink your last account", 400 `ACCOUNT_NOT_FOUND` "Account not found" | `ba:api/routes/session.mjs:334-346`, `ba:api/routes/account.mjs:269-291`, `core:error/codes.ts:44-53` |
| L1 | Existing user found by email without this identity: refused as `account not linked` when `(!trusted && !providerEmailVerified) \|\| (requireLocalEmailVerified(default true) && !localVerified) \|\| enabled === false \|\| disableImplicitLinking`; otherwise `validateUserInfo` runs and the account is linked | `ba:oauth2/link-account.mjs:162-222` |
| L2 | Result errors become codes by replacing spaces with `_` (`account not linked` → `account_not_linked`) | `ba:api/routes/callback.mjs:156-158` |
| L3 | `signIn.social` creates state without `link`, so it never binds to the current session | `ba:api/routes/sign-in.mjs:220-224` |
| L4 | GitHub `emailVerified` = the `verified` flag of the `/user/emails` entry equal to the profile email (primary if the profile email is null) | `core:social-providers/github.ts:166-171` |
| G1 | GitHub provider has `refreshAccessToken` (token endpoint `https://github.com/login/oauth/access_token`), but it is called only from `/get-access-token` and `/refresh-token` | `core:social-providers/github.ts:63,123-135`, `ba:api/routes/account.mjs:377-379,489-500` |
| G2 | Token response parsing stores `refresh_token`, `expires_in`, `refresh_token_expires_in` when GitHub sends them (GitHub App with expiring user tokens) | `core:oauth2/utils.ts:25-46` |
| G3 | On every sign-in with a linked account the tokens and expiries are overwritten (`updateAccountOnSignIn` default) | `ba:oauth2/link-account.mjs:236-262` |
| O1 | OTP generator `generateRandomString(otpLength ?? 6, '0-9')`; defaults `expiresIn 300`, `storeOTP 'plain'`, `allowedAttempts 3` (upstream sets 5 and `encrypted`) | `ba:plugins/email-otp/index.mjs:11-18`, `ba:plugins/email-otp/routes.mjs:755` |
| O2 | `resendStrategy 'reuse'`: an unexpired row with attempts < allowed is decrypted, its expiry set to now + `expiresIn`, and the same code is sent | `ba:plugins/email-otp/otp-token.mjs:71-81`, `ba:plugins/email-otp/routes.mjs:31-55` |
| O3 | Send: email lowercased; invalid → 400 `INVALID_EMAIL`; for `sign-in` the code is stored and mailed even for an unknown email (sign-up allowed); upstream's before-hook answers `{success: true}` before this for a disallowed email; sign-in creates the user with `emailVerified: true` | `ba:plugins/email-otp/routes.mjs:90-115,392-432`, `up:src/server/auth/index.ts:108-123` |

---

## 4. The three friction items

"Empirical" here means read in source and spec at `28422f41`. The design-only rule
forbade running code, so each verdict names the run that confirms it in W0.

### 4.1 PKCS#1 → PKCS#8

**Verdict: convert once at provisioning. No core work.**

- `std.jwt.signer(alg, random, take key: Secret)` needs a PKCS#8 key granted with the use
  `sign(rs256)`; RSA 2,048 to 4,096 bits; a key that is not PKCS#8 is `Invalid` [V
  `core/std/jwt.hirsel:274`, `docs/spec/tls.md:609-616`].
- There is no PKCS#1 reader and `std.pem` has no private-key label [V].
- GitHub issues App keys as PKCS#1 PEM. Upstream wraps PKCS#1 into PKCS#8 in JavaScript
  [V `src/server/github/app.ts` `decodePem`].
- Fank ruled the same way: "Not opened: a PKCS#1 key reader (converted once at
  provisioning)" [V fank SPEC §7.2].

```
openssl pkcs8 -topk8 -nocrypt -in app.private-key.pem -outform DER -out github-app.pk8
```

```
Secret(parameter: "github_app_key", source: File("secrets/github-app.pk8"), policy: "sign(rs256)")
```

**[U]** That a DER file grant is accepted for `sign` is stated in `tls.md:1957` in the
`tls_serve` context only. Spike S3 signs one App JWT and calls `GET /app`.

### 4.2 Net grants

**Verdict: expressible today with name-gated rules. Directory only.**

Modelled on `deploy/pkg/build.sh:31-35` and the `Net` rule forms in
`docs/spec/hcfg.md:470-495` [V]:

```
Net(Resolve("api.github.com")),            Net(Tls("api.github.com")),
Net(Resolve("github.com")),                Net(Tls("github.com")),
Net(Resolve("oauth2.googleapis.com")),     Net(Tls("oauth2.googleapis.com")),
Net(Resolve("www.googleapis.com")),        Net(Tls("www.googleapis.com")),
Net(Resolve("api.resend.com")),            Net(Tls("api.resend.com")),
Net(Connect(cidr: "0.0.0.0/0", first_port: 443, last_port: 443, public_only: Some(true))),
Net(Connect(cidr: "::/0",      first_port: 443, last_port: 443, public_only: Some(true))),
Net(Listen(...))   // the group's own listener, as the launcher assigns it
```

| Host | Used for | Note |
|---|---|---|
| `api.github.com` | REST and GraphQL, user profile, App endpoints | [V upstream `github/api.ts`, `account.ts`, `app.ts`] |
| `github.com` | `POST /login/oauth/access_token` | The authorize step is a browser redirect |
| `oauth2.googleapis.com` | Token exchange | |
| `www.googleapis.com` | Google JWKS (`/oauth2/v3/certs`) | **Added** to the task's list because the port verifies the id token. Confirmed against Google's live discovery document (§7.3, S3) |
| `openidconnect.googleapis.com` | Userinfo | **Dropped**: not called (§3.4). Add it back only if userinfo is wanted |
| `api.resend.com` | Mail | |
| SMTP host, 587/465 | Mail | **Not granted:** `core/std` has no SMTP client [V directory listing]. Gap G3 |
| `raw.githubusercontent.com` | Upstream's version check and public media URLs | **Dropped:** the version check is removed and media always goes through the API with a token |

`Resolve` needs the launcher's resolver service [V summary of launch.md]; an embedded
Linux runtime has none, which does not apply to a hosted Directory. `Repo` Places get no
`Net` rule at all. Tests replace every base URL with loopback fakes: each base URL is a
deployment config value, and the test recipe grants `Connect` to `127.0.0.1` instead.
Spike S3 makes one request to each host under exactly these rules.

### 4.3 OAuth tokens received at run time

**Verdict: supported, with `secret.wrap` in place of the ratified `secret.aead_seal`
wording. Directory only.**

Lifecycle [V `docs/spec/tls.md` TLS-5 and the `std.http_client` `Protected` / `Sealed`
segments]:

```
receive:  token bytes arrive in a token-endpoint response body
          s = secret.seal(take bytes, uses: "tls_send(api.github.com)")
persist:  secret.wrap(kek, s, mut out)            → identities.access_wrapped
use:      t = secret.unwrap(kek, blob, "tls_send(api.github.com)")
          Header(name: "Authorization", value: Protected("Bearer ", secret.share(t)))
```

- `wrap`/`unwrap` keep the token a `Secret` from the first `seal` on: it can reach only
  the TLS send sink for the named host and never appears in a recording. The AEAD sink's
  `aead_open` returns plaintext into program memory and its recordings, which is why the
  spec prefers `wrap` for stored credentials. That is the reason for the refinement.
- The response body of the token exchange passes through program memory once. That is
  unavoidable and equal to upstream.
- OAuth client secrets are `Sealed(secret, Form)` body segments. The webhook secret is
  used only through `secret.verify_hmac_sha256`.

Secret grants of the Directory:

| Parameter | Policy | Use |
|---|---|---|
| `github_app_key` | `sign(rs256)` | App JWT |
| `github_client_secret` | `tls_send(github.com)` | Code exchange |
| `google_client_secret` | `tls_send(oauth2.googleapis.com)` | Code exchange |
| `github_webhook_secret` | `verify` | Webhook |
| `resend_api_key` | `tls_send(api.resend.com)` | Mail |
| `token_kek` | `wrap` | Stored user and installation tokens (`wrap` covers `secret.unwrap`) |
| `mac_key` | `mac` | Receipts, rate keys |
| `code_key` | `aead(chacha20-poly1305)` | Email codes |
| `scoped_signing_key` | `sign(ed25519)` | Tokens for Places (§2.6) |

Any `Secret` grant makes the group a dedicated process [S launch.md], which is what D1
relies on to keep them out of the packed class. The policy strings above are the ones the
pin's CLI accepts; spike S3 ran them (§7.3, S3). Several uses on one secret are joined by
single spaces (`mac wrap`).

---

## 5. React 19 frontend: surgical swap plan

### 5.1 Inventory

**Stays untouched** [V present in `package.json` and `src/`]: React 19, TanStack Router
(file routes, code splitting), TanStack Table, TipTap 3.31 / ProseMirror, CodeMirror 6,
Radix UI, Base UI, the shadcn components in `src/components/ui`, dnd-kit, cmdk, sonner,
`input-otp`, Tailwind 4, Lingui 6 with all 7 catalogs, `marked`, `dompurify`, `js-yaml`,
`smol-toml`, `zod`, `date-fns`, the field system and editor in `src/features/{content,
editor,collections,media}` and `src/components`, `src/shared` (serialization, validation,
allowlist types), `src/lib` (formatting, redirects, notifications).

**Swapped** (same component, new data source):

| Area | Files touched [V grep for `@tanstack/react-query` or `#/client/`] | Change |
|---|---|---|
| `src/routes` | 18 of 22 | `loader` / `ensureQueryData` → open the Place and render; guards read `Directory.me` |
| `src/features` | 59 (admin 14, account 8, media 7, repository 6, dashboard 4, drafts 4, editor 4, pending-writes 3, others 9) | `useQuery` → `useLive`; `useMutation` → `useAction` with its `optimistic` option |
| `src/components` | 10 | Same |
| `src/hooks`, `src/lib`, `src/router.tsx`, `src/integrations` | 6 | Query client provider and devtools removed |

**Deleted:**

| Deleted | Size | Replaced by |
|---|---|---|
| `src/server` (Hono app, 18 route modules, services) | 21,309 lines | Hirsel kernels and shells |
| `src/client` (API wrappers, query options, invalidation) | 1,144 lines | `src/place` (§5.2), about 400 lines [E] |
| `src/plugins`, `pagescms.config.ts`, `deployment.config.ts` | 840+ lines | D10 |
| `src/features/drafts/{draft-store,draft-read-cache}.ts`, `src/features/pending-writes/*` | about 1,000 of 2,739 lines [E] | `Repo.drafts` (§5.5) |
| `src/package/*` server and Cloudflare pieces, `src/integrations/tanstack-query` | — | — |
| Dependencies | `hono`, `@hono/node-server`, `better-auth`, `drizzle-orm`, `@libsql/client`, `nodemailer`, `wrangler`, `@cloudflare/vite-plugin`, `@tanstack/react-query` (+ devtools), `safe-regex2`, `@clack/prompts` | `@hirsel/react`, `@hirsel/client` |
| `drizzle/`, `drizzle.config.ts`, `wrangler.jsonc`, `worker-configuration.d.ts`, Node/Cloudflare/Vercel/Netlify entry points | — | `places/`, `deploy/` |

`safe-regex2` goes because the pattern check moves to the Directory (D11); the admin form
shows the refusal the call returns.

### 5.2 The `src/place` adapter and the endpoint map

```
web/src/place/
  directory.ts   openDirectory(): openPlace('/hirsel', {credential: token('directory')})
  repo.ts        openRepo(owner, name): calls directory.repos.open, then
                 openPlace(`/place/${placeKey}/hirsel`, {credential: token(placeKey)});
                 one handle per repository, closed 30 s after the last route leaves it
  token.ts       (aud) => () => fetch(`/api/token?aud=${aud}`, {cache: 'no-store'}) → bytes
  providers.tsx  <DirectoryProvider>, <RepoProvider>, <InDirectory>
  auth.ts        signIn, emailOtp, signOut, unlinkAccount (fetch, upstream's shapes)
  sdk/           generated by `hirsel sdk ts`, one directory per Place program; not committed
```

Two programs give two generated SDKs: `hirsel sdk ts places/directory --output
web/src/place/sdk/directory` and the same for `places/repo` [V the command form in the
react example README; **U** two outputs in one app, spike S4].

Non-auth endpoints (auth endpoints are in §3.2):

| Upstream endpoint | Port |
|---|---|
| `GET /api/dashboard` | View `Directory.dashboard` |
| `GET/POST /api/repositories` | Calls `Directory.repos.search`, `repos.installations` (500 ms debounce and five results unchanged) |
| `GET/POST /api/branches` | View `Repo.shell` (branches); call `Directory.repos.branch_create` |
| `GET /api/repository` | Call `Directory.repos.open` + view `Repo.shell` |
| `GET /api/collections`, `GET /api/entries` | Views `Repo.collection`, `Repo.entry` |
| `GET /api/files` | View `Repo.file` |
| `POST /api/references` | View `Repo.references` |
| `GET /api/entries/translations` | View `Repo.translations` |
| `GET /api/entries/rename-plan` | Call `Repo.entry.rename_plan` |
| `GET /api/entries/history`, `GET /api/configuration/history` | Call `Directory.history` |
| `PATCH/POST /api/entries/raw`, `PATCH/POST /api/entries/structured` | Calls `Repo.draft.put` + `Repo.entry.save` / `entry.create`. One path: the SPA serializes (D6), so "raw" and "structured" both send text |
| `POST /api/entry-folders`, `DELETE /api/entries`, `PATCH /api/entries/name`, `PATCH /api/entries/path` | Calls `Repo.folder.create`, `entry.delete`, `entry.rename`, `entry.move` |
| `GET /api/media` | View `Repo.media` |
| `GET /api/media-preview/…`, `POST/DELETE /api/media/files` | Directory raw routes (§5.4) |
| `POST /api/media/folders`, `PATCH /api/media/files/name`, `PATCH /api/media/files/path` | Calls `Repo.media.*` |
| `POST /api/media/delivery`, `POST/PATCH/DELETE /api/media/uploads` | Deleted (external media providers, D10). GitHub media needs neither |
| `GET/POST /api/configuration` | View `Repo.configuration`; call `Repo.config.save` |
| `GET /api/cache/status`, `GET /api/cache/files`, `PATCH /api/cache` | View `Repo.cache_status`; call `Repo.cache.refresh` |
| `GET /api/activity` | View `Repo.activity` |
| `GET /api/actions`, `POST /api/actions/statuses`, `POST/PATCH /api/action-runs` | Views `Repo.actions`, `Repo.action_statuses`; calls `Repo.action.run`, `action.cancel`. `lib/action-run-tracking.ts` polling is deleted: `workflow_run` webhooks update the view |
| `GET /api/app/version` | Deleted. The build version is a constant in the bundle |
| `GET /api/health` | Directory raw route |
| `/api/plugins/:plugin/*` | Deleted (D10) |

### 5.3 Loaders to live views, and paging

| Route | Place data |
|---|---|
| `__root` | `fetch('/api/session')` once to decide signed-in or not, then `openDirectory()`; `Directory.me` live |
| `/`, `/settings`, `/admin`, `/onboarding` | `Directory.dashboard`, `account_settings`, `admin_*` |
| `/sign-in`, `/auth/error`, `/auth/redirect` | None (raw routes) |
| `/github/$owner/$repo` | `openRepo`, redirect to the default branch from `shell` |
| `/github/$owner/$repo/$branch` (layout) | `<RepoProvider>`; `Repo.shell(branch)` |
| `…/` (overview) | `Repo.overview`, `Repo.activity` |
| `…/collection/$name` | `Repo.collection(...)` |
| `…/collection/$name/new`, `/edit/$`, `/entry/$` | `Repo.entry(branch, id)` |
| `…/file/$name` | `Repo.file` |
| `…/media/$name` | `Repo.media` |
| `…/configuration`, `/collaborators`, `/cache`, `/actions` | The view of the same name |
| `…/$page` | Navigation data from `shell` **[U: this route file was not read]** |

Rules that keep every view inside the Runner's defaults (§2.10):

1. **A view returns a page, never a collection.** Page size ≤ 100, and no more rows than fit
   the first image (§7.3): `page_rows_max(image_max_of(socket.max_frame), item_max)`, which is
   61 entry rows at the default frame. `collection`'s `page` counts from 0.
2. **The page number, sort and search are view arguments.** Changing them is a new
   subscription key; the 80 ms grace in `@hirsel/react` [V README] covers the hand-over.
   A table shows at most the current page plus the one being fetched.
3. **Sort by the configured default reads the `entry_order` table.** Any other sort or a
   search scans the collection's key span inside the 2³⁰-step bound. A collection of
   10,000 entries × 2 KiB is a 20 MiB scan [E]; spike S2 measures the steps and sets the
   size above which the UI offers only the indexed sort.
4. **Text arrives as rows of ≤ 32 KiB** (`file_parts`, `draft_parts`), assembled in the
   adapter. No value above 32 KiB crosses the wire in one row.
5. **At most about 20 subscriptions per page** [E], against a limit of 128.
6. Upstream's `staleTime` values (5 s to 1 min) and its invalidation table
   (`queries/repository-invalidation.ts`) have no successor: a read-set hit re-runs the
   view.

Optimistic UI: upstream's `optimistic-{actions,admin,configuration,content,media}` specs
describe behaviour to keep. `useAction(call).run(args, {optimistic})` patches the local
image and the Runner's reply reconciles it [V react README].

### 5.4 Media

| Operation | Upstream | Port |
|---|---|---|
| List | Cached directory listing | View `Repo.media` over mirrored `tree` rows (metadata only) |
| Preview / download | `GET /api/media-preview/:owner/:repo/:branch/:name/*?variant=&revision=`; session required; `media.read` authorized; `cache-control: private, max-age=60, stale-while-revalidate=300`; ETag and 304; CSP `default-src 'none'; style-src 'unsafe-inline'; sandbox`; `nosniff`; 401/400/403/404/409/503 (`retry-after: 5`) | Same URL, headers and statuses, as a Directory raw route. Cookie → `Repo.authorize_media(uid, branch, path, Read)` → stream from `GET /repos/{o}/{r}/contents/{path}?ref=` (raw media type) or `/git/blobs/{sha}`. ETag = blob sha. Bytes are not stored. |
| Upload | `POST /api/media/files`, JSON with base64 content, 20 MB decoded, `expectedVersion`, rename policy, allowed extensions | `PUT /api/media/:repo_id/:branch/*` with the raw body, `Content-Length` ≤ 20,000,000, `If-Match: <sha>` for replace. Directory: authorize (`Write`; the Repo applies extension, rename and path policy and returns the final path and commit message) → one GitHub Contents `PUT` → `Repo.mirror_apply` of the new `tree` row and an `activity` row. |
| Delete, rename, move, folder | JSON routes | `Repo.media.*` calls → outbox ops, like content |
| Editor image insert | Upload then reference | Same component; its upload function changes |

Upload is not a durable outbox op, because the bytes cannot be Store values. If the
Directory stops between GitHub accepting the file and `mirror_apply`, the `push` webhook
brings the mirror up to date. If it stops before, the browser sees a failed request and
retries, as with upstream.

**[U]** Whether `std.http_client` can stream a 27 MB base64 request body built from a
streamed inbound body, or needs it whole within `host.http_client.body_max` [V the
setting exists, `docs/spec/http.md:619`]. Spike S5. If it must be whole, the upload limit
is that setting and the Directory's allowance is sized for a few concurrent uploads.

`std.http_multipart` and `hirsel.ai/blob@1` are not used (D7).

### 5.5 Drafts: decision and exact flow

**Decision: a `Repo` Store table.** This is the /wholehog option and matches the ratified
table list.

The case for keeping IndexedDB: upstream documents drafts as device-local, nothing
unsaved reaches the server, typing costs no server writes, and the code exists. The case
against, which decides it: upstream needs 2,739 lines to make a browser database behave
like a transactional store (revision-checked writes, cross-tab conflict detection, a warm
read cache, a stored "submitted snapshot" to infer whether an interrupted request
committed), and every one of those is a property the Repo Store has by construction. The
outbox op id replaces the inference outright. A draft also follows the user to another
device, which IndexedDB cannot do.

Costs, stated plainly: unsaved text is now stored on the server (deviation P7; visible
only to its author and removed with the account); typing wakes the Place and commits
(debounced to one `draft.put` per 1.5 s of typing, as upstream debounces its IndexedDB
write); a draft is bounded by `FILE_MAX`.

**Identity.** `entry_id` = collection or file name plus path, or for an unsaved new entry
a client ULID. A draft belongs to `(uid, branch, entry_id)`.

**State.** `drafts` row `{base_sha?, rev, state}` and three part slots:
`Base` (the text the edit started from), `Local` (the user's text), `Latest` (GitHub's
text, only in `Conflict`).

**Flow.**

```
open     view Repo.entry(branch, id) → mirror text + sha, and the draft if one exists

edit     draft.put(key, expected_rev, patch)
           no row:        create {base_sha = mirror sha, Base = mirror text, Local = patch, rev = 1}
           rev matches:   Local = patch, rev += 1
           rev differs:   Refused(Stale{rev})     another tab or device wrote first; the SPA
                                                  takes the live Local and re-applies or shows
                                                  the newer text. No BroadcastChannel needed.

save     entry.save(key, rev, message?)
           requires state = Editing and rev matches
           one transaction: copy Local → outbox_parts; insert outbox op
             {uid, source, kind: Put, branch, path, base_sha, message, author};
             state = Saving(op, rev); effect Queue(GitHubOp(op))
           the editor stays editable; later puts raise rev past the saved rev

execute  Directory claims the op, reads its parts, sends one Contents PUT with base_sha

complete Committed{commit_sha, file_sha}, one transaction:
           mirror: tree + file_parts = submitted text; entries row re-derived; activity row
           if rev == saved rev:  delete the draft
           else:                 base_sha = file_sha; Base = submitted text; state = Editing
                                 (edits made during the save are kept, on the confirmed sha)

conflict GitHub answers 409/422 for a stale sha:
           executor fetches the latest text, mirror_apply, then complete(Conflict{latest_sha})
           Latest = latest text; state = Conflict(latest_sha); Local and Base untouched
           the SPA opens the existing three-way dialog with Base, Local, Latest:
             src/features/drafts/merge-draft.ts (kept, pure): disjoint plain-object fields
             merge, nested included; a field changed on both sides needs a choice; lists,
             blocks, rich text and raw source are whole values; replacing or deleting an
             object conflicts with edits inside it; "Use all my changes" is offered
           entry.resolve(key, rev, merged):
             Local = merged; Base = Latest; base_sha = latest_sha; then as save

denied   complete(Denied): state = Editing; the SPA shows the access error; the draft is kept

retry    release(op, not_before): the op stays queued, the draft stays Saving

discard  draft.discard(key): refused while Saving; otherwise deletes the row and parts

rename   complete(Committed) of an op that moves a path: every user's draft of the old path
           moves to the new entry id with Base, Local, Latest, rev and state; the blob did not
           change, so base_sha holds. A draft already under the new id is replaced.

delete   complete(Committed) of an op that removes a path: every user's draft of it is deleted
```

Invariants (each is a law in §6.4): one live op per `(branch, path)`; a `Conflict` or
`Denied` completion never changes `Local`; a draft is deleted only by `Committed` at its
own rev, by `discard`, by the committed delete of its entry, or by `forget`/`purge`; no
draft is keyed by a path a committed rename or delete took away; a completion delivered
twice changes nothing the second time.

Drafts and outbox notes (K5). A rename or delete acts on drafts when its op commits, not
when it is submitted, so a rejected or denied op leaves every draft where it was; drafts
are found through the `drafts.by_path (branch, path)` index. `complete(Conflict)` whose
mirrored latest text is the op's own text ends the op as committed on that blob: the PUT
had landed before an earlier lease holder could say so. A lease past `until_ms` stays
valid until the item is claimed again. `claim` re-checks the author's access without the
token's expiry, since a token that ran out is not a loss of access. `claim` and `release`
return `Wake(at)`; at a `Wake` the kernel returns `Queue(item)` again for every item that
was handed out and is due once more. `Forget` also deletes the user's drafts, visits and
ops and returns no `Queue` effect, so no row keeps the user's id. `purge` deletes at most
256 rows per commit and continues at each `Wake`. `overview` returns one page under the
frame bound: visits take at most half of it, drafts the rest, both newest first. Draft
keys store the entry id as `(kind, a, b)` because an enum has no ordered key codec.

The `.pages.yml` editor uses the same machinery with raw YAML and `config.save`, as
upstream's configuration editor reuses its draft session. Overview lists drafts from
`drafts.by_user_recent` and visits from `visits` (≤ 50 per user and branch).

Kept from `src/features/drafts`: `merge-draft.ts`, `draft-merge-dialog.tsx`,
`use-draft-merge.tsx`, `draft-save-button.tsx`, the badges. Rewritten against the view:
`draft-session.ts`. Deleted: `draft-store.ts`, `draft-read-cache.ts`, `pending-writes`.

### 5.6 Build, serving and tests

- **Build.** Vite builds `web/dist`. The TanStack Router and Lingui Vite plugins stay; the
  Cloudflare plugin, the Node API middleware and the SSR build go. The performance gate
  stays with its budgets (257,000 B / 200,000 B gzip).
- **Production.** The Directory holds `Dir("web/dist")`, builds a manifest with
  `std.assets.from_dir` at start and answers with `std.assets.respond`: ETag, range,
  gzip/brotli negotiation, `immutable` for fingerprinted names [V
  `core/std/assets.hirsel:196,540-596`]. `respond` answers 404 for unknown paths, so the
  Directory's raw router adds the SPA fallback: a `GET` that is not under `/api`,
  `/hirsel` or `/place`, has no file extension and got 404 is answered with `index.html`
  and `Cache-Control: no-cache`. No Node process.
- **Development.** `hirsel dev` runs the Places; Vite serves the SPA with HMR and proxies
  `/hirsel`, `/place` and `/api` (with `ws: true`) to it, as the react example does for
  `/hirsel` [V `example/web/vite.config.ts`]. `openPlace(…, {profile: 'dev'})` permits
  loopback `http` [V `sdk_place.js:22-27`].
- **Browser tests.** Upstream's Playwright suite is the acceptance list. Its build-time
  GitHub seam is replaced by a fake GitHub HTTP server (TypeScript, test-only, derived
  from `tests/e2e/github-fixture.server.ts`) and a fake mail sink; the Directory reaches
  both because every base URL is configuration. Sign-in in tests is the real emailed-code
  flow reading the code from the mail sink. No test seam ships in a Place.
- **TLS.** `openPlace` requires `https` outside dev. Until Edge Front 4a (ingress TLS and
  ACME, queued) a TLS reverse proxy fronts the host listener.

---

## 6. Prerequisites and execution plan

### 6.1 Prerequisite status

Ledger state as read on 2026-12-01.

| Item | Status | Needed for | Port impact |
|---|---|---|---|
| **4143** YAML emitter | Landed `bcf5d9df` | — | Not on the critical path (D6) |
| **4144** TOML emitter | Landed `c52075d5` | — | Not on the critical path (D6) |
| **4146** markdown renderer | Pushed `e7dea8a2`; publish of `hirsel.ai/markdown@1` on hold | — | Not needed: markdown is rendered in the browser |
| `hirsel.ai/yaml@1`, `hirsel.ai/toml@1` *parsers* published to the registry | **Not published.** In tree at 1.0.0; waiting on formats Cut 4, toolchain v0.4.3-pre and the package deploy, which needs Sam's `hirsel-pkg-directory` bucket and `SNAPSHOT_*` secrets | Lane K6 (`config/`, `index/`) | **Blocks K6 only** (D9). They are registry packages, not toolchain packages [V `core/programs/toolchain-packages.hcfg`], so an out-of-monorepo repo cannot depend on them before the publish |
| **9021** Place catalog R1 | Running; S1 spec frozen `18c5fa03` | M1 | None for M0 (§2.9) |
| S&R **3960** (`places` capability, launcher service, harness provider) | Not landed | M1 `provision`; two Places under `hirsel dev` | None for M0 |
| Place classes **R2** (Front route to a class child, cold wake, 404 for gone) | Queued; needs R1 + 9012 slice 2 | M1 browser → Repo | None for M0 |
| **3953** client task queue (`claim`/complete/reclaim) | Running, behind 3947 (landed `28c53e3d`) | M1 Directory executor | None for M0: the kernel models the queue as rows |
| **9012** Front Place route | Slice 1 landed `42b00d30`; slice 2 next | M1 | See the next row |
| One Place serving wire **and** raw HTTP routes | **Not on the commit read.** `runner.PlaceConfig` (wire) carries only a static `site`; `runner.HttpPlaceConfig` carries raw and managed HTTP routes and no WebSocket wire [V `runner.hirsel:117-139`, `runner-operate-http.hirsel:64-85`]. 9012's stated outcome is "one Front route table per Place (own Wire + `bind_app` routes + `/place/<key>/hirsel*`), one operate entry" | M1 Directory shell | **Blocks the Directory shell.** Spike S1 establishes which slice delivers it |
| `front-app-route` (another Place's HTTP routes under `/place/<key>/…`) | Queued | — | Not needed: Repos serve only wire; all raw routes are the Directory's |
| S&R **3818** packed serving | "Nothing serves packed yet" | M2 density | M1 runs class children however the host runs them |
| **9016** fleet deploy delivery, classes **R3–R5**, bucket configuration | Running / queued | M2 multi-host | None before M2 |
| **9025** G8c ≤ 512 B | 548.29 B | M2 density claim | None |
| Edge Front 4a (TLS, ACME) | Queued | Deleting the reverse proxy | None |
| `std.assets` → `hirsel.ai/assets`, `std.cron` → `hirsel.ai/cron`, regex → package (Network 4148/4149) | In progress | — | Switch dependencies when published, in the lane that next touches the user, as Fank does |
| `@hirsel/react` on npm | **[U]** | F1 | Until published, a git dependency at `b8767f6` |

**Publish requirements of the port itself:** none. It is an application repository. It
consumes toolchain packages `std`, `store`, `runner`, `auth` at `HIRSEL-PIN` [V all four
are toolchain packages], the two registry parsers, and `@hirsel/react` + the generated
SDK.

### 6.2 W0: bootstrap and spikes

Repository **`hirsel-lang/pagescms`**, private, checked out at `/workspace/code/pagescms`.
Laid out like Fank:

```
hirsel.hcfg        pkg_v1.Workspace(members: [...])
HIRSEL-PIN         toolchain commit
UPSTREAM           hunvreus/pagescms e23a34b; MIT notice kept in LICENSES/
ci/laws.sh         hirsel check <member> --locked; hirsel test <member> --locked --test-timeout 300
iface/             ids, Admission, DirectoryItem, Effect and Refusal unions, webhook Event, Config
config/            YAML → Config                       (depends on hirsel.ai/yaml)
index/             front matter → entry fields         (yaml, toml, std.json)
github/            pure request builders and response decoders
kernel/directory/  kernel/repo/
laws/              sim.hirsel, directory_laws.hirsel, repo_laws.hirsel, cross_laws.hirsel, models/
places/directory/  places/repo/                        (M1)
web/               the SPA: src/, public/, locales, src/place/
e2e/               Playwright, fake-github/, fake-mail/
deploy/            host group specs, provisioning notes
```

Fank's module-name rule applies: a dependency item is reachable as `alias.Name` only in
the module named after the last component of the package name. Reference clones stay in
`/tmp/ref-<name>`.

| Lane | Model | Work | Done when |
|---|---|---|---|
| **W0-a** bootstrap | Lead, directly | Create the repository and layout; import only the upstream trees that stay (§5.1), at `e23a34b`, with the MIT notice | `ci/laws.sh` runs on an empty workspace; the SPA typecheck fails only on the deleted imports |
| **W0-b** iface freeze | Astra high | §2.4–2.5 and §2.7 as Hirsel type declarations in `iface/`; the `places.ensure` answer union copied from the frozen spec | `hirsel check iface` passes; every Wave 1 lane compiles against it |
| **W0-c** spikes | Astra high | **S1** one Place with wire + raw route + assets on the pin, or the exact lane that delivers it. **S2** a 32 KiB row, a 512 KiB view, a 128 KiB `Part` call and a 10,000-row scan at default settings. **S3** RS256 from a DER grant, `wrap` → restart → `unwrap` → GitHub call, one request per §4.2 host. **S4** two generated SDKs in one Vite app, nested providers, `openPlace('/place/<key>/hirsel')` in dev. **S5** streamed 27 MB outbound body | A one-page result per spike appended to §7.3 of this document; each **[U]** closed or turned into a named lane |
| **W0-d** Better Auth facts | Sol high | Read `better-auth@1.7.25`: cookie names and attributes, session expiry and update age, limiter rules, error codes, account-linking error | The **[U]** cells in §3 replaced with verified values |

### 6.3 Milestones

| Milestone | Contents | Needs beyond `origin/main` | Gate |
|---|---|---|---|
| **M0** kernels and SPA | Both kernels, the sim and laws, `config/`, `index/`, `github/`; the SPA swapped and building; the Repo Place alone under `hirsel dev` | The yaml/toml publish, for K6 only | All laws green. `hirsel check` and `hirsel test` per member. SPA typecheck, build and performance budgets. Playwright *repository subset* (collections, entry editor, drafts and merge, configuration, media listing, activity, actions) against one dev Repo with a dev token, the test executor and fake GitHub |
| **M1** two Places, single host | `places/directory`, `places/repo`, the executor, media routes, mail, provisioning with `places.ensure`, self-host instructions | 9012 (wire + raw), 3953, 9021 + 3960, classes R2 | The full upstream Playwright list against a Pack Host with real `ensure`: three browser contexts (manager with GitHub, invited collaborator by email code, admin). One smoke run against real GitHub, Google and Resend with test credentials |
| **M2** Fleet and completion | Multi-host deploy, drain and rolling upgrade; packed class children; density check with 10,000 cold Repos; Edge Front TLS; sliding sessions (G2); SMTP if wanted (G3); `places.remove` if F1 is ruled | 9016, classes R3–R5, 3818, 9025, Edge Front 4a | `hirsel fleet drain` of a node with open editors loses no draft and no outbox op (law plus a live run). Measured memory per cold and per dormant Repo reported against the 512 B target |

### 6.4 Lanes

Routing follows Sam's defaults for projects outside Hirsel: Sol high for implementation
from this specification, Opus medium for UI work, Astra high for specification and hard
unspecified work. Workers do not dispatch. Land when build and lint pass. Listed test
reds may ride, **except** reds in drafts, outbox, purge and account-deletion laws, which
are data safety and block. Tests are cases in the named harness, each naming the wrong
implementation it alone catches, with oracles written from this document and from API
documentation, never from the code under test.

**Wave 1 (M0), all parallel after W0-b:**

| Lane | Model | Scope | Laws (harness: bug caught) |
|---|---|---|---|
| **K1** Directory identity | Sol | `users`, `identities`, sessions, `oauth_states`, `email_codes`, `allow_rules`, rate tables, admin, `DeleteAccount` | `directory_laws`: **otp_limits** (a 4th send in 10 min is refused; a non-allowlisted address gets success, no mail, and still consumes the limit; a correct code after 5 wrong ones fails) · **allowlist_gates_every_session** (a rule removed after sign-up stops the next session) · **unverified_email_never_signs_in** · **no_link_by_email** (a signed-out callback never attaches to an existing user) · **last_method_stays** · **delete_account_resumes** (a crash after any step still ends with no row naming the user in any store) |
| **K2** Directory repos | Sol | `repos`, admission, `installations`, `memberships`, `live_admissions`, `deliveries` and normalization, `ops` (invite, remove, purge), `mail_outbox`, `repos.work` | `directory_laws`: **invite_limits_hold** (concurrent invites never pass 100 / 200 per UTC day, and a failed op returns its reservation) · **invite_mail_failure_removes_member** · **delivery_routed_once** · **webhook_never_creates_place** · **ensure_answers** (each of the seven answers; a refusal leaves no `reach`) |
| **K3** Repo access | Sol | `admissions`, `collaborators`, `Config` policy checks, `activity`, `seen` | `repo_laws`: **removed_member_reads_nothing** (after `collab_remove` every view of that Caller ends at that version and every call refuses: catches a cached decision) · **old_admission_is_inert** (`admit(v1)` after `revoke(v2)` grants nothing) · **policy_is_per_path** (differential against a model written from upstream's policy documentation) · **role_is_the_capability_set** (every decision and every `permissions` flag of a member under each role against the same model: catches a role read on one path and not another, and a view that reports more than a call allows) |
| **K4** Repo mirror and views | Sol | `branches`, `tree`, `file_parts`, `entries`, `dir_meta`, `ingest`, `mirror_*`, the paged views | `repo_laws`: **entries_follow_mirror** (after any sequence of batches and a seal, `entries` equals the model's extraction over the files) · **ingest_duplicate_is_inert** · **page_is_stable** (a page's rows equal the model's sort and slice for every sort, search and page) |
| **K5** Repo drafts and outbox | Sol | `drafts`, parts, `outbox`, `claim`/`complete`/`release`, conflicts, `action_runs`, `purge` | `repo_laws`: **one_commit_per_save** (under any interleaving of puts, saves, lease expiry, crash and duplicated `complete`, the model GitHub receives each op once and in order per path) · **edits_during_save_survive** · **conflict_keeps_local** · **denied_author_op_never_runs** · **purge_leaves_nothing** · **editor_reads_keep_to_locale_role_and_frame** (the entry, file and shell views: a fixed file in the locale asked, a draft only for its own user and locale, permissions of the caller's role, `TooLarge` past one image) |
| **K6** `config/` and `index/` | Sol | Typed `Config`, YAML → `Config`, field extraction from YAML/TOML/JSON front matter | Corpus cases from upstream's configuration fixtures and docs: **config_matches_upstream** (a differential against upstream's parser output captured as data, per fixture). *Gated on the registry publish* |
| **K7** `github/` and fakes | Sol | Request builders, decoders, the GitHub model for the sim, the fake GitHub and mail servers for e2e | The model is the oracle for other lanes; its own cases are recorded GitHub documentation examples |
| **L1** sim and cross laws | Sol (Astra reviews the scheduler) | `laws/sim.hirsel`: N+1 stores, virtual clock, seeded scheduler, crash, the queue, `EnsureRepo` | `cross_laws`: **revocation_is_bounded** (no call by a revoked subject, or by a member whose grant ended, commits after the later of revoke delivery and token expiry) · **token_audience_is_one_repo** (and each op is committed with its author's credential) · **work_is_never_stranded** (a queued op is claimed whenever the Directory runs) · **idle_queue_is_not_polled** (no claim without a call since the last `Idle`, and one claim open per Repo) · **grant_end_ends_its_members** (a deleted installation, a repository taken out of one, or a transfer ends exactly the members it granted) |
| **F1** SPA adapter | Opus | `src/place`, providers, generated SDK wiring; delete `src/client`, TanStack Query, the Better Auth client | Typecheck; Playwright `navigation`, `project-loading` |
| **F2** SPA repository pages | Opus | Collections, entry editor, file, media listing, configuration, cache, activity, actions over views and actions | Playwright repository subset; the `optimistic-*` specs |
| **F3** SPA drafts | Opus | §5.5 client side; delete the IndexedDB store | Playwright `local-drafts`, `draft-merge`, `draft-badge` retargeted, plus two contexts editing one entry |
| **F4** SPA Directory pages | Opus | Dashboard, settings, admin, onboarding, the sign-in module | Typecheck in M0; Playwright `authentication`, `admin*`, `account-*` in M1 |

**Wave 2 (M1), after the §6.1 lanes land:**

| Lane | Model | Scope | Gate |
|---|---|---|---|
| **S1** `places/repo` | Sol | Shell: `bind_app`, entries around K3–K5, effects to queue rows and triggers, `Seed` at genesis | `hirsel test` with the Runner fixture (RUNNER-SPEC §12.3): one client per role |
| **S2** `places/directory` | Sol | Shell: raw routes, wire, workers, `provision`, assets and fallback | Fixture tests for each raw route's statuses in §2.8 and §3 |
| **S3** executor and media | Sol | `github` worker, credential choice, retry rules, media streaming | Fake-GitHub fault cases: 409, secondary rate limit, 5xx, token rejected then installation retry |
| **S4** mail | Sol | Resend, templates in 7 locales | Mail sink cases |
| **S5** deploy | Astra spec, Sol build | Host group specs, class declaration, secrets provisioning (incl. §4.1), a `setup` program replacing `pnpm setup:github-app` | A clean machine reaches sign-in from the written steps |
| **E1** full browser suite | Opus | Retarget the upstream specs; three contexts | The M1 gate |

Estimates [E]: W0 two days; Wave 1 four to six days of parallel lanes; Wave 2 three to
five days after its prerequisites; M2 follows the Fleet lanes.

---

## 7. Open questions, genuine blockers, not verified

### 7.1 Core and package gaps

| # | Gap | Evidence | Blocks | Proposed owner |
|---|---|---|---|---|
| **G1** | One Place cannot serve the wire and raw HTTP routes on the commit read | §6.1 | M1 Directory shell | Runtime 9012 slice 2 (existing). Spike S1 confirms |
| **G2** | `auth` has no session renewal | `auth.create` fixed `ttl_ms`; no extend or rotate [V] | Sliding expiry (P9) | New small S&R lane: `auth.renew(tx, t, proof, ttl_ms)` |
| **G3** | No SMTP client in `core/std` or the package list | [V] | SMTP mail parity | New Network package lane, only if SMTP is wanted for 1.0 |
| **G4** | `places` provider, class-child routing, task queue | 9021, 3960, R2, 3953 | M1 | Existing lanes |
| **G5** | Registry publish of the YAML and TOML parsers | §6.1 | Lane K6 | Network, **after Sam supplies the bucket and secrets** |
| **G6** | Packed serving, Fleet class placement, ingress TLS | 3818, R3–R5, Edge Front 4a | M2 | Existing lanes |

Not gaps: a plain OAuth 2.0 flow in `auth` (200 lines of port code); a Place argument on
`useLive` (providers nest); custom claims in scoped tokens (the design passes identity
through `admit` rows instead).

### 7.2 For Sam

Only calls that are irreversible, outward-facing or touch a ruling. None stops W0 or
Wave 1.

1. **D1 refines the ratified text.** Ratified: the Repo holds the outbox worker. Design:
   the Repo holds the outbox *rows*, the Directory holds the *executor and all
   credentials*. The /wholehog option is the design's: one home for secrets, Repos stay
   packable. The alternative (Net and Secret in each Repo) is cleaner in one respect, a
   Repo commits to GitHub without the Directory being up, and costs a process per live
   repository. Work proceeds on D1 unless you say otherwise.
2. **Registry prerequisites (G5).** The bucket and `SNAPSHOT_*` secrets are the one item
   only you can supply. Without them K6 waits; everything else in Wave 1 proceeds.
3. **Public name and relationship to upstream.** The working name is
   `hirsel-lang/pagescms`, private. Publishing a fork under the "Pages CMS" name and logo
   is outward-facing. /wholehog has no opinion here; the cheap default is to keep it
   private until M1 and decide then.
4. **D10 removes plugins and external media providers.** /wholehog option: delete, as
   designed, because the seam is TypeScript server code that no longer exists. It narrows
   the product for self-hosters who used an S3-style media provider.
5. **`retire: Delete` (existing F1).** The port does not wait for it (D12).
6. **Test credentials for the M1 smoke run:** a test GitHub App, a Google OAuth client
   and a Resend key.

### 7.3 Not verified

| # | Item | How it is settled |
|---|---|---|
| ~~U1~~ | **Closed [V] by W0-d, 2026-12-01.** Cookie names, 7-day / 1-day numbers (no token rotation), limiter rules (429 + `X-Retry-After`), `account_not_linked` (302 `?error=`), `TOO_MANY_ATTEMPTS` (403) are in §3.3–§3.5, §3.9 and §3.10. Two findings: implicit linking by verified email *is* on upstream, and "Connect GitHub" does not bind to the session (P10, for the lead to ratify) | §3.10 |
| ~~U2~~ | **Settled by S1: on the pin since `cf492d28`.** One Place serves the wire, site files and raw routes through `PlaceConfig.http`; H1 below is closed | S1 |
| ~~U3~~ | **Closed by S2.** 64 KiB rows pass; a view's first image is capped at 220,904 B, so a 512 KiB view is refused; a 10,000-row scan takes 769,061 steps | S2 |
| ~~U4~~ | **Closed by S3.** PKCS#8 DER file grant signs RS256; strings are `wrap`, `mac`, `verify`, `aead(chacha20-poly1305)` (§4.3 corrected) | S3 |
| ~~U5~~ | **Closed by S3.** `www.googleapis.com` (`/oauth2/v3/certs`) | S3 |
| ~~U6~~ | **Closed by S4.** Two SDKs and nested providers work; `hirsel dev` has no `/place/<key>` route, so the Vite dev server maps it (gap H3) | S4 |
| ~~U7~~ | **Closed by S5.** 27 MiB streamed in 64 KiB writes under an 8 MiB root limit | S5 |
| U8 | The wiring of `auth.revoke_and_notify` / `auth.invalidate` / `auth.monitor` across two Places. The functions exist [V]; the design also pushes `Repo.revoke`, which does not depend on them | Lane S1 |
| ~~U9~~ | **Closed [V] by W0-d, 2026-12-01: no.** Neither upstream nor Better Auth refreshes GitHub user tokens in upstream's setup. Tokens are overwritten at each GitHub sign-in, and an expired token gives "GitHub credentials have expired. Reconnect GitHub." The port matches and drops the unread refresh columns (§3.4 Tokens) | §3.10 G1–G3 |
| U10 | `src/routes/github.$owner.$repo.$branch.$page.tsx` was not read | F2 |
| U11 | **Re-checked at the pin bump to `cf492d28` (2026-12-01).** `HIRSEL-PIN` is `cf492d28`, built as the full `//:hirsel-toolchain` (see `TOOLCHAIN`). Drift since `73faa538`: `jwtbind.verifier` takes no `Net` or trust for a `Static` source; `PlaceConfig.members` is new; the package root of `hirsel.ai/regex` at `96bc5273` is re-digested (`sha256:e97b44c4…`). At `73faa538` the pin contained `28422f41`, `9d5e002a`, `765bc495` and Runtime 9012 slice 2 `49f5c208`. Drift that code against the pin follows: `min_hirsel` is required (`"0.4.4"`); `std.hex.encode`, `std.string.join` and `std.codec.encode` write into a `mut out` argument; `runner.main` and `PlaceConfig.on_migrate` are gone and `PlaceConfig.http` is new; `std.regex` is no longer in `std`, so `kernel/directory` binds `github:hirsel-lang/regex` at `96bc5273`; `auth.create` takes `lifetime_ms`. `std/assets.hirsel` and `runner-operate-http.hirsel` still exist at the pin | Re-check at the next pin bump |
| U12 | `@hirsel/react` published to npm | F1 |
| U13 | Upstream files not read in full: `github/webhook.ts` (1,013 lines), `access/policy.ts`, `cache/*`, `actions/actions.ts`, `content/entry-editor.ts`. The kernels' behaviour for these comes from the upstream documentation and tests during K3–K5 | The lane that ports each |

Outside the spike results below, nothing in this document was executed. Every Hirsel claim
marked **[V]** was read at `28422f41`; every upstream claim at `e23a34b`.

#### W0-c spike results (2026-12-01, toolchain `5479a2c2`)

Every command ran with the `hirsel` of the pin, `5479a2c27673c1be229cde3ca248fe7917a0fac7`.
The spike programs are scratch and are not in this repository; each block gives the
command shape and what it printed. Gaps are named H*n* (Hirsel upstream, with the owning
orchestrator) or P*n* (pagescms, user space).

**S1 (U2): one Place serves wire and raw HTTP routes on the pin (since `cf492d28`).**
- Evidence at `5479a2c2`: `hirsel new s1 --place`, `hirsel dev . -- --origin '{origin}'`,
  then `curl` against the printed address. `GET /` 200 `text/html`, `GET /app.js` 200,
  `GET /hirsel/status` 200, WebSocket upgrade on `/hirsel` answered; `GET /api/x` and
  `POST /api/x` 404. `runner.PlaceConfig` had no route field.
- Re-run at `73faa538` (2026-12-01): the same Place with `PlaceConfig.http =
  Some(PlaceHttp)` and a raw `GET`/`POST /api/x` route never starts under `hirsel dev`:
  `Capacity(requested: 425161590, available: 425031007) at runner.hirsel:541` (the
  serving task's reserve), a constant shortfall of about 130 KB whatever `server_bytes`,
  `state_bytes`, the socket caps, `max_sessions` or `root_limit` are. With `http: None`
  the same Place serves wire and site files as before. The runner law
  `one_origin_serves_app_route_and_wire`, which passes, starts its Place through
  `runner.fixture` rather than the `hirsel dev` launch path.
- What works today: wire plus static files from one Place, through
  `session.site = Some(std.wsock.Site(dir, find, sdk))`. `std.assets` is an HTTP router
  handler, so it waits on the same change.
- Re-run at `cf492d28` (2026-12-01): the same Place with `PlaceConfig.http = Some(PlaceHttp)`
  and raw `GET`/`POST /api/x` starts under `hirsel dev . -- --origin '{origin}'`; on its one
  address `GET /` 200 `text/html`, `GET /app.js` 200, `GET /hirsel/status` 200, `GET /api/x`
  and `POST /api/x` 200 from the Place's handlers, and a `hirsel.8` WebSocket upgrade on
  `/hirsel` answers 101. It starts only once `PlaceHttp.server_bytes` is at least the Place's
  whole server reserve (19,362,896 B here); below that it refuses with `place.server_bytes is
  19362896, above the most this place accepts, <PlaceHttp.server_bytes>` (gap H5).
- **H5 (Runtime):** the refusal names `place.server_bytes` but the bound it compares against
  is `PlaceHttp.server_bytes`, and the needed figure is not documented next to the field.
- ~~**H1 (Runtime, lane 9012):**~~ closed at `cf492d28`. `PlaceConfig.http` is in the pin but a Place that uses it
  fails at start under `hirsel dev` (above). Until that is fixed, a Place that needs raw
  routes (OAuth callbacks, the webhook, media bytes) is a second, HTTP-only Place.

**S2 (U3): rows pass; one view image is capped at 220,904 B.**
- Re-run at `73faa538` (2026-12-01): every view row of the table below is unchanged.
- Evidence: `hirsel test . --test-timeout 300 --rerun --json` on a fixture Place with
  `runner.wire_defaults` and `store.default_settings()`, a `Table[u64, Bytes]`, and a raw
  `runner.wire_client` reader for the `Ended` outcomes.

| Case | Result |
|---|---|
| Write one 64 KiB row, view it | `Returned(Ok)`, view `Complete` |
| View of one row, 220,000 B / 230,000 B | pass / `Refused(Budget(requested 230030, available 220904))` |
| View of 3 × 64 KiB / 4 × 64 KiB / 8 × 64 KiB (512 KiB) | pass / refused / `Refused(Budget(requested 524528, available 220904))` |
| Call argument of 64 KiB / 128 KiB / 262,000 B | pass / pass / pass at `5479a2c2`, `Failed(OutOfBytes(requested 393216, available 327768))` at `73faa538`; 262,090 B and above closes the connection |
| Bare `Bytes` call argument, recovered entry, n = 393,216, at `cf492d28` | 262,092 B returns; 262,093 B is `WindowRefused(262133, 262132)` before sending, and the connection stays open (the next call on it is answered). The same probe on a `transact_unrecovered` entry cannot run: `runner.fixture` keys every transact callee as recovered, so it answers `Refused(NoEntry)` (gap H6) |
| 10,000-row scan (256 B rows) in a `transact` entry | pass; least step bound 769,061 (about 77 per row) against `DEFAULT_STEPS` 2^30 |
| The same scan in a query with byte bound 1 MiB | `Failed(OutOfBytes(requested 917504, available 327168))` |
| Query registered with byte bound 8 MiB | `Refused(Budget(requested …, available 1670752))` |
| View of 700 / 800 rows of 256 B | pass / refused (228,800 B) |

- **H6 (Runtime):** `runner.fixture` has no callee for a `transact_unrecovered` entry, so a
  fixture test cannot call the entries pagescms registers.
- The refusing setting is `session.socket.max_frame`. Its default, 262,144, is also its
  ceiling (`WIRE_FRAME_MAX`), and the first image must fit one frame after the outcome
  reserve: 262,144 − 5 × (8,192 + 48) − 24 − 16 = 220,904 B. No setting raises it.
- **P1 (pagescms):** every view pages so that its first image stays under about 215 KiB,
  and a value larger than that is read through a call or stored in chunks. A file at
  `FILE_MAX` = 512 KiB (§2.10) can be stored as one row but not delivered in one view.
- **H4 (Runtime):** a view's first image cannot span frames. Confirm this is the intended
  limit; pagescms designs to it either way.

**S3 (U4, U5): signing, wrap across a restart, protected outbound calls and host reachability all pass.**
- Evidence: `hirsel run . --grant 'Secret:<param>=file:<abs path> <policy>' --grant 'Net=…'`
  with throwaway keys and a loopback fake; no real credential was used.
- RS256: a PKCS#8 DER file under `sign(rs256)` signs a JWT that
  `openssl dgst -sha256 -verify` accepts. Using that key for HMAC is `Denied`.
- `secret.seal(token, "tls_send(localhost)")`, `secret.wrap` (113-byte blob), a new
  process, `secret.unwrap`: the token then goes out as `Protected(b"Bearer ", token)` over
  verified TLS (status 200, the fake saw the expected header). Unwrapping to a wider policy
  is `Denied`; sending the same header over plain HTTP is `Uncertain(Write(Denied))` and
  nothing reaches the peer.
- Policy strings accepted: `mac`, `verify`, `wrap`, `aead(chacha20-poly1305)`,
  `aead(aes256-gcm)`, `open(chacha20-poly1305)`, `sign(rs256)`, `sign(ed25519)`,
  `tls_send(<host>)`. Refused: `hmac_sha256`, `verify_hmac_sha256`, `aead_seal`,
  `aead_open`, `unwrap`, `sign(eddsa)`. §4.3 now uses the accepted ones.
- Reachability under the §4.2 rules (name-gated `Resolve` and `Tls`, system trust, no
  credentials): `api.github.com` 403 (no `User-Agent` sent), `github.com` 404,
  `oauth2.googleapis.com` 404, `www.googleapis.com/oauth2/v3/certs` 200,
  `api.resend.com` 200. Each completed a verified TLS handshake.
- Google's discovery document names `https://www.googleapis.com/oauth2/v3/certs` as
  `jwks_uri` and `https://oauth2.googleapis.com/token` as the token endpoint.
- A loopback TLS fake needs a local root plus a leaf with `CA:FALSE`; a self-signed leaf
  used as its own root is refused (`Http(Connect(Tls))`).

**S4 (U6): two generated SDKs and nested providers work; `/place/<key>/hirsel` needs a dev-server mapping.**
- Evidence: a workspace of two `hirsel new --place` members with
  `dev: Some([("alpha", DevPlace(sdk: Some([Ts("web/src/sdk/alpha")]), arguments: …)), …])`,
  `hirsel dev .`, one Vite 8 / React 19 app with `@hirsel/react` at `b8767f6`, checked in
  headless Chrome for Testing. `tsc --noEmit` is clean. Both sockets
  (`/place/alpha/hirsel`, `/place/beta/hirsel`) answered 101, both Places reached `Ready`,
  each panel wrote a row (`Returned(Ok(1))`) and saw it in its own live query.
- `hirsel dev` writes one shared `sdk/client/` beside the per-Place directories, so two
  SDKs do not duplicate the client.
- Nested `PlaceProvider`s shadow: hooks read the nearest one. A component that needs the
  outer Place sits between the two providers.
- `hirsel dev` gives each member its own loopback port (`<member>/.hirsel-dev/addresses.json`)
  and answers 404 on `/place/<key>/hirsel`. The generated `openPlace` refuses a URL of
  another origin (`InvalidPlaceOrigin`), so the member's own address cannot be opened
  from the Vite page. A Vite proxy from `/place/<key>` to each member's address, with the
  prefix removed and `ws: true`, makes the production path work unchanged; each member is
  started with `--origin` set to the Vite origin.
- **H3 (DevEx):** `hirsel dev` has no `/place/<key>/hirsel` route; only the launcher Front
  has it. pagescms uses the proxy above until it does.
- **P2 (pagescms, F1):** `@hirsel/react` `b8767f6` targets another SDK generation than the
  pin's. On the pin, `Client.open` takes no `onState` / `onDiagnostic` (state comes from
  `client.observeState`), and subscriptions take no change callback (changes come from
  `signals(client).track`). The app needs about ten lines of glue in its `open` and
  `useLive` openers, or an adapter revision matched to the pin.
- **P3 (pagescms):** the generated `openPlace` defaults to `crashDurable: true`, which
  needs its own `BrowserStorage`; with another storage it fails `CapabilityUnavailable`.

**S5 (U7): a 27 MiB request body streams in bounded memory.**
- Evidence: `hirsel run .` with `root_limit` 8 MiB: 28,311,552 bytes sent as 432 writes of
  64 KiB with a fixed `Content-Length`, over verified TLS with a protected bearer header.
  The loopback sink answered 201, counted 28,311,552 bytes, and its SHA-256 equals the
  value computed independently of the program.
- At `5479a2c2` only the connection-level API existed: `std.http_client.https` (or
  `open_tls`), `start` with `body: Fixed(n)`, `write`, `finish_request`, `head`, `read`.
  The pooled `std.http_client.upload` / `upload_write` / `upload_finish` (`765bc495`) are
  in the `73faa538` pin.
- **P4 (pagescms):** media upload may use the pooled `upload` calls.
- **H2 (Hirsel main), closed by the `73faa538` pin:** `//:hirsel-toolchain` itself is
  still red there (platform_main over the compiler cap), so the bundle is the base
  toolchain plus packages (`TOOLCHAIN`).
