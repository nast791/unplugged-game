import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  MARKER,
  MAX_RADIUS,
  MIN_RADIUS,
  PLACEMENT,
  SHADOW,
  STROKE,
  PATTERN_TILES,
  TOKEN,
  avatarDrawBox,
  bendFor,
  bendOf,
  cellAtPoint,
  cellPatterns,
  clickTarget,
  curvePoints,
  edgeColorOf,
  fieldBounds,
  heroMarker,
  markerBox,
  markerPlacement,
  markerSide,
  nodeRadius,
  patternSectors,
  patternTileConfig,
  placementMarkers,
  placementOngoing,
  sectorClipFunc,
  sectorDividers,
  sectorWedges,
  shadeColor,
  startMarkers,
  tileClipFunc,
  tokenFaceRadius,
  tokenInk,
  tokenRadius,
  trimSegment,
} from '../../../app/composables/ui/useBoardGeometry.js';
import {
  TERRAIN,
  TERRAIN_IDS,
  colorLuminance,
  terrainColor,
  terrainPatternColor,
} from '#shared/constants/terrain.js';
import generateMap from '#shared/helpers/mapGenerator.js';
import { BOARD_STROKE, SCREEN_BG } from '#shared/constants/tuning.js';

/** Настоящая карта для проверок: фиксированной карты в контенте нет — поле собирает генератор. */
const realMap = generateMap({ players: 2, seed: 1, id: 'generated', fightersPerPlayer: [2, 2] });

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

describe('геометрия доски: кружки и границы', () => {
  it('радиус кружка берётся из размера клетки и зажат в разумные границы', () => {
    expect(nodeRadius(96)).toBe(48);
    expect(nodeRadius(1000)).toBe(MAX_RADIUS);
    expect(nodeRadius(4)).toBe(MIN_RADIUS);
    expect(nodeRadius(undefined)).toBe(36);
  });

  it('кружки крупные: диаметр занимает больше половины шага сетки', () => {
    // шаг раскладки 132, размер клетки 96 — соседние кружки почти соприкасаются
    expect(nodeRadius(96) * 2).toBeGreaterThan(132 * 0.7);
  });

  it('границы тонкие и аккуратные: подсветка чуть толще клетки, переходы не толще неё', () => {
    // линии на канве тонкие (правка владельца): 2 px обводка клетки, 3 px переход
    expect(STROKE.cell).toBeLessThanOrEqual(2);
    // у номерных клеток граница такая же, как у остальных: их отмечает ромбик героя
    expect(STROKE.start).toBe(STROKE.cell);
    expect(STROKE.highlight).toBeGreaterThan(STROKE.cell);
    expect(STROKE.edge).toBeGreaterThanOrEqual(3);
  });

  /**
   * Цвет обводок выбирает тон фона (`SCREEN_BG.tone` в `tuning.js`), а не сама доска: на тёмном фоне
   * линия холодная и полупрозрачная, на светлом — прежняя тёмная. Тон — данные об ассете, поэтому
   * палитра обязана держать обе стороны шкалы яркости; перепутанные местами кандидаты дают невидимую
   * обводку.
   */
  it('обводки поля красятся в тон фона: цвет плюс альфа, и линия читается', () => {
    const tone = BOARD_STROKE[SCREEN_BG.tone];

    // палитра разделяет цвет и прозрачность; на канву уходит готовый rgba
    expect(STROKE.edgeColor).toBe(edgeColorOf(tone));
    expect(edgeColorOf({ edge: '#BAD2EB', alpha: 0.28 })).toBe('rgba(186, 210, 235, 0.28)');
    expect(tone.alpha).toBeLessThan(1);
    // прозрачность — только у клеток и разделителей: переходы идут своим приглушённым стальным тоном
    expect(STROKE.edgeLineColor).toBe(tone.link);
    expect(STROKE.edgeLineColor).toBe('#3B4656');
    expect(colorLuminance(tone.edge)).toBeGreaterThan(0.3);
    expect(colorLuminance(BOARD_STROKE.light.edge)).toBeLessThan(0.25);

    // и контраст: полупрозрачную линию считаем по её цвету, а не по альфе — фон под ней тёмный
    const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    expect(contrast(colorLuminance(tone.edge), SCREEN_BG.luminance)).toBeGreaterThan(2.4);
  });
});

