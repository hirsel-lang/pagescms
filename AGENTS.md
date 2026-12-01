# Working on pagescms

Pages CMS 3.0 ported to Hirsel as two Places, Directory and Repo. The design is
[docs/DESIGN.md](docs/DESIGN.md); its section numbers (§) are the reference for every lane.
Work on `main` directly; push small and often.

## Privacy (hard rule)

This repository is private and is not a GitHub fork. Never @-mention upstream maintainers,
never open or comment on issues or pull requests in the upstream repository, and never put
upstream issue or PR numbers or URLs in commits, PRs or code comments. The MIT attribution
lives only in `LICENSES/` and `UPSTREAM`.

## Build and test

The Hirsel toolchain is the commit in `HIRSEL-PIN`. On the lane host use the shared bundle
named in `TOOLCHAIN`; do not build your own unless your brief says so.

```sh
export HIRSEL=$(cat /workspace/code/pagescms-toolchain/CURRENT)
TMPDIR=/dev/shm/pagescms-$LANE HIRSEL=$HIRSEL ci/laws.sh   # from the repository root
```

`ci/laws.sh` runs `hirsel check <member> --locked` for every member of `hirsel.hcfg`, then
`hirsel test <member> --locked --test-timeout 300` for each member that declares `tests`.
`hirsel check .` is refused: the root is a workspace, not a package. A change to any
member's dependencies rewrites `hirsel.lock`; commit it.

The SPA: `cd web && pnpm install && pnpm typecheck`, `pnpm build` (Vite into `web/dist`,
then the performance budget, §5.6).

**Module names.** A source reaches a dependency's item as `alias.Name` only in the
dependency's module whose name is the last component of its package name
(`hirsel.ai/pagescms/iface` → module `iface`); any other module is `alias.module.Name`.
Every member keeps its public surface in that module, and its test sources join it.

## Layout (§6.2)

```
hirsel.hcfg        pkg_v1.Workspace(members: [...])
HIRSEL-PIN         toolchain commit
TOOLCHAIN          where the shared toolchain bundle for HIRSEL-PIN lives on the lane host
UPSTREAM           imported upstream trees; MIT notices in LICENSES/
ci/laws.sh         hirsel check / hirsel test per member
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

Every Wave 1 member already exists as an empty package that depends on `iface` and is listed
in `hirsel.hcfg`, so a Wave 1 lane edits only its own member and never the workspace manifest.
`places/` and `deploy/` do not exist yet; the M1 lane that first writes one creates it and
adds the member.

## Package map

| Path | Package | Lane | DESIGN |
|---|---|---|---|
| `iface/` | `hirsel.ai/pagescms/iface` | W0-b | §2.4, §2.5, §2.7, §2.9 |
| `config/` | `hirsel.ai/pagescms/config` | K6 | D9 |
| `index/` | `hirsel.ai/pagescms/index` | K6 | §2.5 `entries` |
| `github/` | `hirsel.ai/pagescms/github` | K7 | §2.9, §3.8 |
| `kernel/directory/` | `hirsel.ai/pagescms/directory_kernel` | K1, K2 | §2.4, §3 |
| `kernel/repo/` | `hirsel.ai/pagescms/repo_kernel` | K3, K4, K5 | §2.5–2.7 |
| `laws/` | `hirsel.ai/pagescms/laws` | L1 | §2.9 |

`iface/` is frozen: `iface.hirsel` (ids, limits, refusals, auth-facing types, the `ensure`
answers), `wire.hirsel` (webhook `Event`, `RepoCall`/`RepoReply`, `DirectoryItem`, the two
effect unions, GitHub and mail as data), `config.hirsel` (typed `Config`) and `rows.hirsel`
(rows of tables more than one lane touches), all in module `iface`. A lane that needs a
shared type changed changes it there and `docs/DESIGN.md` in the same push.

A lane adds dependencies only in its own member's `hirsel.hcfg`.

## Tests

A test is worth the real bug it alone catches. Before you write one, answer:

1. Which plausible real bug does it catch, or which bug was actually found (red on the unfixed code)?
2. Is it the only test that catches it? If an existing harness, differential, property or law already would, add a case there instead.
3. Does the expected value come from an independent oracle (spec, hand-derived value, reference implementation, invariant), not from the code under test, a shared helper or a pasted run output?
4. Would a behaviour-preserving refactor break it? Then it is a change detector.

Never write wrappers of existing tests, per-item copies of a differential, re-pinned counts
or digests, count/presence/does-not-throw checks standing in for behaviour, assertions on
internal or printed shape, or tests of constructors, defaults, getters and derives. Delete
the tests of machinery a change removes. Upstream's Playwright suite in `e2e/` is the
acceptance list (§5.6).

## Rules

- `/wholehog`: build the end state and delete what it replaces in the same change. No
  compatibility readers, shims or flags for older shapes of this repository's rows or wire
  types.
- Secrets are never committed, logged or put on Boat VMs.
- Reference clones go in `/tmp/ref-<name>`, never in this repository.
