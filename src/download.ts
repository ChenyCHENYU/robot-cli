import fs from "fs-extra";
import path from "node:path";
import os from "node:os";
import { createHash, randomUUID } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import extract from "extract-zip";
import type {
  TemplateConfig,
  DownloadOptions,
  DownloadedTemplate,
  CacheIndex,
  CacheEntry,
} from "./types";
import { CACHE_DIR_NAME } from "./config";
import { commitId, parseTemplateRef } from "./template-ref";

// ── Cache constants ──────────────────────────────────────────────
const CACHE_DIR = path.join(os.homedir(), ".robot-cli", CACHE_DIR_NAME);
const CACHE_INDEX_PATH = path.join(CACHE_DIR, "index.json");
const CACHE_INDEX_VERSION = 2;
const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

// ── URL Builders ─────────────────────────────────────────────────

/**
 * Parse GitHub repoUrl → { owner, repo }
 * e.g. "https://github.com/ChenyCHENYU/Robot_Admin" → { owner: "ChenyCHENYU", repo: "Robot_Admin" }
 */
function parseGitHubRepo(repoUrl: string): { owner: string; repo: string } | null {
  try {
    const url = new URL(repoUrl);
    if (url.hostname !== "github.com") return null;
    const parts = url.pathname.replace(/^\/|\/$/g, "").split("/");
    if (parts.length >= 2) {
      return { owner: parts[0], repo: parts[1].replace(/\.git$/, "") };
    }
    return null;
  } catch {
    return null;
  }
}

export function buildDownloadUrl(repoUrl: string, branch = "main"): string {
  try {
    const url = new URL(repoUrl);
    const host = url.hostname;
    const cleanUrl = repoUrl.replace(/\/+$/, "").replace(/\.git$/, "");

    // GitHub: 使用 codeload.github.com 直连 CDN (跳过 github.com 的 302 重定向)
    if (host === "github.com") {
      const gh = parseGitHubRepo(cleanUrl);
      if (gh) return `https://codeload.github.com/${gh.owner}/${gh.repo}/zip/refs/heads/${branch}`;
      return `${cleanUrl}/archive/refs/heads/${branch}.zip`;
    }
    if (host === "codeload.github.com") return `${cleanUrl}/zip/refs/heads/${branch}`;
    if (host === "api.github.com") return cleanUrl; // already a full API URL
    if (host === "gitee.com")
      return `${cleanUrl}/repository/archive/${branch}.zip`;
    if (host === "gitlab.com") {
      const name = cleanUrl.split("/").pop();
      return `${cleanUrl}/-/archive/${branch}/${name}-${branch}.zip`;
    }
    return `${cleanUrl}/archive/refs/heads/${branch}.zip`;
  } catch {
    return `${repoUrl}/archive/refs/heads/${branch}.zip`;
  }
}

// ── Cache helpers ────────────────────────────────────────────────

export function getCacheKey(repoUrl: string, branch = "main"): string {
  const identity = `${repoUrl.replace(/\/+$/, "")}#${branch}`;
  return createHash("sha256").update(identity).digest("hex").slice(0, 16);
}

async function loadCacheIndex(): Promise<CacheIndex> {
  try {
    if (await fs.pathExists(CACHE_INDEX_PATH)) {
      const index = (await fs.readJson(CACHE_INDEX_PATH)) as CacheIndex;
      if (index.version === CACHE_INDEX_VERSION && index.entries && typeof index.entries === "object" && !Array.isArray(index.entries)) return index;
    }
  } catch {
    // corrupted index, reset
  }
  return { version: CACHE_INDEX_VERSION, entries: {} };
}

async function saveCacheIndex(index: CacheIndex): Promise<void> {
  await fs.ensureDir(CACHE_DIR);
  const stagingPath = `${CACHE_INDEX_PATH}.tmp-${process.pid}-${randomUUID()}`;
  await fs.writeJson(stagingPath, index, { spaces: 2 });
  await fs.move(stagingPath, CACHE_INDEX_PATH, { overwrite: true });
}

