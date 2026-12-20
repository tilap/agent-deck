# agent-deck

[![npm](https://img.shields.io/npm/v/@toolmesh/agent-deck)](https://www.npmjs.com/package/@toolmesh/agent-deck)
[![CI](https://github.com/tilap/agent-deck/actions/workflows/ci.yml/badge.svg)](https://github.com/tilap/agent-deck/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A package manager for AI agent capabilities. It installs skills, agents, commands, rules,
hooks and MCP servers into a project for **Claude Code** and **Cursor**, pins them in a
lockfile, and reinstalls exactly the same thing later: on another machine, in CI, or for
an agent runner.

## Why

Skills, agent prompts and MCP configuration are usually copied by hand from project to
project, or buried in the application code. They drift, nobody knows which version a
project runs, and a fix in one place never reaches the others.

agent-deck moves the agent side out of your code:

- **Capabilities live in plugin marketplaces**, as ordinary git repositories, npm
  packages, archives or local folders, versioned and reviewed on their own.
- **A project only states what it wants** in `agent-deck.json`, the way `package.json`
  lists dependencies.
- **A lockfile pins what it got**: commit, version, content digest. `--frozen` refuses
  anything that does not match, so CI and teammates run the same agents.
- **Both hosts get the same plugins.** One request, installed natively in Claude Code and
  copied into `.cursor/` for Cursor.
- **Roles are profiles.** A builder, a tester and a reviewer each get their own prompt and
  plugins on top of a shared base.

## Install

Requires Node.js 22.14 or later and `git`.

```bash
npm i -g @toolmesh/agent-deck
# or run it without installing
npx @toolmesh/agent-deck --help
```

A project set up with 0.1.x renames its files first, and every command refuses to run until
then: see [MIGRATION.md](MIGRATION.md).

## Quick start

```bash
agent-deck init
agent-deck add owner/marketplace-repo@plugin-name --ref v0.1.0
agent-deck add anthropics/skills --skill pdf
agent-deck add ./plugins/my-plugin
```

`init` wires `.gitignore`, `AGENTS.md` and `CLAUDE.md`. `add` writes the request to
`agent-deck.json`, pins it in `agent-deck.lock.json` and installs it for Claude Code and
Cursor. Commit both files; `.ai/agent-deck/installed/` stays on the machine and comes back
with `agent-deck install`.

On another machine, or in CI:

```bash
agent-deck install --frozen
```

While editing a plugin in a local checkout, install that working tree and leave the
committed request as it is:

```bash
agent-deck link /path/to/marketplace@plugin-name
```

Each profile is an agent role (builder, tester, reviewer) with its own prompt and plugins,
installed on top of the base:

```bash
agent-deck profile new builder
agent-deck add anthropics/skills --skill pdf --profile builder
agent-deck profile use builder
```

`profile use` installs the base plus that profile, points Claude at the profile prompt and
writes the Cursor rule from the same file. Open a new Claude session, or reload Cursor, to
pick it up. See [Profiles](#profiles).

## How it maps to npm

| npm                 | agent-deck                                                                     | Commit |
| ------------------- | ------------------------------------------------------------------------------ | ------ |
| `package.json`      | `agent-deck.json` — what you ask for                                           | yes    |
| `package-lock.json` | `agent-deck.lock.json` — commits, versions, digests, contents                  | yes    |
| `node_modules/`     | `.ai/agent-deck/installed/plugins/<id>/` — each plugin, normalized             | no     |
| —                   | `.ai/agent-deck/installed/state.json` — what agent-deck wrote on this machine  | no     |
| —                   | `.ai/agent-deck/profiles/<name>/` — agent profiles (see [Profiles](#profiles)) | yes    |
| —                   | `agent-deck.local.json` — links to working trees                               | no     |

## Commands

```
agent-deck init [--commit-copies]
agent-deck add <source> [--skill <name>]… [--ref <ref>] [--profile <name>]
agent-deck remove <id> [--profile <name>]
agent-deck install [--frozen]
agent-deck update [<id>…] [--profile <name>]
agent-deck status
agent-deck outdated
agent-deck link <folder>[@<plugin>] [--skill <name>]…
agent-deck unlink <id>
agent-deck profile new|use|off|list [<name>]
agent-deck materialize --out <dir> [--profile <name>] [--json]
```

| Command       | Effect                                                                                                                                                                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `init`        | Wire agent-deck into the project: see [Set up a project](#set-up-a-project)                                                                                                                                                     |
| `add`         | Resolve, install, and lock. The request is written only if that succeeds. Creates `agent-deck.json` if needed                                                                                                                   |
| `remove`      | Drop the request, its normalized tree, its installed files, and its lock entry                                                                                                                                                  |
| `install`     | Make the project match the base and the active profile, pinned by the locks. `--frozen` for CI                                                                                                                                  |
| `update`      | Resolve refs again (all, or the ids given) and rewrite the lock                                                                                                                                                                 |
| `status`      | Active profile, every request (`[base]`, `[profile x]`, `[link]`) and its lock pin, and every mismatch between request, lock, `.ai/agent-deck/installed/`, hosts, and `.gitignore`. Never touches the network. Exit 1 on errors |
| `outdated`    | Lock pins vs what each ref or range points to now, and newer release tags. Exit 1 when behind                                                                                                                                   |
| `link`        | Install a local folder (a git checkout, uncommitted files included, or any folder of skills). Not locked                                                                                                                        |
| `unlink`      | Drop the link; reinstall the committed request if there is one                                                                                                                                                                  |
| `profile`     | Agent profiles: see [Profiles](#profiles)                                                                                                                                                                                       |
| `materialize` | Build the base and one profile into a folder, for a tool that launches agents: see [Materialize](#materialize)                                                                                                                  |

Every command takes `-C <dir>` (`--project`), `--force` (let copy mode replace a file agent-deck
did not write), and `--help`. An option a command does not take is refused.

Advanced options: `add --id <id> --path <dir in source> --sha256 <hex> --no-install`,
`remove --keep-files` and `unlink --keep-files`, `link --id <id> --path <dir> --no-install`.

## Set up a project

```bash
agent-deck init                  # once per project; safe to run again
agent-deck init --commit-copies  # same, but commit the copies in .claude/ and .cursor/
```

| File              | `agent-deck init`                                        | Afterwards                                                                       |
| ----------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `agent-deck.json` | Created when missing                                     | `agent-deck add` / `remove`                                                      |
| `.gitignore`      | Created when missing; agent-deck's managed block written | `agent-deck install` rewrites the block                                          |
| `AGENTS.md`       | Created when missing                                     | `agent-deck install` rewrites its `## Skills` block                              |
| `CLAUDE.md`       | Created when missing, or given an `@AGENTS.md` line      | `agent-deck profile use` / `off` add or drop `@.ai/agent-deck/current/prompt.md` |

`CLAUDE.md` imports `AGENTS.md`, so Claude Code reads what Cursor reads: write project
instructions once, in `AGENTS.md`.

agent-deck's block in `.gitignore` sits between two markers and is rewritten whole; lines
outside it are never touched:

```
# >>> @toolmesh/agent-deck (managed: rewritten by agent-deck install)
.ai/agent-deck/installed/
.ai/agent-deck/current
agent-deck.local.json
.cursor/rules/agent-deck-profile.mdc
/.cursor/skills/commit
…
# <<< @toolmesh/agent-deck
```

Besides the local files, it lists every path copy mode writes in `.claude/` and `.cursor/`
for every plugin the base **or any profile** pins, read from the committed locks, for every
host that is not `off`: like `node_modules`, they come back with `agent-deck install`, so the
repository holds only the intent (`agent-deck.json`, locks, profiles). The block does not
depend on the active profile or on which CLIs a machine has: `agent-deck profile use` never
changes `.gitignore`, and adding to or removing from a profile that is not active updates it. `agent-deck init --commit-copies` sets
`"gitignoreCopies": false` in `agent-deck.json`: the copies stay out of the block and get
committed, so a fresh clone works in Cursor before `agent-deck install`. Shared files agent-deck edits
(`.mcp.json`, `.cursor/mcp.json`, `AGENTS.md`, `CLAUDE.md`) are never ignored.

`agent-deck install` never creates `.gitignore`; `agent-deck status` warns when the block is missing.

## Profiles

A profile is an agent role — builder, tester, reviewer — with its own prompt and plugins,
on top of the base every profile gets:

```
agent-deck.json, agent-deck.lock.json                          the base (committed)
.ai/agent-deck/profiles/builder/prompt.md                      the builder's prompt (committed)
.ai/agent-deck/profiles/builder/agent-deck.json, …lock.json    the builder's plugins (committed)
.ai/agent-deck/current → profiles/builder                      the active profile (local)
.ai/agent-deck/installed/                                      installed plugins and state (local)
```

```bash
agent-deck profile new builder                         # prompt.md and an empty request
agent-deck add anthropics/skills --skill pdf --profile builder
agent-deck profile use builder                         # base + builder installed; then a new Claude session / reload Cursor
agent-deck profile use tester                          # builder's plugins leave, tester's arrive, the base is untouched
agent-deck profile off
agent-deck profile list                                # * marks the active one
```

`agent-deck add --profile x` on a profile that is not active resolves and locks the plugin in
`.ai/agent-deck/profiles/x/` without installing it. A plugin id belongs to the base or to a
profile, not both.

The prompt follows `.ai/agent-deck/current`: `profile use` adds
`@.ai/agent-deck/current/prompt.md` to `CLAUDE.md` once, and writes
`.cursor/rules/agent-deck-profile.mdc` (`alwaysApply`) from the profile's `prompt.md`.
`profile off` removes both. `.ai/agent-deck/current` and the Cursor rule are in agent-deck's
`.gitignore` block.

## Materialize

`agent-deck materialize` builds what an agent needs to run, without installing anything in the
project: the base and one profile (or the base alone), as pinned by their locks, each
plugin in `<out>/<id>/` with its Claude Code and Cursor manifests.

```bash
agent-deck materialize --profile builder --out /tmp/agents/builder --json
```

```json
{
  "profile": "builder",
  "prompt": "/path/to/project/.ai/agent-deck/profiles/builder/prompt.md",
  "out": "/tmp/agents/builder",
  "plugins": [
    {
      "id": "git-workflow",
      "path": "/tmp/agents/builder/git-workflow",
      "integrity": "sha256-…",
      "components": { "skills": ["commit", "…"], "…": [] }
    }
  ]
}
```

- Always frozen: a request a lock does not pin, or content that differs from its
  integrity, is refused.
- `--profile` names the profile; `.ai/agent-deck/current` is not read, so several profiles can be
  built side by side. Local links are ignored: the output is what is committed.
- Writes only in `--out`: nothing in `.claude/`, `.cursor/`, the locks, `.ai/agent-deck/installed/`,
  `.gitignore`, or `AGENTS.md`. A plugin already in `--out` with the locked integrity is
  kept; a folder of a plugin no longer requested is removed.

Load the result with `claude --plugin-dir <out>` (Claude loads every plugin in the folder)
or one `cursor-agent --plugin-dir <out>/<id>` per plugin, and pass `prompt` as the
agent's instructions.

## Sources

| You type                            | Request                                                       |
| ----------------------------------- | ------------------------------------------------------------- |
| `owner/repo@plugin`                 | `{ "source": "github:owner/repo", "plugin": "plugin" }`       |
| `owner/repo`                        | a single-plugin repository, or a repository of skills         |
| `owner/repo --skill a --skill b`    | only those skills                                             |
| `https://github.com/owner/repo`     | same as `owner/repo`                                          |
| `git+https://gitlab.com/t/r.git#v1` | `{ "source": "git:https://gitlab.com/t/r.git", "ref": "v1" }` |
| `git@host:team/repo.git`            | any git host over SSH                                         |
| `npm:@scope/pkg@^2`                 | `{ "source": "npm:@scope/pkg", "version": "^2" }`             |
| `https://…/kit.zip` (or `.tar.gz`)  | `{ "source": "archive:https://…/kit.zip" }`                   |
| `./plugins/name`                    | `{ "source": "path:plugins/name" }`                           |
| `./plugins@name`                    | `{ "source": "path:plugins", "plugin": "name" }`              |

The id defaults to the plugin name (or the repository name); `--id` overrides it.
Without `--ref`, agent-deck takes the default branch and locks the commit it found.

`./path` is a directory inside the project. The request stores `path:<relative>` (no leading
`./`) and the lock stores that path plus the integrity of the normalized tree. `agent-deck install`
re-reads the directory; `--frozen` refuses when the files no longer match the lock. A path
without `./` is a GitHub `owner/repo`. A folder outside the project is `agent-deck link`.

Inside a fetched source, agent-deck finds the plugin the way Claude Code and Cursor do:

- `.claude-plugin/marketplace.json` or `.cursor-plugin/marketplace.json`, with every
  Claude Code plugin source: relative path (and `metadata.pluginRoot` bare names),
  `github`, `url`, `git-subdir`, `npm`, and `archive`. A source object is fetched in turn
  and its own commit is locked as `nested`. `command` sources are refused.
- `strict` semantics: an entry without `plugin.json` is the manifest (e.g. the skill
  lists of `anthropics/skills`); a `strict: false` entry that declares components next
  to a `plugin.json` is a conflict.
- Custom component paths in `.claude-plugin/plugin.json` or `.cursor-plugin/plugin.json`
  (`skills`, `agents`, `commands`, `rules`, `hooks`, `mcpServers`).
- No marketplace: `plugins/<name>/`, a plugin at the root, a `skills/*/SKILL.md`
  repository, or a single `SKILL.md` at the root.

## What gets installed

Every plugin is first normalized under `.ai/agent-deck/installed/plugins/<id>/`: `skills/`, `agents/`,
`commands/`, `rules/`, `hooks/hooks.json`, `mcp.json`, its support files, and generated
`.claude-plugin/plugin.json`, `.cursor-plugin/plugin.json`, and root `plugin.json`. That
tree loads as is with `claude --plugin-dir` and `cursor-agent --plugin-dir`.
`.ai/agent-deck/installed/.claude-plugin/marketplace.json` lists every installed plugin as a local
marketplace.

Then each host is activated. `agent-deck.json` can set a mode per host:

```json
{ "plugins": [], "hosts": { "claude": "native", "cursor": "copy" } }
```

| Mode     | Claude Code                                                                                    | Cursor                              |
| -------- | ---------------------------------------------------------------------------------------------- | ----------------------------------- |
| `native` | default — `.ai/agent-deck/installed/` is a local marketplace; each plugin is installed from it | not supported, falls back to `copy` |
| `copy`   | vendor components into `.claude/`, `.mcp.json`                                                 | default — vendor into `.cursor/`    |
| `off`    | nothing for that host                                                                          | nothing for that host               |

**Native (Claude Code).** agent-deck runs `claude plugin marketplace add <project>/.ai/agent-deck/installed --scope
local`, then `claude plugin install <id>@<marketplace> --scope local` for each plugin (and
`plugin uninstall` when it goes). An installed plugin needs no further call: Claude reads
its tree, so hooks, commands, agents, MCP servers, and `${CLAUDE_PLUGIN_ROOT}` work as the plugin
author intended, and skills are namespaced (`impeccable:impeccable`). The registration is
recorded in `.claude/settings.local.json` and in the user's plugin registry, so every
machine runs `agent-deck install` once. Without the `claude` CLI on `PATH` (or
`AGENT_DECK_CLAUDE_BIN`), agent-deck falls back to copy mode and says so. The marketplace is named
`agent-deck-<folder>-<hash of the project path>`: Claude keeps one directory per marketplace name for the
whole user account, so each project gets its own name and projects never collide. It is removed when no
plugin is installed from it. A project installed by 0.1.1 or earlier, which used the shared name `agent-deck`,
is moved to the new name by the next `agent-deck install`.

**Cursor.** `cursor-agent` ignores plugin paths returned by a `workspaceOpen` hook, so Cursor uses copy mode. Agent runners can still pass
`.ai/agent-deck/installed/plugins/<id>` to `cursor-agent --plugin-dir`.

Copy mode writes:

| Component                               | Claude Code              | Cursor                   |
| --------------------------------------- | ------------------------ | ------------------------ |
| Skills                                  | `.claude/skills/<name>/` | `.cursor/skills/<name>/` |
| Agents (nested folders kept)            | `.claude/agents/`        | `.cursor/agents/`        |
| Commands                                | `.claude/commands/<id>/` | `.cursor/commands/<id>/` |
| Rules                                   | —                        | `.cursor/rules/<id>/`    |
| Support files                           | `.claude/plugins/<id>/`  | `.cursor/plugins/<id>/`  |
| MCP (keys `agent-deck__<id>__<server>`) | `.mcp.json`              | `.cursor/mcp.json`       |

Relative links from a skill to a support file are rewritten to the per-plugin directory.
`${CLAUDE_PLUGIN_ROOT}`, `${CURSOR_PLUGIN_ROOT}`, and `${PLUGIN_ROOT}` are replaced with
that directory in skills and MCP servers. Hooks are not active in copy mode; agent-deck and
`agent-deck status` say so. Copy mode refuses to write a path another plugin owns, or one agent-deck did not write
(`--force` replaces the latter).

Optional `skills/<name>/DEFAULT_USAGE.md` is not copied. Its body is stored in the lock
as `agentsSnippets` and, when `AGENTS.md` exists and `writeAgentsMd` is true, written to
a marked `## Skills` block. `agent-deck install` never creates `AGENTS.md`; `agent-deck init` does.

## agent-deck.json

Settings: `"hosts"` (see above), `"agentsMd": false` to leave `AGENTS.md` alone (the
lock mirrors it as `writeAgentsMd`), and `"gitignoreCopies": false` to commit the copies
(see [Set up a project](#set-up-a-project)).

```json
{
  "plugins": [
    {
      "id": "impeccable",
      "source": "github:pbakaus/impeccable",
      "plugin": "impeccable",
      "ref": "v4.5.2"
    },
    {
      "id": "doc-skills",
      "source": "github:anthropics/skills",
      "plugin": "document-skills"
    },
    { "id": "fmt", "source": "npm:@acme/formatter", "version": "^2" }
  ]
}
```

## agent-deck.lock.json

Format 1, committed. One entry per id: the request, what it resolved to, the integrity of
the normalized tree, its components, and its `AGENTS.md` snippets. Nothing in it depends
on the machine.

```json
{
  "lockfileVersion": 1,
  "writeAgentsMd": true,
  "plugins": [
    {
      "id": "impeccable",
      "request": {
        "id": "impeccable",
        "source": "github:pbakaus/impeccable",
        "plugin": "impeccable"
      },
      "resolved": {
        "type": "git",
        "url": "https://github.com/pbakaus/impeccable.git",
        "sha": "c63b8dd7…"
      },
      "integrity": "sha256-…",
      "components": {
        "skills": ["impeccable"],
        "agents": ["…"],
        "commands": [],
        "rules": [],
        "hooks": true,
        "mcp": []
      },
      "agentsSnippets": []
    }
  ]
}
```

`install` keeps each pin while the request is unchanged; `update` moves it. A plugin
whose pin, normalized tree, host modes, and installed files all match what is on disk is
skipped (`up to date`): no fetch, no copy, no `claude` call. Fetches are cached under
`~/.cache/agent-deck/` by commit, by exact npm version, and by archive digest, so a
pinned source is downloaded once per machine.
`install --frozen` refuses a request the lock does not pin, a lock entry nothing
requests, and a normalized tree whose integrity differs — use it in CI.

`.gitignore`: see [Set up a project](#set-up-a-project).

## Developing a plugin

`link` installs a local folder — a git checkout (uncommitted files included, `.gitignore`
respected) or any directory of skills — without touching `agent-deck.json` or the lock. The link lives in `agent-deck.local.json` and replaces a
committed request with the same id.

```bash
agent-deck link /path/to/my-plugins@my-plugin --project /path/to/app
# edit the skill, then pick up the working tree again:
agent-deck install --project /path/to/app
agent-deck unlink my-plugin --project /path/to/app
```

Caches live under `~/.cache/agent-deck/` (override with `AGENT_DECK_CACHE`).
`AGENT_DECK_LOCAL_<owner>__<repo>` points a GitHub source at a local checkout for scripts and
integration tests: the current branch and `HEAD` use the working tree, any other ref is
checked out from a local clone.

## Auth

Uses the machine’s existing `git` access (SSH agent, `gh`, credential helper) and npm
configuration. No tokens are stored by this CLI. npm packages are packed with
`--ignore-scripts`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 Julien La Vinh
