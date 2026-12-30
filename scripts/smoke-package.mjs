import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(await readFile(path.join(projectRoot, 'package.json'), 'utf8'));
const fixture = await mkdtemp(path.join(os.tmpdir(), 'robot-package-smoke-'));
const args = process.argv.slice(2);
if (args.length && (args[0] !== '--tarball' || args.length !== 2)) {
  throw new Error('用法：node scripts/smoke-package.mjs [--tarball /absolute/package.tgz]');
}

function run(command, parameters, cwd, stream = false) {
  return new Promise((resolve, reject) => {
    const child = execFile(command, parameters, {
      cwd, timeout: 5 * 60_000, maxBuffer: 10 * 1024 * 1024,
      env: { ...process.env, NODE_ENV: 'production', COREPACK_ENABLE_NETWORK: '0', COREPACK_ENABLE_DOWNLOAD_PROMPT: '0' },
    }, (error, stdout, stderr) => {
      if (error) reject(new Error(`${command} ${parameters.join(' ')}\n${stderr || stdout || error.message}`));
      else resolve(String(stdout));
    });
    if (stream) {
      child.stdout?.pipe(process.stdout);
      child.stderr?.pipe(process.stderr);
    }
  });
}

try {
  let tarball = args[1] && path.resolve(args[1]);
  if (!tarball) {
    const destination = path.join(fixture, 'package');
    await mkdir(destination);
    await run('bun', ['pm', 'pack', '--destination', destination], projectRoot, true);
    tarball = path.join(destination, `${pkg.name.replace('@', '').replace('/', '-')}-${pkg.version}.tgz`);
  }
  const consumer = path.join(fixture, 'consumer');
  await mkdir(consumer);
  await writeFile(path.join(consumer, 'package.json'), JSON.stringify({
    name: 'robot-package-consumer', private: true,
    dependencies: { [pkg.name]: `file:${tarball}` },
  }, null, 2));
  console.log(`Installing packed ${pkg.name}@${pkg.version} with production dependencies only...`);
  await run('bun', ['install', '--production', '--ignore-scripts', '--cache-dir', path.join(fixture, 'cache'), '--registry', 'https://registry.npmjs.org'], consumer, true);
  const installedRoot = path.join(consumer, 'node_modules', ...pkg.name.split('/'));
  const installed = JSON.parse(await readFile(path.join(installedRoot, 'package.json'), 'utf8'));
  assert.equal(installed.version, pkg.version);
  for (const entry of ['robot-brand.ts', 'vite.config.brand.ts']) {
    assert.ok((await readFile(path.join(installedRoot, 'templates/brand', entry), 'utf8')).length > 0);
  }
  const readme = await readFile(path.join(installedRoot, 'README.md'), 'utf8');
  assert.match(readme, /robot info --start/);
  const assetBase = `https://raw.githubusercontent.com/ChenyCHENYU/robot-cli/v${pkg.version}/`;
  const assets = [...readme.matchAll(/src="([^"]*docs\/assets\/[\w.-]+)"/g)].map(match => {
    assert.ok(match[1].startsWith(assetBase), 'Expected a versioned README image URL for npm');
    return match[1].slice(assetBase.length);
  });
  for (const file of ['robot-admin.svg', 'create.png', 'custom.png', 'finish.png', 'doctor.png']) {
    assert.ok(assets.includes('docs/assets/' + file), 'Missing versioned README image ' + file);
  }
  for (const asset of assets) {
    const content = await readFile(path.join(installedRoot, asset));
    assert.ok(content.length > 0, `Missing README asset ${asset}`);
    assert.deepEqual(content, await readFile(path.join(projectRoot, asset)), `Stale README asset ${asset}`);
  }
  const bin = path.join(installedRoot, 'bin/robot.js');
  assert.equal((await run(process.execPath, [bin, '--version'], consumer)).trim(), pkg.version);
  const list = await run(process.execPath, [bin, 'list'], consumer);
  assert.match(list, /robot-admin/);
  assert.match(list, /robot-h5/);
  assert.doesNotMatch(list, /robot-react/);
  const preview = await run(process.execPath, [bin, 'create', 'package-preview', '--yes', '--dry-run', '--skip-install', '--title', '安装包验收'], consumer);
  assert.match(preview, /安装包验收/);
  assert.match(preview, /预览完成/);
  assert.equal(stripVTControlCharacters(preview), preview);
  const custom = await run(process.execPath, [bin, 'create', 'custom-preview', '--yes', '--keep', 'demo,sys-manage', '--no-brand', '--dry-run'], consumer);
  assert.match(custom, /自定义（保留组件演示与预览、系统管理）/);
  assert.match(custom, /保留模板原样/);
  const mobile = await run(process.execPath, [bin, 'create', 'mobile-preview', '-t', 'robot-h5', '--yes', '--dry-run', '--skip-install', '--h5-deploy', 'standalone', '--no-standards', '--ref', 'v1.2.3'], consumer);
  assert.match(mobile, /独立应用/);
  assert.match(mobile, /v1\.2\.3/);
  assert.match(mobile, /pnpm/);
  assert.doesNotMatch(mobile, /精简示例/);
  const project = path.join(consumer, 'local-app');
  await mkdir(path.join(project, '.robot-cli'), { recursive: true });
  await writeFile(path.join(project, '.robot-cli/project.json'), JSON.stringify({
    schemaVersion: 1, createdBy: 'robot-cli', template: { id: 'custom' }, packageManager: 'npm',
  }));
  await writeFile(path.join(project, 'package.json'), JSON.stringify({
    name: 'local-app', scripts: { start: 'exit 1', test: 'exit 1' },
  }));
  const info = await run(process.execPath, [bin, 'info', project], consumer);
  assert.match(info, /npm run start/);
  assert.match(info, /npm run test/);
  const diagnosis = await run(process.execPath, [bin, 'doctor', '--project', project], consumer);
  assert.match(diagnosis, /npm run start/);
  assert.match(diagnosis, /项目诊断/);
  const start = await run('bun', ['--bun', bin, 'info', '--start'], project);
  assert.match(start, /npm run start/);
  assert.doesNotMatch(start, /npm run (dev|test)/);
  const underBun = await run('bun', ['--bun', bin, 'create', 'bun-preview', '--yes', '--dry-run', '--skip-install'], consumer);
  assert.match(underBun, /预览完成/);
  console.log(`Package smoke passed: ${pkg.name}@${pkg.version} (fresh production install, Node and Bun entry points).`);
  console.log(`Verified tarball: ${tarball}`);
} finally {
  await rm(fixture, { recursive: true, force: true });
}