async function getCachedTemplate(
  repoUrl: string,
  branch: string,
): Promise<{ path: string; entry: CacheEntry; fresh: boolean } | null> {
  const key = getCacheKey(repoUrl, branch);
  const cachePath = path.join(CACHE_DIR, key);
  const entry = (await loadCacheIndex()).entries[key];
  if (!entry || typeof entry.repoUrl !== "string" || typeof entry.downloadedAt !== "string" || entry.repoUrl.replace(/\/+$/, "") !== repoUrl.replace(/\/+$/, "") || entry.branch !== branch) return null;
  const timestamp = Date.parse(entry.downloadedAt);
  if (!Number.isFinite(timestamp)) return null;
  try {
    const pkg = await fs.readJson(path.join(cachePath, "package.json"));
    if (!pkg || typeof pkg !== "object" || Array.isArray(pkg)) return null;
    const age = Date.now() - timestamp;
    return { path: cachePath, entry, fresh: age >= 0 && age < CACHE_MAX_AGE_MS };
  } catch { /* incomplete caches must never be returned */ }
  return null;
}

async function getDirectorySize(dirPath: string): Promise<number> {
  let size = 0;
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) size += await getDirectorySize(fullPath);
    else if (entry.isFile()) size += (await fs.stat(fullPath)).size;
  }
  return size;
}

async function saveToCache(
  repoUrl: string,
  sourcePath: string,
  branch = "main",
  source?: string,
  revision?: string,
): Promise<void> {
  let stagingPath: string | undefined;
  try {
    const key = getCacheKey(repoUrl, branch);
    const cachePath = path.join(CACHE_DIR, key);
    const index = await loadCacheIndex();
    await fs.ensureDir(CACHE_DIR);
    stagingPath = path.join(
      CACHE_DIR,
      `${key}.tmp-${process.pid}-${randomUUID()}`,
    );
    await fs.copy(sourcePath, stagingPath);
    const size = await getDirectorySize(stagingPath);
    await fs.move(stagingPath, cachePath, { overwrite: true });
    stagingPath = undefined;

    index.entries[key] = {
      repoUrl,
      downloadedAt: new Date().toISOString(),
      branch,
      size,
      source,
      revision,
    };
    await saveCacheIndex(index);
  } catch {
    // Cache write failure is non-critical
  } finally {
    if (stagingPath) await fs.remove(stagingPath).catch(() => {});
  }
}

export async function getCacheStats(): Promise<{
  count: number;
  totalSize: number;
}> {
  const index = await loadCacheIndex();
  const entries = Object.values(index.entries).filter((entry) => entry && typeof entry.size === "number" && Number.isFinite(entry.size) && entry.size >= 0);
  return {
    count: entries.length,
    totalSize: entries.reduce((sum, e) => sum + (e.size || 0), 0),
  };
}

export async function clearCache(): Promise<void> {
  await fs.remove(CACHE_DIR);
}

// ── Download logic ───────────────────────────────────────────────

const TIMEOUT_FAST = 30_000;
const TIMEOUT_SLOW = 60_000;
const DOWNLOAD_TOTAL_TIMEOUT_MS = 5 * 60_000;
const GIT_TIMEOUT_MS = 120_000;
const MAX_RETRIES = 2;

interface DownloadSource {
  url: string;
  name: string;
  timeout: number;
  headers?: Record<string, string>;
}

