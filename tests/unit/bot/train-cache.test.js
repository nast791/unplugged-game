import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadRows, saveRows } from '../../../bot/learn/collect.js';

/** Кэш позиций самоигры: после обрыва сбора продолжается с последней сохранённой порции. */
const tempDirs = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'unplugged-train-cache-'));
  tempDirs.push(dir);
  return dir;
};

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('кэш строк обучения', () => {
  it('хранит число сыгранных партий', () => {
    const path = join(tempDir(), 'rows.json');
    expect(loadRows(path)).toBeNull();
    const rows = [{ features: [1], label: 1 }];
    saveRows(path, rows, 60);
    expect(loadRows(path)).toEqual({ rows, done: 60 });
  });

  it('старый формат-массив читается как полный кэш', () => {
    const path = join(tempDir(), 'rows.json');
    const rows = [{ features: [2], label: 0 }];
    writeFileSync(path, JSON.stringify(rows), 'utf8');
    expect(loadRows(path)).toEqual({ rows, done: null });
  });
});