describe('геометрия доски: палитра яркая и контрастная', () => {
  it('серая земля в разы светлее остальных', () => {
    expect(colorLuminance(terrainColor('mountains'))).toBeGreaterThan(0.4);
    expect(colorLuminance(terrainColor('mountains'))).toBeGreaterThan(
      colorLuminance(terrainColor('forest')) * 2,
    );
    expect(colorLuminance(terrainColor('mountains'))).toBeGreaterThan(
      colorLuminance(terrainColor('lava')) * 2,
    );
  });

  it('на доске нет тёмных пятен, кроме лавы: она осознанный акцент', () => {
    for (const terrain of TERRAIN_IDS) {
      const luminance = colorLuminance(terrainColor(terrain));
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
    const lava = colorLuminance(terrainColor('lava'));
    for (const terrain of TERRAIN_IDS.filter(id => id !== 'lava')) {
      expect(lava, terrain).toBeLessThan(colorLuminance(terrainColor(terrain)));
    }
  });

  it('цвета различаются между собой, а не сливаются', () => {
    const colors = TERRAIN_IDS.map(terrainColor);
    expect(new Set(colors).size).toBe(colors.length);
    const luminances = TERRAIN_IDS.map(id => colorLuminance(terrainColor(id)));
    expect(Math.max(...luminances) - Math.min(...luminances)).toBeGreaterThan(0.3);
  });
});

describe('геометрия доски: клетка под точкой экрана (перетаскивание аватарки)', () => {
  const nodes = [
    { id: 1, x: 100, y: 100 },
    { id: 2, x: 300, y: 100 },
  ];
  const radius = 40;

  it('точка в кружке даёт его id, и сдвиг сцены учитывается', () => {
    expect(
      cellAtPoint(nodes, radius, { x: 0, y: 0, scaleX: 1, scaleY: 1 }, { x: 110, y: 95 }),
    ).toBe('1');
    // сцена сдвинута на (50, 20): та же точка экрана — уже другая клетка мира
    expect(cellAtPoint(nodes, radius, { x: 50, y: 20 }, { x: 150, y: 120 })).toBe('1');
    expect(cellAtPoint(nodes, radius, { x: 50, y: 20 }, { x: 110, y: 95 })).toBeNull();
  });

  it('зум сцены учитывается: при масштабе 2 попадание считается в координатах поля', () => {
    const transform = { x: 0, y: 0, scaleX: 2, scaleY: 2 };
    expect(cellAtPoint(nodes, radius, transform, { x: 200, y: 200 })).toBe('1');
    expect(cellAtPoint(nodes, radius, transform, { x: 600, y: 200 })).toBe('2');
    // 100 px экрана = 50 px поля: мимо первого кружка (радиус 40)
    expect(cellAtPoint(nodes, radius, transform, { x: 100, y: 200 })).toBeNull();
  });

  it('мимо кружков — null, а из двух близких берётся ближайший', () => {
    expect(cellAtPoint(nodes, radius, {}, { x: 200, y: 100 })).toBeNull();
    expect(cellAtPoint(nodes, radius, {}, {})).toBeNull();
    expect(cellAtPoint([], radius, {}, { x: 100, y: 100 })).toBeNull();

    const close = [
      { id: 'a', x: 100, y: 100 },
      { id: 'b', x: 130, y: 100 },
    ];
    expect(cellAtPoint(close, 40, {}, { x: 128, y: 100 })).toBe('b');
    expect(cellAtPoint(close, 40, {}, { x: 104, y: 100 })).toBe('a');
  });

  it('подсветка расстановки голубая, а занятая клетка — серая без свечения', () => {
    expect(PLACEMENT.free).toBe('#22d3ee');
    expect(PLACEMENT.busy).not.toBe(PLACEMENT.free);
    expect(PLACEMENT.glow).toBeGreaterThan(0);
  });
});

describe('геометрия доски: соединители', () => {
  it('линия обрезается по границам кружков, а не идёт от центра к центру', () => {
    const from = { x: 0, y: 0 };
    const to = { x: 200, y: 0 };
    const { start, end, length, normal } = trimSegment(from, to, 30);

    expect(distance(from, start)).toBeCloseTo(30, 6);
    expect(distance(to, end)).toBeCloseTo(30, 6);
    expect(length).toBeCloseTo(200, 6);
    expect(normal.x).toBeCloseTo(0, 6);
    expect(Math.abs(normal.y)).toBeCloseTo(1, 6);
  });

  it('между ближайшими клетками линия прямая', () => {
    // соседи по горизонтали и вертикали — расстояние минимальное, тут прямая лучше
    expect(bendFor({ id: 1, x: 0, y: 0 }, { id: 2, x: 132, y: 0 })).toBe(0);
    expect(bendFor({ id: 1, x: 0, y: 0 }, { id: 3, x: 0, y: 132 })).toBe(0);

    const points = curvePoints(
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      30,
      bendFor({ id: 1, x: 0, y: 0 }, { id: 2, x: 200, y: 0 }),
    );
    expect(points[3]).toBeCloseTo(0, 6);
    expect(points[5]).toBeCloseTo(0, 6);
  });

  it('у диагоналей изгиб бывает, но не у всех: линии разные, а не одинаковые щупальца', () => {
    const bends = [];
    for (let left = 1; left <= 12; left += 1) {
      for (let right = 20; right <= 26; right += 1) {
        bends.push(bendFor({ id: left, x: 0, y: 0 }, { id: right, x: 132, y: 132 }));
      }
    }
    expect(bends.some(bend => bend === 0)).toBe(true);
    expect(bends.some(bend => bend !== 0)).toBe(true);
    for (const bend of bends) {
      expect(Math.abs(bend)).toBeLessThanOrEqual(0.8);
    }
  });

  it('кривая остаётся пологой: контрольные точки не улетают далеко', () => {
    const points = curvePoints({ x: 0, y: 0 }, { x: 200, y: 0 }, 30, 0.8);
    expect(points).toHaveLength(8);
    expect(Math.abs(points[3])).toBeLessThan(20);
    expect(Math.abs(points[3])).toBeGreaterThan(4);
  });

  it('знак изгиба зависит от пары клеток и не меняется между вызовами', () => {
    expect(bendOf(3, 7)).toBe(bendOf('3', '7'));
    expect(bendOf(3, 7)).toBe(bendOf(7, 3));
    expect([1, -1]).toContain(bendOf(3, 7));
  });
});

describe('геометрия доски: цветные клетки', () => {
  it('два цвета делятся по вертикали: левая и правая половины', () => {
    const two = sectorWedges(['forest', 'water']);
    expect(two.map(sector => sector.angle)).toEqual([180, 180]);
    expect(two.map(sector => sector.rotation)).toEqual([-90, 90]);
    expect(two.map(sector => sector.color)).toEqual([
      terrainColor('forest'),
      terrainColor('water'),
    ]);
  });

  it('три цвета — три равных сектора пирогом', () => {
    const three = sectorWedges(['forest', 'water', 'lava']);
    expect(three.map(sector => sector.angle)).toEqual([120, 120, 120]);
    expect(three.map(sector => sector.rotation)).toEqual([-90, 30, 150]);
  });

  it('одноцветная клетка секторов не даёт, все земли валидны', () => {
    expect(sectorWedges(['forest'])).toEqual([]);
    expect(sectorWedges([])).toEqual([]);
    for (const terrain of TERRAIN_IDS) {
      const [sector] = sectorWedges([terrain, 'ice']);
      expect(sector.color).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(sector.angle).toBeGreaterThan(0);
    }
  });
});

describe('геометрия доски: номер героя', () => {
  it('маркер стартовой клетки смотрит наружу от центра поля', () => {
    const centre = { x: 0, y: 0 };
    expect(markerPlacement({ x: -300, y: 0 }, centre)).toBe('left');
    expect(markerPlacement({ x: 300, y: 10 }, centre)).toBe('right');
    expect(markerPlacement({ x: 0, y: -300 }, centre)).toBe('top');
    expect(markerPlacement({ x: 20, y: 300 }, centre)).toBe('bottom');
    // под углом выбирается более выраженная сторона
    expect(markerPlacement({ x: -260, y: -60 }, centre)).toBe('left');
    expect(markerPlacement({ x: -60, y: -260 }, centre)).toBe('top');
  });

  it('маркер смотрит на сторону места: 1 — слева, 2 — справа, 3 — сверху, 4 — снизу', () => {
    // сторона берётся из места игрока, а не из геометрии: даже в углу поля место 1 смотрит влево
    const corner = { id: 1, x: 0, y: 0, heroStart: true, position: 1 };
    const centre = { x: 200, y: 200 };
    expect(markerSide(corner, centre)).toBe('left');
    expect(markerSide({ ...corner, position: 2 }, centre)).toBe('right');
    expect(markerSide({ ...corner, position: 3 }, centre)).toBe('top');
    expect(markerSide({ ...corner, position: 4 }, centre)).toBe('bottom');
    // у клетки без места остаётся запасное правило — наружу от центра поля
    expect(markerSide({ id: 2, x: 0, y: 100 }, centre)).toBe('left');
    expect(markerSide({ id: 3, x: 100, y: 0, heroStart: true }, centre)).toBe('top');
    // и доска ставит маркер именно по этому правилу
    expect(startMarkers([corner], 50, { show: true })[0].placement).toBe('left');
    expect(startMarkers([{ ...corner, position: 4 }], 50, { show: true })[0].placement).toBe(
      'bottom',
    );
  });

  it('маркер стартовой клетки — маленький кружок с номером на обводке', () => {
    const radius = 56;
    const node = { id: 6, x: 200, y: 100, heroStart: true, position: 2 };
    const marker = heroMarker(node, radius, 'right');

    expect(marker).not.toBeNull();
    expect(marker.disc.listening).toBe(false);
    expect(marker.label.text).toBe('2');
    // круг, а не треугольник с полосами: тела-треугольника у маркера больше нет
    expect(marker.disc.radius).toBe(
      Math.max(MARKER.minSize, Math.round(radius * MARKER.sizeFactor)),
    );
    expect(marker.disc.radius).toBeLessThan(radius * 0.5);
    expect(marker.disc.fill).toBe('#000000');
    expect(marker.disc.stroke).toBe('#FFFFFF');
    expect(marker.disc.strokeWidth).toBe(MARKER.outlineWidth);
    expect(marker.stripes).toBeUndefined();
    expect(marker.shape).toBeUndefined();

    // центр кружка лежит на обводке клетки: справа, слева, сверху или снизу
    const placements = {
      right: [radius, 0],
      left: [-radius, 0],
      top: [0, -radius],
      bottom: [0, radius],
    };
    for (const [side, [x, y]] of Object.entries(placements)) {
      const sideMarker = heroMarker(node, radius, side);
      expect([sideMarker.disc.x, sideMarker.disc.y]).toEqual([node.x + x, node.y + y]);
    }

    // цифра стоит по центру кружка и влезает в него
    const labelCentreX = marker.label.x + marker.label.width / 2;
    const labelCentreY = marker.label.y + marker.label.fontSize / 2;
    expect(labelCentreX).toBeCloseTo(marker.disc.x, 6);
    expect(labelCentreY).toBeCloseTo(marker.disc.y, 1);
    expect(marker.label.align).toBe('center');
    expect(marker.label.fontStyle).toBe('bold');
    expect(marker.label.fontSize).toBeLessThan(marker.disc.radius * 2);
    expect(marker.label.listening).toBe(false);
  });

  it('маркер масштабируется вместе с клеткой, но не вырождается в точку', () => {
    const big = heroMarker({ id: 1, x: 0, y: 0, heroStart: true, position: 1 }, 64);
    const small = heroMarker({ id: 2, x: 0, y: 0, heroStart: true, position: 3 }, 24);
    expect(big.disc.radius).toBeGreaterThan(small.disc.radius);
    expect(small.disc.radius).toBe(MARKER.minSize);
    expect(small.label.fontSize).toBeGreaterThanOrEqual(8);
    // у обычной клетки и у номерной без порядка маркера нет
    expect(heroMarker({ id: 3, x: 0, y: 0 }, 48)).toBeNull();
    expect(heroMarker({ id: 4, x: 0, y: 0, heroStart: true }, 48)).toBeNull();
  });

  it('маркеры стартовых клеток есть только на расстановке', () => {
    const nodes = [
      { id: 1, x: 0, y: 0, heroStart: true, position: 1 },
      { id: 2, x: 400, y: 0, heroStart: true, position: 2 },
      { id: 3, x: 200, y: 150 },
    ];
    const during = startMarkers(nodes, 50, { show: true });
    expect(during).toHaveLength(2);
    expect(during.map(marker => marker.label.text)).toEqual(['1', '2']);
    expect(during[0].placement).toBe('left');
    expect(during[1].placement).toBe('right');
    // после расстановки на доске не остаётся ни кружков, ни треугольников
    expect(startMarkers(nodes, 50, { show: false })).toEqual([]);
    expect(startMarkers([], 50, { show: true })).toEqual([]);
    expect(startMarkers(null, 50, { show: true })).toEqual([]);
    // по умолчанию маркеров нет: забытый вызов не оставит номера на доске
    expect(startMarkers(nodes, 50)).toEqual([]);
  });

  it('номера стартовых клеток исчезают, как только расстановку подтвердили все', () => {
    const nodes = [
      { id: 1, x: 0, y: 0, heroStart: true, position: 1 },
      { id: 2, x: 400, y: 0, heroStart: true, position: 2 },
    ];
    const medusa = { id: 'medusa', placementReady: false };
    const solo = { id: 'solo', placementReady: true };
    const ai = { id: 'ai', placementReady: false };

    // герой без помощников подтверждается сам, но пока второй игрок расставляет — номера нужны
    expect(placementOngoing([medusa, solo])).toBe(true);
    expect(placementMarkers(nodes, 50, [medusa, solo])).toHaveLength(2);

    // человек подтвердил — маркеров нет, хотя фаза во вью могла ещё не обновиться
    const done = [{ ...medusa, placementReady: true }, solo];
    expect(placementOngoing(done)).toBe(false);
    expect(placementMarkers(nodes, 50, done)).toEqual([]);

    // все подтверждены автоматически — тоже ничего
    expect(placementMarkers(nodes, 50, [solo, { ...ai, placementReady: true }])).toEqual([]);
    // пустой список игроков (доска без данных) номеров не рисует
    expect(placementMarkers(nodes, 50, [])).toEqual([]);
    expect(placementMarkers(nodes, 50, null)).toEqual([]);
  });

  it('габариты маркера — кружок вместе с обводкой', () => {
    const radius = 60;
    const node = { id: 7, x: 100, y: 200, heroStart: true, position: 1 };
    const right = markerBox(node, radius, 'right');
    const size = Math.max(MARKER.minSize, Math.round(radius * MARKER.sizeFactor));
    const half = size + MARKER.outlineWidth / 2;
    expect(right).not.toBeNull();
    expect(right.minX).toBeCloseTo(node.x + radius - half, 6);
    expect(right.maxX).toBeCloseTo(node.x + radius + half, 6);
    expect(right.minY).toBeCloseTo(node.y - half, 6);
    expect(right.maxY).toBeCloseTo(node.y + half, 6);
    // у обычной клетки габаритов маркера нет
    expect(markerBox({ id: 8, x: 0, y: 0 }, radius, 'right')).toBeNull();
    // маркер слева уходит влево, сверху — вверх
    const left = markerBox(node, radius, 'left');
    expect(left.minX).toBeLessThan(node.x - radius);
    const top = markerBox(node, radius, 'top');
    expect(top.minY).toBeLessThan(node.y - radius);
  });

  it('край поля — самая крайняя клетка с каждой стороны', () => {
    const radius = 50;
    const nodes = [
      { id: 1, x: 0, y: 0 },
      { id: 2, x: 400, y: 200 },
      { id: 3, x: 170, y: 100 },
    ];
    const bounds = fieldBounds(nodes, radius);
    const pad = radius + STROKE.highlight / 2;
    expect(bounds.minX).toBeCloseTo(-pad, 6);
    expect(bounds.maxX).toBeCloseTo(400 + pad, 6);
    expect(bounds.minY).toBeCloseTo(-pad, 6);
    expect(bounds.maxY).toBeCloseTo(200 + pad, 6);
    // лишнего запаса нет: край поля проходит по обводке крайнего кружка
    expect(bounds.minX + STROKE.highlight / 2).toBeCloseTo(-radius, 6);
    expect(bounds.maxY - STROKE.highlight / 2).toBeCloseTo(200 + radius, 6);
  });

  it('маркер стартовой клетки у края не срезается краем поля', () => {
    const radius = 50;
    const nodes = [
      { id: 1, x: 0, y: 0, heroStart: true, position: 1 },
      { id: 2, x: 400, y: 0 },
    ];
    const bounds = fieldBounds(nodes, radius);
    const box = markerBox(nodes[0], radius, 'left');
    expect(box.minX).toBeLessThan(-radius);
    expect(bounds.minX).toBeCloseTo(box.minX, 6);
    // остальные направления остаются по клетке
    expect(bounds.minY).toBeCloseTo(-radius - STROKE.highlight / 2, 6);
    expect(bounds.maxX).toBeCloseTo(400 + radius + STROKE.highlight / 2, 6);
    // без маркеров (после расстановки) поле обрезано строго по крайним клеткам
    const withoutMarkers = fieldBounds(nodes, radius, { showMarkers: false });
    expect(withoutMarkers.minX).toBeCloseTo(-radius - STROKE.highlight / 2, 6);
  });

  it('у пустого поля остаются запасные границы', () => {
    expect(fieldBounds([], 50)).toEqual({ minX: 0, minY: 0, maxX: 400, maxY: 300 });
    expect(fieldBounds(null, 50)).toEqual({ minX: 0, minY: 0, maxX: 400, maxY: 300 });
  });

  it('у каждой земли своя растровая плитка, и файл её лежит в public', () => {
    expect(Object.keys(PATTERN_TILES).sort()).toEqual([...TERRAIN_IDS].sort());

    const sources = new Set();
    for (const terrain of TERRAIN_IDS) {
      const tile = PATTERN_TILES[terrain];
      expect(tile.src.startsWith('/patterns/'), terrain).toBe(true);
      expect(existsSync(`public${tile.src}`), `${terrain}: ${tile.src}`).toBe(true);
      sources.add(tile.src);
    }

    // общих «запасных» плиток нет: земли не путаются друг с другом
    expect(sources.size).toBe(TERRAIN_IDS.length);
    // без радиуса клетки текстуру считать не на чем
    expect(cellPatterns(['ice'], 0)).toEqual([]);
    expect(cellPatterns(['ice'], 50)).toHaveLength(1);
  });

  it('плитки земель не растягиваются: на клетке любого размера они уменьшаются', () => {
    for (const [terrain, tile] of Object.entries(PATTERN_TILES)) {
      expect(tile.src.endsWith('.webp'), terrain).toBe(true);

      if (tile.fit === 'square') {
        // цельная сцена — квадрат по размеру клетки: сторона равна диаметру круга, центр в центре
        const config = patternTileConfig(MAX_RADIUS, { width: 1 }, tile);
        const side = MAX_RADIUS * 2;
        expect(config.width, terrain).toBeCloseTo(side, 6);
        expect(config.height, terrain).toBeCloseTo(side, 6);
        expect(config.x, terrain).toBeCloseTo(-side / 2, 6);
        expect(config.y, terrain).toBeCloseTo(-side / 2, 6);
        expect(config.image, terrain).toBeTruthy();
        expect(config.fillPatternImage, terrain).toBeUndefined();
        expect(config.listening, terrain).toBe(false);
        // источник не мельче 1024: клетку приближают зумом, на 512 сцена «мылится»
        expect(tile.pixels, terrain).toBeGreaterThanOrEqual(1024);
        continue;
      }

      // сторона картинки не меньше самой крупной клетки — иначе картинку пришлось бы растягивать
      expect(tile.pixels, terrain).toBeGreaterThanOrEqual(MAX_RADIUS * 2 * tile.diameter);

      const config = patternTileConfig(MAX_RADIUS, { width: 1 }, tile);
      expect(config.fillPatternScaleX, terrain).toBeCloseTo(
        (MAX_RADIUS * 2 * tile.diameter) / tile.pixels,
        6,
      );
      // плитка привязана к центру клетки и не перехватывает клики
      expect(config.x).toBe(-MAX_RADIUS);
      expect(config.y).toBe(-MAX_RADIUS);
      expect(config.listening).toBe(false);
    }

    // обрезка плитки идёт по сектору земли, на полштриха внутрь
    const ctx = { beginPath() {}, arc() {}, lineTo() {}, closePath() {} };
    expect(() => tileClipFunc(0, Math.PI, MAX_RADIUS)(ctx)).not.toThrow();
  });

  it('цвет текстуры контрастен заливке, у лавы и льда — свой', () => {
    const dark = '#0F172A';
    const light = '#FFFFFF';

    for (const terrain of TERRAIN_IDS) {
      const luminance = colorLuminance(terrainColor(terrain));
      const withWhite = 1.05 / (luminance + 0.05);
      const withDark = (luminance + 0.05) / 0.05;
      const own = TERRAIN[terrain].patternColor;
      expect(terrainPatternColor(terrain), terrain).toBe(
        own ?? (withDark >= withWhite ? dark : light),
      );
    }
    // золото на лаве и почти белый лёд — часть образа, поэтому заданы в палитре
    expect(TERRAIN.lava.patternColor).toBe('#F7C846');
    expect(TERRAIN.ice.patternColor).toBe('#F4FBFF');
  });

  it('узор лежит в своём секторе: у цветной клетки по пути на сектор с обрезкой', () => {
    const radius = 40;
    // одноцветная клетка — один путь на весь кружок, обрезка не нужна
    const whole = patternSectors(['forest'], radius);
    expect(whole).toHaveLength(1);
    expect(whole[0].whole).toBe(true);
    expect(whole[0].end - whole[0].start).toBeCloseTo(Math.PI * 2, 6);

    // два цвета — две половины: правая и левая
    const halves = patternSectors(['forest', 'water'], radius);
    expect(halves).toHaveLength(2);
    expect(halves.map(sector => sector.terrain)).toEqual(['forest', 'water']);
    for (const sector of halves) expect(sector.end - sector.start).toBeCloseTo(Math.PI, 6);
    expect(halves[0].start).toBeCloseTo(-Math.PI / 2, 6);
    expect(halves[1].start).toBeCloseTo(Math.PI / 2, 6);

    // три цвета — три трети круга
    const thirds = patternSectors(['forest', 'water', 'lava'], radius);
    expect(thirds).toHaveLength(3);
    for (const sector of thirds) {
      expect(sector.end - sector.start).toBeCloseTo((Math.PI * 2) / 3, 6);
      expect(sector.whole).toBe(false);
    }
    expect(patternSectors([], radius)).toEqual([]);

    // обрезка рисует «кусок пирога»: дуга нужного радиуса плюс возврат в центр
    const calls = [];
    const ctx = {
      beginPath: () => calls.push(['beginPath']),
      arc: (...args) => calls.push(['arc', ...args]),
      lineTo: (...args) => calls.push(['lineTo', ...args]),
      closePath: () => calls.push(['closePath']),
    };
    sectorClipFunc({ ...halves[0], radius })(ctx);
    expect(calls).toEqual([
      ['beginPath'],
      ['arc', 0, 0, radius, halves[0].start, halves[0].end],
      ['lineTo', 0, 0],
      ['closePath'],
    ]);
  });

  it('текстуры клетки считаются для реальной карты: по текстуре на сектор, без падений', () => {
    const radius = nodeRadius(realMap.settings.nodeSize);
    const ctx = { beginPath() {}, arc() {}, lineTo() {}, closePath() {} };

    for (const node of realMap.nodes) {
      const terrains = (Array.isArray(node.terrain) ? node.terrain : [node.terrain]).filter(
        Boolean,
      );
      const patterns = cellPatterns(terrains, radius);

      expect(patterns.length, `клетка ${node.id}`).toBe(terrains.length);
      for (const pattern of patterns) {
        expect(PATTERN_TILES[pattern.terrain], `клетка ${node.id}`).toBeTruthy();
        expect(typeof pattern.clipFunc).toBe('function');
        // обрезка вызывается холстом и рисует дугу по радиусу клетки
        expect(() => pattern.clipFunc(ctx)).not.toThrow();
      }
      if (terrains.length > 1) {
        // у цветной клетки сектора разные: текстуры не накладываются друг на друга
        const signatures = patterns.map(pattern => PATTERN_TILES[pattern.terrain].src);
        expect(new Set(signatures).size).toBe(terrains.length);
      }
    }
  });

  it('клик по доске разбирается по атрибутам: клетка или фишка, а не слушатели на каждом узле', () => {
    const node = attrs => {
      const self = {
        attrs,
        getAttr: name => attrs[name],
        getParent: () => self.parent,
        parent: null,
      };
      return self;
    };
    const layer = node({});
    const cellGroup = node({ cellName: 'cell', cellId: 7 });
    cellGroup.parent = layer;
    const cellCircle = node({});
    cellCircle.parent = cellGroup;
    const cellText = node({});
    cellText.parent = cellGroup;

    // клик по заливке и по подписи клетки — это клик по клетке
    expect(clickTarget(cellCircle)).toEqual({ kind: 'cell', cellId: 7 });
    expect(clickTarget(cellText)).toEqual({ kind: 'cell', cellId: 7 });

    // фишка стоит выше клетки, поэтому клик по ней выбирает фишку, а не клетку под ней
    const fighterGroup = node({ cellName: 'fighter', fighterId: 'pawn', ownerId: '0' });
    fighterGroup.parent = cellGroup;
    const fighterBody = node({});
    fighterBody.parent = fighterGroup;
    expect(clickTarget(fighterBody)).toEqual({ kind: 'fighter', fighterId: 'pawn', playerId: '0' });

    // клик мимо клетки (фон, соединители) ничего не выбирает
    expect(clickTarget(layer)).toBeNull();
    expect(clickTarget(undefined)).toBeNull();
    expect(clickTarget({})).toBeNull();
  });

  it('между секторами цветной клетки есть тонкие чёрные разделители', () => {
    const dividers = sectorDividers(['ice', 'desert'], 52);
    expect(dividers).toHaveLength(2);
    for (const divider of dividers) {
      expect(divider.stroke).toBe(STROKE.edgeColor);
      expect(divider.strokeWidth).toBe(STROKE.divider);
      expect(divider.strokeWidth).toBeLessThan(STROKE.edge);
      // линия идёт из центра к краю кружка
      const [x0, y0, x1, y1] = divider.points;
      expect([x0, y0]).toEqual([0, 0]);
      expect(Math.hypot(x1, y1)).toBeCloseTo(52, 6);
    }
    // два цвета — вертикальный диаметр: верх и низ
    expect(dividers.map(divider => Math.round(divider.points[3]))).toEqual([-52, 52]);
    expect(sectorDividers(['forest', 'water', 'lava'], 52)).toHaveLength(3);
    expect(sectorDividers(['forest'], 52)).toEqual([]);
  });
});

describe('геометрия доски: тени', () => {
  it('тени есть и у клеток, и у соединителей', () => {
    for (const shadow of [SHADOW.cell, SHADOW.edge]) {
      expect(shadow.shadowColor).toMatch(/rgba?\(/);
      expect(shadow.shadowBlur).toBeGreaterThan(0);
      expect(Math.abs(shadow.shadowOffsetY)).toBeGreaterThan(0);
    }
  });
});

describe('геометрия доски: фишка бойца', () => {
  it('фишка занимает большую часть клетки, поле портрета — внутри кромки', () => {
    const cell = 56;
    expect(tokenRadius(cell)).toBeCloseTo(cell * TOKEN.radius, 6);
    expect(tokenFaceRadius(cell)).toBeLessThan(tokenRadius(cell));
    expect(tokenFaceRadius(cell)).toBeCloseTo(tokenRadius(cell) * TOKEN.face, 6);
    expect(tokenRadius(cell)).toBeLessThan(cell);
    expect(tokenRadius(0)).toBe(8);
  });

  it('врезка аватара: узкий высокий портрет вписан целиком — корона и уши не срезаны', () => {
    const faceR = tokenFaceRadius(56);
    const picture = { naturalWidth: 512, naturalHeight: 512 };
    const narrow = avatarDrawBox(faceR, picture, { x: 58, y: 1, width: 396, height: 511 });
    // масштаб по большей стороне содержимого: по высоте оно ровно легло в поле портрета
    const scale = (faceR * 2) / 511;
    expect(narrow.width).toBeCloseTo(512 * scale, 6);
    expect(narrow.height).toBeCloseTo(512 * scale, 6);
    // центр содержимого совпал с центром поля
    expect(narrow.x).toBeCloseTo(-(58 + 396 / 2) * scale, 6);
    expect(narrow.y).toBeCloseTo(-(1 + 511 / 2) * scale, 6);
    // верх и низ портрета внутри поля, по ширине остаётся запас: ничего не срезано
    expect(511 * scale).toBeCloseTo(faceR * 2, 6);
    expect(396 * scale).toBeLessThan(faceR * 2);
  });

  it('врезка аватара: широкое содержимое вписано по ширине, а не срезано по краям', () => {
    const faceR = tokenFaceRadius(56);
    const picture = { naturalWidth: 512, naturalHeight: 512 };
    const wide = avatarDrawBox(faceR, picture, { x: 20, y: 40, width: 480, height: 300 });
    const scale = (faceR * 2) / 480;
    expect(480 * scale).toBeCloseTo(faceR * 2, 6);
    expect(300 * scale).toBeLessThan(faceR * 2);
    expect(wide.height).toBeCloseTo(512 * scale, 6);
  });

  it('врезка аватара: без границ содержимого портрет просто занимает поле портрета', () => {
    const faceR = tokenFaceRadius(56);
    const plain = { x: -faceR, y: -faceR, width: faceR * 2, height: faceR * 2 };
    expect(avatarDrawBox(faceR, null, null)).toEqual(plain);
    expect(avatarDrawBox(faceR, { naturalWidth: 512, naturalHeight: 512 }, null)).toEqual(plain);
    expect(
      avatarDrawBox(
        faceR,
        { naturalWidth: 512, naturalHeight: 512 },
        { x: 0, y: 0, width: 0, height: 0 },
      ),
    ).toEqual(plain);
  });

  it('оттенки цвета героя: светлее к белому, темнее к чёрному', () => {
    expect(shadeColor('#EA580C', 0)).toBe('#ea580c');
    expect(shadeColor('#EA580C', 1)).toBe('#ffffff');
    expect(shadeColor('#EA580C', -1)).toBe('#000000');
    const light = shadeColor('#3B82F6', 0.42);
    const deep = shadeColor('#3B82F6', -0.32);
    expect(light).toMatch(/^#[0-9a-f]{6}$/);
    expect(deep).toMatch(/^#[0-9a-f]{6}$/);
    expect(colorLuminance(light)).toBeGreaterThan(colorLuminance('#3B82F6'));
    expect(colorLuminance(deep)).toBeLessThan(colorLuminance('#3B82F6'));
    expect(shadeColor('не цвет', 0.3)).toBe('не цвет');
    expect(shadeColor(undefined, 0.3)).toBe(undefined);
  });

  it('буква-заглушка контрастна цвету фишки', () => {
    expect(tokenInk('#EDC9AF')).toBe('#111827');
    expect(tokenInk('#059669')).toBe('#FFFFFF');
    expect(tokenInk('#111827')).toBe('#FFFFFF');
  });
});