function abortError(): Error {
  const error = new Error("已取消模板下载");
  error.name = "AbortError";
  return error;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

function errorDetail(error: unknown): string {
  const detail = error instanceof Error ? error.message : String(error);
  return detail.replace(/(https?:\/\/)[^\s/@]+@/g, "$1<credentials>@");
}

function report(message: string, spinner?: import("ora").Ora): void {
  if (spinner) spinner.text = message;
  else console.log(message);
}

function buildDownloadSources(repoUrl: string, branch: string): DownloadSource[] {
  const sources: DownloadSource[] = [];
  const gh = parseGitHubRepo(repoUrl);
  if (gh) {
    sources.push(
      { url: buildDownloadUrl(repoUrl, branch), name: "codeload.github.com", timeout: TIMEOUT_FAST },
      {
        url: `https://api.github.com/repos/${gh.owner}/${gh.repo}/zipball/${encodeURIComponent(branch)}`,
        name: "api.github.com",
        timeout: TIMEOUT_SLOW,
        headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      },
      { url: `${repoUrl.replace(/\/+$/, "").replace(/\.git$/, "")}/archive/refs/heads/${encodeURIComponent(branch)}.zip`, name: "github.com", timeout: TIMEOUT_SLOW },
    );
  } else {
    let name = "自定义源";
    try { name = new URL(repoUrl).hostname; } catch { /* local paths are Git-only */ }
    sources.push({ url: buildDownloadUrl(repoUrl, branch), name, timeout: TIMEOUT_SLOW });
  }
  return sources;
}

/** Timeout covers response headers and stalled body reads; all streams are closed on failure. */
async function fetchArchive(source: DownloadSource, spinner?: import("ora").Ora, signal?: AbortSignal): Promise<Buffer> {
  throwIfAborted(signal);
  const controller = new AbortController();
  const cancel = () => controller.abort(abortError());
  signal?.addEventListener("abort", cancel, { once: true });
  const timeout = () => controller.abort(new Error(`${source.name} 下载超时`));
  let idleTimer = setTimeout(timeout, source.timeout);
  const totalTimer = setTimeout(timeout, DOWNLOAD_TOTAL_TIMEOUT_MS);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  // Promise race also bounds a stalled custom fetch/stream implementation.
  function bounded<T>(operation: Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      const onAbort = () => reject(controller.signal.reason);
      if (controller.signal.aborted) { reject(controller.signal.reason); return; }
      controller.signal.addEventListener("abort", onAbort, { once: true });
      operation.then(resolve, reject).finally(() => controller.signal.removeEventListener("abort", onAbort));
    });
  }
  try {
    const response = await bounded(fetch(source.url, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "User-Agent": "Robot-CLI/3", ...source.headers },
    }));
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      throw new Error(response.status === 404 ? "仓库或分支不存在 (404)" : `HTTP ${response.status}`);
    }
    if ((response.headers.get("content-type") || "").includes("text/html")) {
      void response.body?.cancel().catch(() => {});
      throw new Error("收到 HTML 而非 ZIP（可能需要认证）");
    }
    if (!response.body) throw new Error("下载响应没有内容");
    reader = response.body.getReader();
    const totalSize = Number(response.headers.get("content-length")) || 0;
    const chunks: Uint8Array[] = [];
    let received = 0;
    while (true) {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(timeout, source.timeout);
      const { done, value } = await bounded(reader.read());
      if (done) break;
      chunks.push(value);
      received += value.length;
      if (spinner) {
        const pct = totalSize ? Math.min(100, Math.round(received / totalSize * 100)) : undefined;
        spinner.text = `下载中 ${(received / 1024 / 1024).toFixed(1)}MB${pct === undefined ? "" : ` (${pct}%)`} — ${source.name}`;
      }
    }
    const buffer = Buffer.concat(chunks);
    if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
      throw new Error("返回内容不是有效 ZIP 文件");
    }
    return buffer;
  } finally {
    clearTimeout(idleTimer);
    clearTimeout(totalTimer);
    signal?.removeEventListener("abort", cancel);
    controller.abort();
    void reader?.cancel().catch(() => {});
  }
}

async function validateProject(sourcePath: string): Promise<void> {
  try {
    const pkg = await fs.readJson(path.join(sourcePath, "package.json"));
    if (!pkg || typeof pkg !== "object" || Array.isArray(pkg)) throw new Error("invalid package");
  } catch {
    throw new Error("模板缺少有效的 package.json");
  }
}

async function readGitRevision(cwd: string, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile("git", ["rev-parse", "HEAD"], {
      cwd, encoding: "utf8", timeout: 5_000, killSignal: "SIGKILL", signal, windowsHide: true,
    }, (error, stdout) => {
      const revision = stdout?.trim();
      if (error || !/^[a-f0-9]{40,64}$/i.test(revision || "")) {
        reject(new Error(`无法确认下载模板的 Git 提交: ${error?.message || "无有效 HEAD"}`));
      } else resolve(revision);
    });
  });
}

// GitHub's git archive writes the commit id into the ZIP end-of-directory comment.
// Treat it as provenance only, never as proof of a match with a different known head.
function archiveRevision(zip: Buffer): string | undefined {
  const length = 40;
  const offset = zip.length - length - 22;
  if (offset < 0 || zip.readUInt32LE(offset) !== 0x06054b50 || zip.readUInt16LE(offset + 20) !== length) return;
  const comment = zip.toString("latin1", offset + 22);
  return commitId.test(comment) ? comment.toLowerCase() : undefined;
}

