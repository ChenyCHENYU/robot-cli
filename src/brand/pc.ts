import { babelParse, parse, walk, type SFCTemplateBlock } from "@vue/compiler-sfc";

export const pcFiles = [
  "src/views/login/index.vue",
  "src/router/permission.ts",
  "src/components/global/C_MenuTop/index.vue",
  "src/composables/useLayoutBridge.ts",
  "src/components/global/C_Footer/index.vue",
  "tests/components/menu-brand.component.ts",
  "e2e/page-loading.pw.ts",
] as const;

type Element = Extract<NonNullable<SFCTemplateBlock["ast"]>["children"][number], { type: 1 }>;
type Loc = Element["loc"];
type Edit = { start: number; end: number; text: string };
type Statements = ReturnType<typeof babelParse>["program"]["body"];
type ScriptNode = { start?: number | null; end?: number | null };
const brandImport = "import { robotBrand } from '@/robot-brand'";

function check(valid: unknown): asserts valid {
  if (!valid) throw new Error("未识别的品牌展示结构");
}

function one<T>(nodes: readonly T[]): T {
  check(nodes.length === 1);
  return nodes[0]!;
}

function replace(loc: Loc, text: string): Edit {
  return { start: loc.start.offset, end: loc.end.offset, text };
}

function scriptEdit(node: ScriptNode, text: string): Edit {
  check(node.start != null && node.end != null);
  return { start: node.start, end: node.end, text };
}

function insert(content: string, start: number, lines: string[]): Edit {
  const indent = content.slice(content.lastIndexOf("\n", start - 1) + 1, start).match(/^[ \t]*/)![0];
  const separator = (content.includes("\r\n") ? "\r\n" : "\n") + indent;
  return { start, end: start, text: [...lines, ""].join(separator) };
}

function script(content: string): Statements {
  return babelParse(content, { sourceType: "module", plugins: ["typescript"] }).program.body;
}

function hasClass(node: Element, name: string): boolean {
  return node.props.some((p) => p.type === 6 && p.name === "class" && p.value?.content === name);
}

function displayText(node: Element, expected: string, expression: string): Edit {
  const text = one(node.children.filter((child) => child.type !== 3));
  check(text.type === 2 && text.loc.source.trim() === expected);
  return replace(text.loc, text.loc.source.replace(expected, "{{ " + expression + " }}"));
}

function login(elements: Element[], content: string): Edit[] {
  const panel = one(elements.filter((node) => node.tag === "C_Login"));
  const attribute = (name: string, expected: string, expression: string) => {
    const prop = one(
      panel.props.filter((p) =>
        p.type === 6
          ? p.name === name
          : p.name === "bind" && (!p.arg || p.arg.type !== 4 || !p.arg.isStatic || p.arg.content === name),
      ),
    );
    check(prop.type === 6 && prop.value?.content === expected);
    return replace(prop.loc, `:${name}="${expression}"`);
  };
  const slots = panel.children.filter(
    (child): child is Element => child.type === 1 && child.tag === "template",
  );
  const password = one(
    slots.filter((child) =>
      child.props.some(
        (p) => p.type === 7 && p.name === "slot" && p.arg?.type === 4 && p.arg.content === "password-fields",
      ),
    ),
  );
  check(
    !slots.some((child) =>
      child.props.some(
        (p) =>
          p.type === 7 &&
          p.name === "slot" &&
          (!p.arg || p.arg.type !== 4 || !p.arg.isStatic || p.arg.content === "logo"),
      ),
    ),
  );
  return [
    attribute("title", "Robot Admin", "robotBrand.title"),
    attribute(
      "subtitle",
      "欢迎回来，登录后开启从容的一天",
      "robotBrand.subtitle || '欢迎回来，登录后开启从容的一天'",
    ),
    insert(content, password.loc.start.offset, [
      '<template v-if="robotBrand.logo" #logo>',
      '  <img :src="robotBrand.logo" class="mx-auto mb-2 block object-contain" width="44" height="44" alt="" />',
      "</template>",
    ]),
  ];
}

/** 仅接受已验收的两代静态图表达式。原有条件表达式必须整体作为自定义图片的回退。 */
function logoFallback(source: string, supported: readonly string[]): string {
  check(supported.includes(source));
  return "robotBrand.logo || " + (source.includes("?") ? "(" + source + ")" : source);
}

