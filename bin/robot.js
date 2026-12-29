#!/usr/bin/env node
const [major, minor] = process.versions.node.split(".").map(Number);
if (!(major >= 22 || (major === 20 && minor >= 12))) {
  console.error(`Robot CLI 需要 Node.js 20.12+（20.x）或 22+，当前为 ${process.versions.node}。建议切换到 Node.js 24。`);
  process.exitCode = 1;
} else {
  try {
    const { main } = await import("../dist/index.js");
    await main();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const color = process.stderr.isTTY && !process.env.NO_COLOR && process.env.TERM !== "dumb" && !process.argv.includes("--no-color");
    const heading = "× Robot CLI  操作未完成";
    console.error("\n  " + (color ? `\x1b[1;31m${heading}\x1b[0m` : heading));
    console.error("  " + message.replaceAll("\n", "\n  "));
    if (message.includes("模板下载失败")) console.error("  运行 robot doctor 检查网络。模板下载和项目依赖安装使用不同来源。");
    console.error();
    process.exitCode = 1;
  }
}