async function downloadArchive(
  repoUrl: string,
  branch: string,
  knownHead: string | undefined,
  spinner?: import("ora").Ora,
  signal?: AbortSignal,
): Promise<DownloadedTemplate> {
  const errors: string[] = [];
  for (const source of buildDownloadSources(repoUrl, branch)) {
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      throwIfAborted(signal);
      let tempRoot: string | undefined;
      try {
        report(`下载模板：${source.name}${attempt > 1 ? `（重试 ${attempt - 1}）` : ""}`, spinner);
        const buffer = await fetchArchive(source, spinner, signal);
        const revision = parseGitHubRepo(repoUrl) ? archiveRevision(buffer) : undefined;
        if (knownHead && revision !== knownHead) throw new Error("ZIP 提交与主仓库不一致或无法核对");
        tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "robot-http-"));
        const tempZip = path.join(tempRoot, "template.zip");
        const tempExtract = path.join(tempRoot, "extract");
        await fs.writeFile(tempZip, buffer);
        await extract(tempZip, { dir: tempExtract });
        throwIfAborted(signal);
        const items = await fs.readdir(tempExtract, { withFileTypes: true });
        const directories = items.filter((item) => item.isDirectory());
        // GitHub API ZIPs use commit hashes; never infer their root from a branch name.
        const sourcePath = await fs.pathExists(path.join(tempExtract, "package.json"))
          ? tempExtract
          : directories.length === 1 ? path.join(tempExtract, directories[0].name) : "";
        if (!sourcePath) throw new Error("ZIP 中没有唯一的项目根目录");
        await validateProject(sourcePath);
        await fs.remove(tempZip);
        return { path: sourcePath, cleanupPath: tempRoot, source: `HTTP/${source.name}`, revision, fromCache: false };
      } catch (error) {
        if (tempRoot) await fs.remove(tempRoot).catch(() => {});
        throwIfAborted(signal);
        const detail = errorDetail(error);
        errors.push(`${source.name}（尝试 ${attempt}）: ${detail}`);
        // Invalid archive/auth/404 errors need a different source, not an identical retry.
        if (/404|HTML|ZIP|package\.json|401|403/.test(detail)) break;
      }
    }
  }
  throw new Error(`所有 HTTP 下载源均不可用:\n${errors.map((error) => `  - ${error}`).join("\n")}`);
}

/** Bound both the Git process and any helper still holding a pipe on cancellation. */
async function runGit(args: string[], signal?: AbortSignal, spinner?: import("ora").Ora, timeout = GIT_TIMEOUT_MS): Promise<string> {
  throwIfAborted(signal);
  return new Promise((resolve, reject) => {
    const proc = spawn("git", args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
      detached: process.platform !== "win32",
      windowsHide: true,
    });
    let stderr = "";
    let stdout = "";
    proc.stdout?.on("data", chunk => { stdout = (stdout + chunk.toString()).slice(-8192); });
    const action = args[0] === "-C" ? args[2] : args[0];
    let stopped: Error | undefined;
    let killTimer: ReturnType<typeof setTimeout> | undefined;
    const killTree = (signal: NodeJS.Signals) => {
      if (process.platform === "win32" && proc.pid) {
        const killer = spawn("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
        killer.once("error", () => { proc.kill(signal); });
      } else if (proc.pid) {
        try { process.kill(-proc.pid, signal); } catch { proc.kill(signal); }
      } else proc.kill(signal);
    };
    const stop = (error: Error) => {
      if (stopped) return;
      stopped = error;
      killTree("SIGTERM");
      killTimer = setTimeout(() => killTree("SIGKILL"), 2_000);
      killTimer.unref();
    };
    const cancel = () => stop(abortError());
    // --progress makes Git report activity even when stderr is piped. A stalled
    // GitHub transport can switch to the archive without timing out a live clone.
    const idle = action === "clone" && args.includes("--progress")
      ? setTimeout(() => stop(new Error("GitHub 克隆 15 秒无进度，尝试主仓库压缩包")), 15_000)
      : undefined;
    const timer = setTimeout(() => stop(new Error(`git ${action} 超时（${timeout / 1000} 秒）`)), timeout);
    signal?.addEventListener("abort", cancel, { once: true });
    const cleanup = () => {
      clearTimeout(timer);
      if (idle) clearTimeout(idle);
      if (killTimer) clearTimeout(killTimer);
      signal?.removeEventListener("abort", cancel);
    };
    proc.stderr?.on("data", (chunk: Buffer) => {
      if (!stopped) idle?.refresh();
      const text = chunk.toString();
      stderr = (stderr + text).slice(-8_192);
      if (spinner) {
        const pct = text.match(/(\d+)%\s*\((\d+)\/(\d+)\)/)?.[1];
        if (pct) spinner.text = `Git 下载中 ${pct}%`;
      }
    });
    proc.on("error", (error: NodeJS.ErrnoException) => {
      cleanup();
      reject(stopped || new Error(error.code === "ENOENT" ? "GIT_NOT_FOUND" : `git 启动失败: ${error.message}`));
    });
    proc.on("close", (code) => {
      cleanup();
      if (stopped) reject(stopped);
      else if (code === 0) resolve(stdout);
      else reject(new Error(`git ${action} 失败 (exit ${code}): ${errorDetail(stderr.trim() || "无错误详情")}`));
    });
    // An AbortSignal can change while the child is being created.
    if (signal?.aborted) cancel();
  });
}

