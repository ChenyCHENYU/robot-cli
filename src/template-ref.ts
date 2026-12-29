// User input never selects a branch or reaches Git's revision expression parser.
export const commitId = /^[a-f0-9]{40}$/i;

export function parseTemplateRef(ref: string): string {
  if (commitId.test(ref)) return ref.toLowerCase();
  if (/^[a-f0-9]{7,}$/i.test(ref) || /\s/.test(ref) || ref.length > 160 || ref.startsWith("refs/") ||
      ref.includes("..") || !ref.split("/").every(part =>
        /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(part) && !part.endsWith(".") && !part.endsWith(".lock"))) {
    throw new Error("--ref 需要 Git 标签名（如 v1.2.0）或完整 40 位提交号。");
  }
  return ref;
}

export const freshnessLabel = {
  verified: "已核对主仓库分支",
  offline: "离线复用，未确认最新",
  unverified: "备用来源，未核实主仓库提交",
  pinned: "已锁定版本",
} as const;
