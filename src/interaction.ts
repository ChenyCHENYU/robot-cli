import {
  getColumns, getRows, isCancel, MultiSelectPrompt, SelectPrompt,
  TextPrompt, wrapTextWithPrefix, type State,
} from "@clack/core";
import chalk from "chalk";
import type { ProjectGuide } from "./project-guide";

export { isCancel };
export class CreationCancelled extends Error {}

if (process.env.NO_COLOR || process.env.TERM === "dumb" || !process.stdout.isTTY) chalk.level = 0;

interface Question { message: string; summary?: string }
interface Choice<T extends string> { value: T; label: string; hint?: string }
interface Choices<T extends string> extends Question {
  options: Choice<T>[];
  initialValue?: T;
}

function line(value: string, leading = "  ", indent = leading): string {
  return process.stdout.isTTY
    ? wrapTextWithPrefix(process.stdout, value, indent, leading)
    : leading + value;
}

export function intro(title: string, version?: string): void {
  const brand = chalk.bgBlueBright.black.bold(" ROBOT ") + chalk.blueBright.bold(" CLI");
  console.log(`\n  ${brand}    ${chalk.bold(title)}${version ? chalk.dim("  v" + version) : ""}`);
}

export const log = {
  step: (s: string) => console.log("\n" + line(chalk.bold(s), "  " + chalk.magentaBright("▸ "), "    ")),
  info: (s: string) => console.log(line(s, chalk.cyan("  i  "), "     ")),
  warn: (s: string) => console.log(line(chalk.yellow(s), chalk.yellow.bold("  !  "), "     ")),
};
export function outro(s: string): void { console.log("\n" + line(s) + "\n"); }

export function note(body: string, title: string): void {
  console.log("\n" + line(chalk.bold(title)));
  for (const row of body.split("\n")) {
    const field = row.match(/^(.{1,7}?) {2,}(.+)$/u);
    if (field) {
      const width = [...field[1]].reduce((n, c) => n + (c.charCodeAt(0) > 127 ? 2 : 1), 0);
      const padding = Math.max(2, 12 - width);
      console.log(line(field[2], "    " + chalk.dim(field[1]) + " ".repeat(padding), " ".repeat(16)));
    } else {
      console.log(line(row, "    "));
    }
  }
}

export function startup(guide: ProjectGuide, directory?: string, installed = false): void {
  const commands = [
    ...(directory ? [`cd ${directory}`] : []),
    ...(installed ? [] : [guide.install]),
    ...(guide.start ? [guide.start] : []),
  ];
  console.log("\n" + line(chalk.bold.green("→ 启动项目")));
  for (const command of commands) console.log("    " + chalk.cyan.bold(command));
  note([...guide.before.map(item => item.label + "  " + item.value), (guide.start ? "启动验证  " : "运行方式  ") + guide.verify].join("\n"), "首次运行");
}

function heading(q: Question, state: State, value = ""): string {
  if (state === "cancel") return line(chalk.yellow("× " + q.message));
  if (state === "submit") return line(chalk.dim(q.summary ?? q.message) + "  " + chalk.bold(value || "已跳过"), "  " + chalk.greenBright("✓ "), "    ");
  return line((state === "error" ? chalk.yellow : chalk.cyanBright).bold("◆ " + q.message));
}

function keys(kind: "choice" | "multi" | "input"): string {
  const compact = getColumns(process.stdout) < 56;
  const pairs = [
    kind === "input" ? ["←/→", "编辑"] : ["↑/↓", "移动"],
    ...(kind === "multi" ? [["空格", "切换"]] : []),
    ["回车", "确认"], ["Ctrl+C", "取消"],
  ];
  return line(pairs.map(([key, use]) => chalk.bold(key) + (compact ? "" : " ") + chalk.dim(use)).join(compact ? "  " : "    "), "    ");
}

function choices<T extends string>(q: Choices<T>, cursor: number, state: State, selected?: T[]): string {
  const current = q.options[cursor];
  if (state === "submit" || state === "cancel") {
    const answer = selected
      ? q.options.filter(o => selected.includes(o.value)).map(o => o.label).join("、") || "不保留可选内容"
      : current.label;
    return heading(q, state, answer);
  }
  const limit = Math.max(1, Math.min(7, getRows(process.stdout) - 10));
  const start = Math.max(0, Math.min(cursor - Math.floor(limit / 2), q.options.length - limit));
  const rows = q.options.slice(start, start + limit).map((option, index) => {
    const focused = start + index === cursor;
    const checked = selected?.includes(option.value);
    const box = !selected ? "" : checked ? chalk.greenBright("[x] ") : chalk.dim("[ ] ");
    const label = focused ? chalk.bgYellow.black.bold(" " + option.label + " ") : " " + option.label;
    return line((focused ? chalk.yellow.bold("› ") : "  ") + box + label, "    ", "       ");
  });
  if (q.options.length > limit) rows.push(line(chalk.dim(`  ${cursor + 1} / ${q.options.length}`)));
  return [
    "", heading(q, state), "", ...rows,
    ...(current.hint ? ["", line(current.hint, "      ")] : []),
    "", keys(selected ? "multi" : "choice"), "",
  ].join("\n");
}

async function answer<T>(pending: Promise<T | symbol | undefined>): Promise<T | symbol> {
  const value = await pending;
  if (value === undefined) throw new Error("终端未返回有效输入。");
  return value;
}

export function select<T extends string>(q: Choices<T>): Promise<T | symbol> {
  if (!q.options.length) throw new Error("当前没有可用选项。");
  return answer(new SelectPrompt({
    ...q, render() { return choices(q, this.cursor, this.state); },
  }).prompt());
}

export function multiselect<T extends string>(q: Choices<T> & { initialValues: T[] }): Promise<T[] | symbol> {
  return answer(new MultiSelectPrompt({
    options: q.options, initialValues: q.initialValues,
    render() { return choices(q, this.cursor, this.state, this.value ?? []); },
  }).prompt());
}

export async function confirm(q: Question & { initialValue: boolean }): Promise<boolean | symbol> {
  const value = await select({
    ...q, initialValue: q.initialValue ? "yes" : "no",
    options: [{ value: "yes", label: "是" }, { value: "no", label: "否" }],
  });
  return isCancel(value) ? value : value === "yes";
}

export function text(q: Question & {
  placeholder?: string; defaultValue?: string; validate?: (value?: string) => string | undefined;
}): Promise<string | symbol> {
  return answer(new TextPrompt({
    defaultValue: q.defaultValue,
    validate: v => q.validate?.(v?.trim() || q.defaultValue),
    render() {
      if (this.state === "cancel" || this.state === "submit")
        return heading(q, this.state, (this.value ?? this.userInput).trim() || q.defaultValue);
      const hint = q.defaultValue ? "回车使用  " + chalk.bold(q.defaultValue) : q.placeholder;
      return [
        "", heading(q, this.state), "", line(chalk.yellow("› ") + this.userInputWithCursor, "    "),
        ...(!this.userInput && hint ? [line(hint, "      ")] : []),
        ...(this.state === "error" ? [line(chalk.yellow("! " + this.error), "    ")] : []),
        "", keys("input"), "",
      ].join("\n");
    },
  }).prompt());
}