/** Only a Git tag or a full commit may be pinned. Never substitute a branch, ZIP or mirror. */
async function pinnedTemplate(repoUrl: string, raw: string, options: DownloadOptions): Promise<DownloadedTemplate> {
  const { signal, spinner, noCache } = options;
  const ref = parseTemplateRef(raw);
  const byId = commitId.test(ref);
  const cacheKey = (id: string) => "commit:" + id;
  const cached = !noCache && byId ? await getCachedTemplate(repoUrl, cacheKey(ref)) : null;
  throwIfAborted(signal);
  if (cached && cached.entry.revision === ref) {
    return {
      path: cached.path, source: cached.entry.source, fromCache: true, cachedAt: cached.entry.downloadedAt,
      ref, revision: ref, freshness: "pinned",
    };
  }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "robot-ref-"));
  const git = (...args: string[]) => runGit(["-C", dir, ...args], signal, spinner);
  try {
    report("核对指定模板版本 · " + ref, spinner);
    await git("init", "--quiet");
    await git("fetch", "--depth=1", "--no-tags", "--", repoUrl, byId ? ref : "refs/tags/" + ref);
    await git("checkout", "--quiet", "--detach", "FETCH_HEAD");
    const revision = await readGitRevision(dir, signal);
    if (byId && revision !== ref) throw new Error("下载结果与指定提交不符");
    await fs.remove(path.join(dir, ".git"));
    await validateProject(dir);
    throwIfAborted(signal);
    const source = errorDetail("Git: " + repoUrl);
    if (!noCache) await saveToCache(repoUrl, dir, cacheKey(revision), source, revision);
    throwIfAborted(signal);
    return { path: dir, cleanupPath: dir, source, ref, revision, fromCache: false, freshness: "pinned" };
  } catch (error) {
    await fs.remove(dir).catch(() => {});
    throwIfAborted(signal);
    throw new Error("无法获取指定模板版本 " + ref + "。请检查 Git、仓库权限和标签或完整提交号。未切换到其他版本。\n" + errorDetail(error));
  }
}

/** Revalidate the exact branch. An empty successful answer means the branch was removed. */
async function remoteRevision(url: string, branch: string, signal?: AbortSignal): Promise<string | undefined> {
  const target = "refs/heads/" + branch;
  let output: string;
  try {
    output = await runGit(["ls-remote", "--refs", "--", url, target], signal, undefined, 5000);
  } catch {
    throwIfAborted(signal);
    return undefined;
  }
  if (!output.trim()) throw new Error("主仓库中已找不到分支 " + branch + "，请检查模板配置。");
  for (const line of output.split(/\r?\n/)) {
    const [hash, name] = line.split("\t");
    if (name === target && commitId.test(hash)) return hash.toLowerCase();
  }
  return undefined;
}

