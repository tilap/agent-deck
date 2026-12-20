# Migrating

## 0.1.x to 1.0

1.0 names agent-deck's files after the tool and keeps them in `.ai/agent-deck/`:

| 0.1.x                   | 1.0                                |
| ----------------------- | ---------------------------------- |
| `ai-plugin.json`        | `agent-deck.json`                  |
| `ai-plugin.lock.json`   | `agent-deck.lock.json`             |
| `ai-plugin.local.json`  | `agent-deck.local.json`            |
| `.ai/profiles/<name>/`  | `.ai/agent-deck/profiles/<name>/`  |
| `.ai/installed/`        | `.ai/agent-deck/installed/`        |
| `.ai/current`           | `.ai/agent-deck/current`           |

A project needs this migration when it has `ai-plugin.json`, `.ai/profiles/` or
`.ai/installed/`. 1.0 does not read the old names: there, every command refuses to run and
names this file.

Run steps 1 to 3 from the project root in **every clone, worktree and machine** that has
agent-deck installed: the installed files are local to each one. Commit the result of the
first run; every other one pulls that commit, then runs the steps. If git refuses to pull
because agent-deck left edits in committed files (`.gitignore`, `AGENTS.md`, `.mcp.json`,
`.cursor/mcp.json`: a link does that), `git stash` first: step 3 writes those edits again.

A machine whose `.claude/settings.local.json` names a marketplace `agent-deck`, with no
suffix, last installed with 0.1.1 or earlier: it runs
`npx -y @toolmesh/agent-deck@0.1.2 install` first, while `ai-plugin.json` is still there.

### 1. Remove the old install

0.1.2 uninstalls everything it wrote when nothing is requested. The script gives it an
empty request and keeps your own files out of its reach, then puts them back. It prints the
active profile: keep that name for step 3.

```bash
bash <<'SH'
set -eu
if [ ! -d .ai/installed ]; then echo "Nothing installed by 0.1.x here."; exit 0; fi
if [ -L .ai/current ]; then echo "Active profile: $(basename "$(readlink .ai/current)")"; fi
keep=$(mktemp -d)
restore() {
  rm -f ai-plugin.json ai-plugin.lock.json
  find "$keep" -mindepth 1 -maxdepth 1 -exec mv -f {} . \;
  rmdir "$keep"
}
trap restore EXIT
for f in ai-plugin.json ai-plugin.lock.json ai-plugin.local.json AGENTS.md .gitignore; do
  if [ -e "$f" ] || [ -L "$f" ]; then mv "$f" "$keep/"; fi
done
echo '{"plugins":[]}' > ai-plugin.json
npx -y @toolmesh/agent-deck@0.1.2 profile off
rm -rf .ai/installed
SH
```

### 2. Rename

Safe to run again, and needed after a pull too: `ai-plugin.local.json` is not committed.

```bash
bash <<'SH'
set -eu
mkdir -p .ai/agent-deck
if [ -d .ai/profiles ] && [ ! -e .ai/agent-deck/profiles ]; then
  mv .ai/profiles .ai/agent-deck/profiles
fi
for dir in . .ai/agent-deck/profiles/*/; do
  for ext in json lock.json local.json; do
    if [ -f "$dir/ai-plugin.$ext" ]; then mv "$dir/ai-plugin.$ext" "$dir/agent-deck.$ext"; fi
  done
done
SH
```

### 3. Install with 1.0

```bash
npx -y @toolmesh/agent-deck@1 install
npx -y @toolmesh/agent-deck@1 profile use <name>   # only if step 1 printed an active profile
npx -y @toolmesh/agent-deck@1 status               # exits 0
```

### 4. Update what refers to the old names

Once per repository, in the commit that holds the renames. Look for paths in scripts, CI,
Dockerfiles, ignore lines outside agent-deck's block, tool configurations, code and docs:

```bash
git grep -nE 'ai-plugin|\.ai/(installed|profiles|current)'
```

A `path:` plugin whose files you edit here changes its digest: run `install` again and
commit the lock.

Then move every pinned version of the CLI to 1.0.0, in the project's own pinning style
(exact or `^1.0.0`), and update the package manager's lockfile: a `0.1.x` range never
installs it.

```bash
git grep -n '@toolmesh/agent-deck'
```

Two things these searches miss: a script or document that calls a globally installed
`agent-deck` (a 0.1.x one recreates `ai-plugin.json`), and programs outside the repository
that read its old paths.
