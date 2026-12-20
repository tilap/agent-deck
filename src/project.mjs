import fs from "node:fs";
import path from "node:path";
import { emptyLockfile, readLockfile, writeLockfile } from "./lockfile.mjs";
import { DECK_DIR, CURRENT_LINK_PATH, PLUGINS_FILE } from "./paths.mjs";
import { emptyPlugins, mergePluginRequests, readLocalPlugins, readPlugins } from "./plugins.mjs";

/**
 * A project's plugin set: the base (root agent-deck.json and lock, committed),
 * plus the active profile (.ai/agent-deck/profiles/<name>/agent-deck.json and lock), plus local links.
 * Every command works on this merged view; locks are split back on save.
 */

export const PROFILES_DIR = `${DECK_DIR}/profiles`;
export const CURRENT_LINK = CURRENT_LINK_PATH;

export function profileDir(projectRoot, name) {
  return path.join(projectRoot, PROFILES_DIR, name);
}

export function isValidProfileName(name) {
  return typeof name === "string" && /^[A-Za-z0-9._-]+$/.test(name) && name !== "current" && !name.startsWith(".");
}

/**
 * A file only a 0.1.x project still has, or null: its old install, or a request that
 * was not renamed. Nothing reads them any more, so a command would start over.
 */
export function leftoverFrom01(projectRoot) {
  const has = (rel) => fs.existsSync(path.join(projectRoot, rel));
  if (has(".ai/installed/state.json")) return ".ai/installed/";
  if (has("ai-plugin.json") && !has(PLUGINS_FILE)) return "ai-plugin.json";
  if (!has(".ai/profiles") || has(PROFILES_DIR)) return null;
  const names = fs.readdirSync(path.join(projectRoot, ".ai/profiles"));
  const found = names.map((name) => `.ai/profiles/${name}/ai-plugin.json`).find(has);
  return found ?? null;
}

/** The active profile, from the .ai/agent-deck/current link, or null. */
export function activeProfile(projectRoot) {
  const link = path.join(projectRoot, CURRENT_LINK);
  try {
    if (!fs.lstatSync(link).isSymbolicLink()) return null;
  } catch {
    return null;
  }
  const name = path.basename(fs.readlinkSync(link));
  return fs.existsSync(path.join(profileDir(projectRoot, name), PLUGINS_FILE)) ? name : null;
}

/** Profile names: folders of .ai/agent-deck/profiles/ that hold an agent-deck.json. */
export function listProfiles(projectRoot) {
  const dir = path.join(projectRoot, PROFILES_DIR);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && isValidProfileName(d.name))
    .filter((d) => fs.existsSync(path.join(dir, d.name, PLUGINS_FILE)))
    .map((d) => d.name)
    .sort();
}

/**
 * @param {string} projectRoot
 * @param {{ profile?: string | null }} [options] profile to merge; default: the active one
 */
export function loadProject(projectRoot, options = {}) {
  const profile = options.profile === undefined ? activeProfile(projectRoot) : options.profile;
  const base = readPlugins(projectRoot);
  const baseLock = readLockfile(projectRoot);
  const profileRoot = profile ? profileDir(projectRoot, profile) : null;
  if (profileRoot && !fs.existsSync(path.join(profileRoot, PLUGINS_FILE))) {
    throw new Error(`No profile "${profile}" (${path.relative(projectRoot, profileRoot)}/${PLUGINS_FILE})`);
  }
  const prof = profileRoot ? readPlugins(profileRoot) : null;
  const profLock = profileRoot ? readLockfile(profileRoot) : null;

  /** Where each committed request lives: "base" or the profile name. */
  const owner = new Map();
  for (const p of base?.plugins ?? []) owner.set(p.id, "base");
  for (const p of prof?.plugins ?? []) {
    if (owner.has(p.id)) {
      throw new Error(`"${p.id}" is requested by both ${PLUGINS_FILE} and profile "${profile}". Keep one.`);
    }
    owner.set(p.id, profile);
  }

  const committed = {
    ...(base?.hosts ? { hosts: base.hosts } : {}),
    plugins: [...(base?.plugins ?? []), ...(prof?.plugins ?? [])],
  };
  const doc = mergePluginRequests(committed, readLocalPlugins(projectRoot));

  const lock = emptyLockfile();
  lock.writeAgentsMd = base?.agentsMd !== false;
  lock.plugins = [...(baseLock?.plugins ?? []), ...(profLock?.plugins ?? [])].filter(
    (entry, i, all) => all.findIndex((e) => e.id === entry.id) === i,
  );

  /** Split a merged lock back into the base lock and the profile lock. */
  const saveLock = (merged) => {
    const pick = (where) => ({
      lockfileVersion: merged.lockfileVersion,
      writeAgentsMd: lock.writeAgentsMd,
      plugins: merged.plugins.filter((e) => owner.get(e.id) === where),
    });
    if (base || merged.plugins.some((e) => owner.get(e.id) === "base") || baseLock) {
      writeLockfile(projectRoot, pick("base"));
    }
    if (profileRoot) writeLockfile(profileRoot, pick(profile));
  };

  return {
    root: projectRoot,
    profile,
    profileRoot,
    base: base ?? emptyPlugins(),
    prof,
    doc,
    lock,
    owner,
    saveLock,
    exists: Boolean(base || prof || doc.plugins.length > 0),
  };
}
