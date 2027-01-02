import { existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { heroes } from '../../../server/content/index.js';

/**
 * Арт объявлен в паке, а лежит рядом с ним файлом: объявление с опечаткой маршрут отдаёт 404,
 * и герой молча остаётся без картинки (аватарка Анубиса не появлялась именно потому, что её не объявили).
 * Поэтому проверяем каждое объявленное имя на диске, а не только адрес.
 */
const ART_DIR = join(process.cwd(), 'server/content/heroes');

const declared = pack => [
  ...pack.heroes.map(fighter => fighter.image),
  ...(pack.assistants || []).map(fighter => fighter.image),
  ...pack.heroes.map(fighter => fighter.hex),
  ...(pack.assistants || []).map(fighter => fighter.hex),
  ...Object.values(pack.images || {}),
  ...(pack.cards || []).map(card => card?.art),
  ...Object.values(pack.cosmetics || {}).flatMap(list =>
    Array.isArray(list) ? list.map(option => option?.file ?? option?.image) : [],
  ),
];

describe('арт героев', () => {
  it('каждый объявленный файл лежит в папке images пака', () => {
    for (const [id, pack] of Object.entries(heroes)) {
      for (const file of declared(pack).filter(Boolean)) {
        expect(existsSync(join(ART_DIR, id, 'images', file)), `${id}: ${file}`).toBe(true);
      }
    }
  });

  it('имена объявленных файлов — картинки, которые умеет отдавать маршрут', () => {
    for (const [id, pack] of Object.entries(heroes)) {
      for (const file of declared(pack).filter(Boolean)) {
        expect(/\.(webp|png|jpe?g)$/.test(file), `${id}: ${file}`).toBe(true);
      }
    }
  });

  it('аватар героя и фишка рисуются одним артом: у Анубиса он объявлен', () => {
    const hero = heroes.anubis.heroes.find(fighter => fighter.type === 'hero');
    expect(hero.image).toBe('avatar-anubis.webp');
  });

  it('второй аватар Анубиса объявлен и хранится в 1024², без уменьшения', async () => {
    const option = (heroes.anubis.cosmetics?.avatars ?? []).find(entry => entry.id === 'scarab');
    expect(option?.file).toBe('avatar-anubis-2.webp');

    const { width, height } = await sharp(
      join(ART_DIR, 'anubis', 'images', option.file),
    ).metadata();
    expect(width).toBeGreaterThanOrEqual(1024);
    expect(height).toBe(width);
  });

  it('третий аватар Анубиса объявлен и хранится в 1024², без уменьшения', async () => {
    const option = (heroes.anubis.cosmetics?.avatars ?? []).find(entry => entry.id === 'shadow');
    expect(option?.file).toBe('avatar-anubis-3.webp');

    const { width, height } = await sharp(
      join(ART_DIR, 'anubis', 'images', option.file),
    ).metadata();
    expect(width).toBeGreaterThanOrEqual(1024);
    expect(height).toBe(width);
  });

  it('второй аватар Евы объявлен и хранится в 1024², без уменьшения', async () => {
    const option = (heroes.eva.cosmetics?.avatars ?? []).find(entry => entry.id === 'grumpy');
    expect(option?.file).toBe('avatar-eva-2.webp');

    const { width, height } = await sharp(
      join(ART_DIR, 'eva', 'images', option.file),
    ).metadata();
    expect(width).toBeGreaterThanOrEqual(1024);
    expect(height).toBe(width);
  });

  it('у героев с кадрами настроения объявлены победа и поражение', () => {
    for (const id of ['eva', 'anubis', 'dorothy', 'ifrit', 'snow-queen']) {
      expect(heroes[id].images.victory).toBe(`avatar-${id}-victory.webp`);
      expect(heroes[id].images.defeat).toBe(`avatar-${id}-defeat.webp`);
    }
  });
});