function menu(elements: Element[]): Edit[] {
  const item = (tag: string, name: string) =>
    one(elements.filter((node) => node.tag === tag && hasClass(node, name)));
  const image = item("img", "menu-top__logo");
  const video = item("video", "menu-top__logo");
  check(video.props.some((p) => p.type === 7 && p.name === "else"));
  const prop = (name: string, ...supported: string[]) => {
    const binding = one(
      image.props.filter(
        (p) =>
          p.type === 7 &&
          p.name === name &&
          (name !== "bind" || (p.arg?.type === 4 && p.arg.content === "src")),
      ),
    );
    check(binding.type === 7 && binding.exp);
    return replace(binding.exp.loc, logoFallback(binding.exp.loc.source, supported));
  };
  return [
    prop("if", "reduceMotion || videoFailed"),
    prop("bind", "logoPoster", "reduceMotion ? '/robot-admin.svg' : logoPoster"),
    displayText(item("span", "menu-top__title"), "Robot Admin", "robotBrand.title"),
    displayText(item("span", "sr-only"), "Robot Admin", "robotBrand.title"),
    displayText(
      item("span", "menu-top__subtitle"),
      "机器人管理系统",
      "robotBrand.subtitle || '机器人管理系统'",
    ),
  ];
}

function variable(body: Statements, name: string) {
  return one(
    body.flatMap((node) =>
      node.type === "VariableDeclaration" && node.kind === "const"
        ? node.declarations.filter((decl) => decl.id.type === "Identifier" && decl.id.name === name)
        : [],
    ),
  ).init;
}

function route(body: Statements): Edit[] {
  const title = variable(body, "DEFAULT_TITLE");
  check(title?.type === "StringLiteral" && title.value === "Robot Admin");
  const setter = variable(body, "setPageTitle");
  check(setter?.type === "ArrowFunctionExpression" && setter.body.type === "BlockStatement");
  const statement = one(setter.body.body);
  check(statement.type === "ExpressionStatement" && statement.expression.type === "AssignmentExpression");
  const { left, right, operator } = statement.expression;
  check(
    operator === "=" &&
      left.type === "MemberExpression" &&
      !left.computed &&
      left.object.type === "Identifier" &&
      left.object.name === "document" &&
      left.property.type === "Identifier" &&
      left.property.name === "title" &&
      right.type === "ConditionalExpression" &&
      right.alternate.type === "Identifier" &&
      right.alternate.name === "DEFAULT_TITLE" &&
      right.consequent.type === "TemplateLiteral" &&
      right.consequent.expressions.some(
        (expr) => expr.type === "Identifier" && expr.name === "DEFAULT_TITLE",
      ),
  );
  return [scriptEdit(title, "robotBrand.title")];
}

/** 其他布局由 @robot-admin/layout 消费，视频及静态图的回退逻辑保持一致。 */
function layout(body: Statements, content: string): Edit[] {
  const bridge = one(
    body.flatMap((node) =>
      node.type === "ExportNamedDeclaration" &&
      node.declaration?.type === "FunctionDeclaration" &&
      node.declaration.id?.name === "useLayoutBridge"
        ? [node.declaration]
        : [],
    ),
  );
  const context = variable(bridge.body.body, "context");
  check(
    context?.type === "CallExpression" &&
      context.callee.type === "Identifier" &&
      context.callee.name === "createLayoutContext",
  );
  const options = one(context.arguments);
  check(options.type === "ObjectExpression");
  const brand = one(
    options.properties.filter(
      (p) =>
        p.type === "ObjectProperty" && !p.computed && p.key.type === "Identifier" && p.key.name === "brand",
    ),
  );
  check(brand.type === "ObjectProperty" && brand.value.type === "ObjectExpression");
  const fields = brand.value.properties;
  const field = (name: string) =>
    one(
      fields.filter(
        (p) =>
          p.type !== "SpreadElement" && !p.computed && p.key.type === "Identifier" && p.key.name === name,
      ),
    );
  const copy = (name: string, expected: string, expression: string) => {
    const p = field(name);
    check(p.type === "ObjectProperty" && p.value.type === "StringLiteral" && p.value.value === expected);
    return scriptEdit(p.value, expression);
  };
  const logo = (name: "logoSrc" | "logoType") => {
    const p = field(name);
    check(p.type === "ObjectMethod" && p.kind === "get");
    const statement = one(p.body.body);
    check(statement.type === "ReturnStatement" && statement.argument?.type === "ConditionalExpression");
    const source = content.slice(statement.argument.start!, statement.argument.end!);
    if (name === "logoType") {
      check(source === "staticLogo.value ? 'image' : 'video'");
      return scriptEdit(statement.argument, "robotBrand.logo || " + source);
    }
    return scriptEdit(statement.argument, logoFallback(source, [
      "staticLogo.value ? '/menu-logo-poster.png' : '/menu-logo.webm'",
      "staticLogo.value ? '/robot-admin.svg' : '/menu-logo.webm'",
    ]));
  };
  return [
    copy("name", "Robot Admin", "robotBrand.title"),
    copy("subtitle", "机器人管理系统", "robotBrand.subtitle || '机器人管理系统'"),
    logo("logoSrc"),
    logo("logoType"),
  ];
}

