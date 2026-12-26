import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const atomsDir = new URL('../../../../app/components/atoms/', import.meta.url);
const testsDir = new URL('./', import.meta.url);

const atoms = readdirSync(atomsDir).filter(name => name.endsWith('.vue'));
const testFiles = new Set(readdirSync(testsDir));

const testFileFor = atom => {
  const name = atom
    .slice(1, -'.vue'.length)
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();
  return `a-${name}.test.js`;
};

describe('атомы: контракт библиотеки', () => {
  it('у каждого атома есть свой тест', () => {
    const missing = atoms.filter(atom => !testFiles.has(testFileFor(atom)));

    expect(missing).toEqual([]);
  });

  it('у каждого атома объявлены preset и ui', () => {
    const missing = atoms.filter(atom => {
      const source = readFileSync(new URL(atom, atomsDir), 'utf8');
      return !/\bpreset:\s*\{/.test(source) || !/\bui:\s*\{/.test(source);
    });

    expect(missing).toEqual([]);
  });

  it('в разметке атомов нет зашитых class и style', () => {
    const inline = atoms.filter(atom => {
      const source = readFileSync(new URL(atom, atomsDir), 'utf8');
      return /\sclass="/.test(source) || /\sstyle="/.test(source);
    });

    expect(inline).toEqual([]);
  });
});