/** A warm cache saves bandwidth, never a known update. */
export async function downloadTemplate(
  template: Pick<TemplateConfig, "repoUrl" | "branch" | "giteeUrl">,
  options: DownloadOptions = {},
): Promise<DownloadedTemplate> {
  const { spinner, noCache, signal } = options;
  throwIfAborted(signal);
  if (!template?.repoUrl) throw new Error("模板缺少仓库地址");
  if (options.ref !== undefined) return pinnedTemplate(template.repoUrl, options.ref, options);
  const branch = template.branch || "main";
  const giteeUrl = options.giteeUrl || template.giteeUrl;
  const cached = noCache ? null : await getCachedTemplate(template.repoUrl, branch);
  const useCache = (offline: boolean): DownloadedTemplate => {
    throwIfAborted(signal);
    if (!cached) throw new Error("缓存不存在");
    const source = cached.entry.source || cached.entry.repoUrl;
    report((offline ? "未确认远端版本，使用本地缓存" : "远端提交未变，复用模板") + " · " + cached.entry.downloadedAt, spinner);
    return {
      path: cached.path, source, fromCache: true, cachedAt: cached.entry.downloadedAt,
      revision: cached.entry.revision, freshness: offline ? "offline" : "verified",
    };
  };
  let knownHead: string | undefined;
  if (cached) {
    report("正在核对主仓库 " + branch + " 的最新提交…", spinner);
    knownHead = await remoteRevision(template.repoUrl, branch, signal);
    const mirror = giteeUrl && /gitee/i.test(cached.entry.source || "");
    if (!mirror && knownHead && knownHead === cached.entry.revision) return useCache(false);
    if (!mirror && !knownHead && cached.fresh && cached.entry.revision && !parseGitHubRepo(template.repoUrl)) return useCache(true);
  }
  const cloneSources = [
    { url: template.repoUrl, name: "Git" },
    ...(giteeUrl ? [{ url: giteeUrl, name: "Gitee" }] : []),
  ];
  const errors: string[] = [];
  let gitAvailable = true;
  // Exhaust the canonical repository before contacting a potentially older mirror.
  for (const source of cloneSources) {
    throwIfAborted(signal);
    if (gitAvailable) {
      const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "robot-git-"));
      try {
        report("下载模板：" + source.name + " · " + branch, spinner);
        const progress = parseGitHubRepo(source.url) ? ["--progress"] : [];
        await runGit(["clone", ...progress, "--depth=1", "--single-branch", "--branch", branch, "--", source.url, tempDir], signal, spinner);
        const revision = await readGitRevision(tempDir, signal);
        if (knownHead && revision !== knownHead) throw new Error("下载的提交与刚核对的主仓库不同");
        await fs.remove(path.join(tempDir, ".git"));
        await validateProject(tempDir);
        throwIfAborted(signal);
        const sourceName = errorDetail(source.name + ": " + source.url);
        if (!noCache) await saveToCache(template.repoUrl, tempDir, branch, sourceName, revision);
        throwIfAborted(signal);
        const freshness = source.name === "Git" || knownHead ? "verified" : "unverified";
        return { path: tempDir, cleanupPath: tempDir, source: sourceName, fromCache: false, revision, freshness };
      } catch (error) {
        await fs.remove(tempDir).catch(() => {});
        throwIfAborted(signal);
        const detail = errorDetail(error);
        errors.push(source.name + ": " + detail);
        if (detail === "GIT_NOT_FOUND") gitAvailable = false;
      }
    }
    if (knownHead && !parseGitHubRepo(source.url)) continue;
    let result: DownloadedTemplate | undefined;
    try {
      result = await downloadArchive(source.url, branch, knownHead, spinner, signal);
      if (!noCache) await saveToCache(template.repoUrl, result.path, branch, result.source, result.revision);
      throwIfAborted(signal);
      return { ...result, freshness: knownHead ? "verified" : "unverified" };
    } catch (error) {
      if (result?.cleanupPath) await fs.remove(result.cleanupPath).catch(() => {});
      throwIfAborted(signal);
      errors.push(errorDetail(error));
    }
  }
  if (knownHead) {
    throw new Error("模板下载失败。主仓库当前提交为 " + knownHead.slice(0, 12) +
      "，已停止使用未核实的模板。请检查 Git 网络后重试。\n" + errors.join("\n"));
  }
  if (cached) return useCache(true);
  throw new Error("模板下载失败，所有方式均不可用:\n" + errors.map(detail => "  - " + detail).join("\n"));
}