/** 固定原视频场景的输入，另用真实挂载验证自定义品牌。 */
function menuSpec(content: string): string {
  const body = script(content);
  check(
    body.some(
      (node) =>
        node.type === "ImportDeclaration" &&
        node.source.value === "@/components/global/C_MenuTop/index.vue" &&
        node.specifiers.some((p) => p.type === "ImportDefaultSpecifier" && p.local.name === "MenuBrand"),
    ),
  );
  const theme = one(
    body.filter(
      (node) =>
        node.type === "VariableDeclaration" &&
        node.declarations.some((d) => d.id.type === "Identifier" && d.id.name === "theme"),
    ),
  );
  check(theme.start != null && !content.includes("brandFixture") && !content.includes("@/robot-brand"));
  const tests = body.filter(
    (node) =>
      node.type === "ExpressionStatement" &&
      node.expression.type === "CallExpression" &&
      node.expression.callee.type === "Identifier" &&
      node.expression.callee.name === "test",
  );
  check(
    tests.length === 3 &&
      content.includes("wrapper.get('video')") &&
      content.includes("await video.trigger('error')") &&
      content.includes(".toBe('Robot Admin')"),
  );
  const fixture = insert(content, theme.start, [
    "const brandFixture = vi.hoisted(() => ({",
    "  title: 'Robot Admin', subtitle: '', logo: '', copyright: '',",
    "}))",
    "vi.mock('@/robot-brand', () => ({ robotBrand: brandFixture }))",
    "const defaultBrand = { ...brandFixture }",
    "afterEach(() => {",
    "  Object.assign(brandFixture, defaultBrand)",
    "})",
    "",
  ]);
  const custom = `
test('自定义品牌以图片代替动画，折叠后仍保留可访问名称', async () => {
  Object.assign(brandFixture, {
    title: '协作平台',
    subtitle: '团队工作台',
    logo: '/portal/brand/team.svg',
  })
  const wrapper = mount(MenuBrand)
  expect(wrapper.get('.menu-top__title').text()).toBe('协作平台')
  expect(wrapper.get('.menu-top__subtitle').text()).toBe('团队工作台')
  expect(wrapper.find('video').exists()).toBe(false)
  expect(wrapper.get('img.menu-top__logo').attributes('src')).toBe(brandFixture.logo)
  await wrapper.setProps({ collapsed: true })
  expect(wrapper.get('.sr-only').text()).toBe('协作平台')
  expect(wrapper.get('img.menu-top__logo').attributes('src')).toBe(brandFixture.logo)
  wrapper.unmount()
})
`;
  return (
    content.slice(0, fixture.start) +
    fixture.text +
    content.slice(fixture.start) +
    custom.replaceAll("\n", content.includes("\r\n") ? "\r\n" : "\n")
  );
}

