import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveCommand } from '../src/command';

describe('resolveCommand', () => {
  it('node is this Node', () => {
    expect(resolveCommand(['node', 'src/index.js', '--port', '3000'])).toEqual([process.execPath, 'src/index.js', '--port', '3000']);
  });

  it.each([
    ['npm', 'npm-cli.js'],
    ['npx', 'npx-cli.js'],
  ])('%s is this Node running its own %s', (command, script) => {
    const [node, file, ...rest] = resolveCommand([command, 'run', 'dev', '--', '--port={serverPort}']);
    expect(node).toBe(process.execPath);
    expect(path.basename(file)).toBe(script);
    expect(path.isAbsolute(file) && existsSync(file)).toBe(true);
    expect(rest).toEqual(['run', 'dev', '--', '--port={serverPort}']);
  });

  it.each([[['python', 'app.py']], [['./node', 'x.js']], [['npm.cmd', 'install']], [['NPM', 'install']], [['yarn', 'node']], [['npm install']], [[]]])('leaves %j as written', (argv) => {
    expect(resolveCommand(argv)).toEqual(argv);
  });

  it('does not change the list it was given', () => {
    const argv = ['npm', 'install'];
    resolveCommand(argv);
    expect(argv).toEqual(['npm', 'install']);
  });

  // On Windows npm is a .cmd file, which can't be started without a shell. What this gives can be.
  it('what it gives for npm and node starts with no shell', () => {
    const run = (argv: string[]) => {
      const [command, ...args] = resolveCommand(argv);
      return spawnSync(command, args, { shell: false, encoding: 'utf8' });
    };
    const npm = run(['npm', '--version']);
    expect(npm.error).toBeUndefined();
    expect(npm.status).toBe(0);
    expect(npm.stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);
    expect(run(['node', '-p', '6 * 7']).stdout.trim()).toBe('42');
  }, 30_000);
});
