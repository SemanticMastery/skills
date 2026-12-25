/**
 * Scratch chunk contract (KTD6).
 *
 * Default scratch root: ~/.content-pipeline/scratch (os.homedir()).
 * `--scratch-dir` overrides it. `--from` must resolve inside the scratch root.
 * A successful apply deletes the applied scratch file; a rejected apply keeps
 * it so the same unit can be fixed and re-applied.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function defaultScratchRoot() {
  return path.join(os.homedir(), ".content-pipeline", "scratch");
}

/** Resolve the scratch directory from an explicit flag, creating it on demand. */
export function resolveScratchDir(flag) {
  const raw = String(flag || "").trim();
  const dir = raw ? path.resolve(raw) : defaultScratchRoot();
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Resolve `--from` against the scratch root.
 * Returns `{ path }` when the file resolves inside the root and exists, else
 * `{ error: "bad_from", ... }`.
 */
export function assertScratchPath(from, scratchDir) {
  const raw = String(from || "").trim();
  if (!raw) return { error: "bad_from", reason: "empty" };
  const root = path.resolve(scratchDir || defaultScratchRoot());
  const resolved = path.resolve(raw);
  const rel = path.relative(root, resolved);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    return { error: "bad_from", from: raw, scratch_dir: root };
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return { error: "bad_from", reason: "not_found", from: raw, scratch_dir: root };
  }
  return { path: resolved };
}

/**
 * Read a chunk file that was validated to live inside the scratch root.
 * Caller deletes it on success with cleanupScratch.
 */
export function readScratchFile(from, scratchDir) {
  const checked = assertScratchPath(from, scratchDir);
  if (checked.error) return checked;
  return { path: checked.path, text: fs.readFileSync(checked.path, "utf8") };
}

/** Delete a scratch file after a successful apply. Never throws. */
export function cleanupScratch(file) {
  try {
    if (file && fs.existsSync(file)) fs.unlinkSync(file);
    return true;
  } catch {
    return false;
  }
}