/** Playwright 运行在 Node 中，直接读取配置，避免引入依赖 Vite 环境的应用模块。 */
function loadingSpec(content: string): string {
  const body = script(content);
  check(body[0]?.start != null && !content.includes("brandConfig"));
  const edits = [
    insert(content, body[0].start, [
      "import brandConfig from '../src/brand.config.json' with { type: 'json' }",
    ]),
  ];
  const statements: ScriptNode[] = [];
  walk(
    { type: "Program", body },
    {
      enter(node: ScriptNode & { type: string }) {
        if (node.type === "ExpressionStatement") statements.push(node);
      },
    },
  );
  const assertion = (before: string, after: string) => {
    const node = one(statements.filter((s) => content.slice(s.start!, s.end!) === before));
    const replacement = insert(content, node.start!, after.split("\n"));
    edits.push(scriptEdit(node, replacement.text.trimEnd()));
  };
  assertion(
    "await expect(brand).toHaveText('Robot Admin')",
    "await expect(brand).toHaveText(brandConfig.title)",
  );
  assertion(
    "expect(requests.some(path => path.includes('login-logo'))).toBe(false)",
    `expect(requests.some(path => path.includes('login-logo') &&
  !(brandConfig.logo && path.endsWith('/' + brandConfig.logo))
)).toBe(false)`,
  );
  assertion(
    "await expect(splash.locator('img, image')).toHaveCount(0)",
    `await expect(splash.locator('img, image')).toHaveCount(brandConfig.logo ? 1 : 0)
if (brandConfig.logo) {
  const href = await mark.locator('image').getAttribute('href')
  expect(href?.endsWith('/' + brandConfig.logo)).toBe(true)
}`,
  );
  for (const { start, end, text } of edits.sort((a, b) => b.start - a.start))
    content = content.slice(0, start) + text + content.slice(end);
  return content;
}

function transform(file: string, content: string): string {
  if (file === pcFiles[5] || file === pcFiles[6]) {
    const result = file === pcFiles[5] ? menuSpec(content) : loadingSpec(content);
    script(result);
    return result;
  }
  const edits: Edit[] = [];
  let offset = 0;
  let body: Statements;
  if (file.endsWith(".vue")) {
    const { descriptor, errors } = parse(content, { filename: file });
    const setup = descriptor.scriptSetup;
    const template = descriptor.template?.ast;
    check(!errors.length && setup && !descriptor.script && setup.lang === "ts" && template);
    offset = setup.loc.start.offset;
    body = script(setup.content);
    const elements: Element[] = [];
    const collect = (children: typeof template.children) => {
      for (const node of children) {
        if (node.type !== 1) continue;
        elements.push(node);
        collect(node.children);
      }
    };
    collect(template.children);
    if (file === pcFiles[0]) edits.push(...login(elements, content));
    else if (file === pcFiles[2]) edits.push(...menu(elements));
    else
      edits.push(
        displayText(
          one(elements.filter((node) => node.tag === "NLayoutFooter")),
          "Copyright MIT © 2025 by CHENY",
          "robotBrand.copyright || 'Copyright MIT © 2025 by CHENY'",
        ),
      );
  } else {
    body = script(content);
    edits.push(...(file === pcFiles[1] ? route(body) : layout(body, content)));
  }
  check(body[0]?.start != null);
  walk(
    { type: "Program", body },
    {
      enter(node: { type: string; name?: string }) {
        check(node.type !== "Identifier" || node.name !== "robotBrand");
      },
    },
  );
  edits.push(insert(content, body[0].start + offset, [brandImport]));
  for (const { start, end, text } of edits.sort((a, b) => b.start - a.start))
    content = content.slice(0, start) + text + content.slice(end);
  // 先在内存拒绝重名声明或意外语法变化，避免写出半套品牌。
  if (file.endsWith(".vue")) {
    const result = parse(content, { filename: file });
    check(!result.errors.length && result.descriptor.scriptSetup);
    script(result.descriptor.scriptSetup.content);
  } else script(content);
  return content;
}

export function pcBrand(files: ReadonlyMap<string, string>): Map<string, string> {
  const result = new Map<string, string>();
  for (const file of pcFiles) {
    const source = files.get(file);
    if (source === undefined && file !== pcFiles[0] && file !== pcFiles[1]) continue;
    try {
      check(source);
      result.set(file, transform(file, source));
    } catch {
      throw new Error(`PC 模板品牌结构已变化，请检查 ${file}。`);
    }
  }
  return result;
}
