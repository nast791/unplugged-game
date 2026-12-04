import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildTerrainPalette } from '../../../server/builders.js';
import { terrainTileUrl } from '../../../server/utils.js';
import { colorLuminance } from '#shared/helpers/color.js';
import {
  MAP_TERRAIN_IDS,
  TERRAIN_IDS,
  terrains,
  terrainColor,
  terrainInfo,
  terrainName,
  tileFiles,
} from '../../../server/content/terrains/index.js';

/**
 * Земли — контент: палитра, список для генератора и файлы плиток лежат в `server/content/terrains`.
 * Клиент получает палитру с сервера, движок о землях не знает вовсе. Здесь стережётся состав палитры
 * и мусор в папке картинок. Как это рисуется — `tests/unit/client/board-geometry.test.js`.
 */
const IMAGES = 'server/content/terrains/images';

describe('земли: контент', () => {
  it('у земли есть id, имя и заливка, id совпадает с ключом', () => {
    for (const [key, terrain] of Object.entries(terrains)) {
      expect(terrain.id, key).toBe(key);
      expect(String(terrain.name).trim(), key).not.toBe('');
      expect(terrain.color, key).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('плитка объявлена у каждой земли, файлы разные и лежат в папке контента', () => {
    const files = new Set();
    for (const [id, terrain] of Object.entries(terrains)) {
      expect(terrain.tile.file, id).toMatch(/\.webp$/);
      expect(terrain.tile.pixels, id).toBeGreaterThan(0);
      // цельная сцена мельче 1024 мылится: её видно крупно, вплоть до зума
      if (terrain.tile.fit === 'square')
        expect(terrain.tile.pixels, id).toBeGreaterThanOrEqual(1024);
      expect(existsSync(`${IMAGES}/${terrain.tile.file}`), `${id}: ${terrain.tile.file}`).toBe(
        true,
      );
      files.add(terrain.tile.file);
    }
    // общих «запасных» плиток нет: земли не путаются друг с другом
    expect(files.size).toBe(TERRAIN_IDS.length);
    expect(tileFiles()).toEqual(files);
  });

  it('в папке картинок нет файлов, которых не объявила палитра', () => {
    const declared = new Set([...tileFiles()]);
    const extra = readdirSync(IMAGES).filter(file => !declared.has(file));
    expect(extra).toEqual([]);
  });

  it('неизвестной земли не существует: это ошибка контента, а не повод что-то подставить', () => {
    expect(terrainInfo('нет-такой')).toBeNull();
    expect(() => terrainColor('нет-такой')).toThrow(/Неизвестная земля/);
    // имя для сообщений: у неизвестного id показываем сам id, чтобы было понятно, что чинить
    expect(terrainName('нет-такой')).toBe('нет-такой');
    expect(terrainName('ice')).toBe(terrains.ice.name);
  });

  it('список для генератора собирается из палитры: на карты идут все земли', () => {
    expect(TERRAIN_IDS).toEqual(Object.keys(terrains));
    expect(MAP_TERRAIN_IDS).toEqual(TERRAIN_IDS);
  });
});

describe('земли: палитра для клиента', () => {
  it('отдаёт имя, цвет и адрес плитки — клиент ничего не хранит у себя', () => {
    const palette = buildTerrainPalette();
    expect(Object.keys(palette)).toEqual(TERRAIN_IDS);

    for (const id of TERRAIN_IDS) {
      const entry = palette[id];
      const terrain = terrains[id];
      expect(entry.id, id).toBe(id);
      expect(entry.name, id).toBe(terrain.name);
      expect(entry.color, id).toBe(terrain.color);
      expect(entry.tile.url, id).toBe(terrainTileUrl(terrain.tile.file));
      expect(entry.tile.url.startsWith('/api/content/terrains/images/'), id).toBe(true);
      expect(entry.tile.pixels, id).toBe(terrain.tile.pixels);
      expect(entry.tile.fit, id).toBe(terrain.tile.fit);
      expect(entry.tile.diameter, id).toBe(terrain.tile.diameter);
    }
  });
});

describe('земли: палитра яркая и контрастная', () => {
  const luminanceOf = id => colorLuminance(terrainColor(id));

  it('серая земля в разы светлее остальных', () => {
    expect(luminanceOf('mountains')).toBeGreaterThan(0.4);
    expect(luminanceOf('mountains')).toBeGreaterThan(luminanceOf('forest') * 2);
    expect(luminanceOf('mountains')).toBeGreaterThan(luminanceOf('lava') * 2);
  });

  it('на доске нет тёмных пятен, кроме лавы: она осознанный акцент', () => {
    for (const terrain of TERRAIN_IDS) {
      const luminance = luminanceOf(terrain);
      if (terrain === 'lava') {
        // лава — единственное тёмное пятно палитры: так она читается как «опасная» земля.
        // Потолок не 0,2, а 0,25: текущая лава (0,217) темнее всех остальных земель, но в чёрное не
        // проваливается — важна именно «самая тёмная», а не абсолютный порог
        expect(luminance, terrain).toBeLessThan(0.25);
        expect(luminance, terrain).toBeGreaterThan(0.12);
        continue;
      }
      expect(luminance, terrain).toBeGreaterThan(0.2);
    }

    // и она действительно темнее каждой другой земли — иначе тёмных пятен стало бы два
    const lava = luminanceOf('lava');
    for (const terrain of TERRAIN_IDS.filter(id => id !== 'lava')) {
      expect(lava, terrain).toBeLessThan(luminanceOf(terrain));
    }
  });

  it('цвета различаются между собой, а не сливаются', () => {
    const colors = TERRAIN_IDS.map(terrainColor);
    expect(new Set(colors).size).toBe(colors.length);
    const luminances = TERRAIN_IDS.map(luminanceOf);
    expect(Math.max(...luminances) - Math.min(...luminances)).toBeGreaterThan(0.3);
  });
});
