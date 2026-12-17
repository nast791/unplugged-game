import { describe, expect, it } from 'vitest';
import { deathAreaOf, featureNames, featuresOf } from '../../../bot/play/value.js';
import { createState } from '../../fixtures/state.js';

/**
 * Признаки листа про поле: родная земля, чужой боец в моей зоне, близость к врагу и сброс.
 * Раньше модель их не видела вовсе (`bot/play/value.js`): 15 базовых признаков считали здоровье,
 * карты и ресурс, а геометрия и земли в оценку не входили. Здесь стережётся смысл каждого признака.
 */
const lineMap = {
  id: 'leaf',
  name: 'Leaf',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'desert' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2], terrain: 'lava' },
  ],
};

const index = name => featureNames.indexOf(name);
const feature = (state, viewerId, name) => featuresOf(state, viewerId)[index(name)];

/** Анубис на пустыне (1), Ифрит на лаве (3): у каждого своя родная земля из правил его карт. */
const stateOf = () => {
  const state = createState({ map: lineMap });
  state.players[0].heroId = 'anubis';
  state.players[1].heroId = 'ifrit';
  const alpha = state.players[0].fighters.find(fighter => fighter.type === 'hero');
  const beta = state.players[1].fighters.find(fighter => fighter.type === 'hero');
  alpha.currentPosition = 1;
  beta.currentPosition = 3;
  return { state, alpha, beta };
};

describe('признаки листа про поле', () => {
  it('бойцы на родной земли дают перевес, а вне её — нет', () => {
    const { state, alpha } = stateOf();
    // оба на своей земле: пустыня у Анубиса, лава у Ифрита — перевеса нет
    expect(feature(state, '0', 'terrainStand')).toBeCloseTo(0);

    // Анубис ушёл с пустыни на лёд, Ифрит остался на лаве — перевес у противника
    alpha.currentPosition = 2;
    expect(feature(state, '0', 'terrainStand')).toBeCloseTo(-0.5);
    expect(feature(state, '1', 'terrainStand')).toBeCloseTo(0.5);
  });

  it('чужой боец на моей земли отнимает контроль над полем', () => {
    const { state, alpha, beta } = stateOf();
    // Ифрит занял пустыню — землю Анубиса, а сам Анубис ушёл на лёд
    alpha.currentPosition = 2;
    beta.currentPosition = 1;
    expect(feature(state, '0', 'terrainFoe')).toBeCloseTo(-0.5);
    expect(feature(state, '1', 'terrainFoe')).toBeCloseTo(0);
  });

  it('близость к врагу растёт по мере сближения героев', () => {
    const { state, beta } = stateOf();
    const far = feature(state, '0', 'distance');
    beta.currentPosition = 2;
    const near = feature(state, '0', 'distance');
    expect(far).toBeCloseTo(0.6); // два шага по линиям поля
    expect(near).toBeCloseTo(0.8); // один шаг
  });

  it('сброс считается вторым запасом карт', () => {
    const { state } = stateOf();
    const before = feature(state, '0', 'discard');
    state.players[0].discard = { visibility: [], cards: [{ id: 'gone', title: 'Gone', bonus: 1 }] };
    expect(feature(state, '0', 'discard')).toBeGreaterThan(before);
  });

  it('ступени ресурса видят расстояние до следующего порога карт', () => {
    const { state } = stateOf();
    state.players[0].heroId = 'snow-queen';
    const shards = count =>
      (state.players[0].discard = {
        visibility: [],
        cards: Array.from({ length: count }, (_, index) => ({
          id: `shard_${index}`,
          title: 'Осколок',
          tags: ['shard'],
        })),
      });

    // ступени Снежной королевы — 2/3/4/5/6: до первой два осколка
    shards(0);
    expect(feature(state, '0', 'resourceShare')).toBeCloseTo(0);
    expect(feature(state, '0', 'resourceStep')).toBeCloseTo(2 / 6);

    // два собраны — до ступени остался один осколок
    shards(2);
    expect(feature(state, '0', 'resourceStep')).toBeCloseTo(1 / 6);
    expect(feature(state, '0', 'resourceShare')).toBeCloseTo(2 / 6);

    // четыре собраны — следующая ступень снова в одном осколке
    shards(4);
    expect(feature(state, '0', 'resourceStep')).toBeCloseTo(1 / 6);
    expect(feature(state, '0', 'resourceShare')).toBeCloseTo(4 / 6);

    // верхняя ступень взята — идти некуда
    shards(6);
    expect(feature(state, '0', 'resourceStep')).toBeCloseTo(0);
    expect(feature(state, '0', 'resourceShare')).toBeCloseTo(1);
  });
});

/**
 * Сроки и важность помощника (§74, «осталось»): временная земля живёт до конца хода, статус — до
 * ближайшего конца хода или до конца хода владельца, а важный помощник (Амат, вороны, Тото) не равен
 * обычному телу. Раньше лист ничего из этого не различал.
 */
describe('признаки листа про сроки и важность помощника', () => {
  it('временная земля считается отдельно от постоянной', () => {
    const { state } = stateOf();
    // оба на своей постоянной земле: перевеса нет, временной земли тоже
    expect(feature(state, '0', 'tempTerrain')).toBeCloseTo(0);
    expect(feature(state, '0', 'terrainStand')).toBeCloseTo(0);

    // на клетку Анубиса положили временный песок (карта «до конца хода»)
    state.map = {
      ...state.map,
      nodes: state.map.nodes.map(node =>
        node.id === 1 ? { ...node, extraTerrain: ['desert'], extraTerrainBy: '0' } : node,
      ),
    };
    expect(feature(state, '0', 'tempTerrain')).toBeCloseTo(0.5);
    // чужая временная земля — отдельный признак, у меня она ноль
    expect(feature(state, '0', 'foeTempTerrain')).toBeCloseTo(0);
  });

  it('статусы делятся по сроку: до ближайшего конца хода и до конца хода владельца', () => {
    const { state, beta } = stateOf();
    // заморожен враг: у него короткий срок — значит «минус» у него (признаки считаются «я минус они»)
    beta.statuses = { frozen: { until: 'turnEnd' } };
    expect(feature(state, '0', 'statusShort')).toBeCloseTo(-0.5);
    expect(feature(state, '0', 'statusLong')).toBeCloseTo(0);

    beta.statuses = { frozen: { until: 'ownerTurnEnd' } };
    expect(feature(state, '0', 'statusShort')).toBeCloseTo(0);
    expect(feature(state, '0', 'statusLong')).toBeCloseTo(-0.5);
    // «заморожен» остаётся общей суммой: срок — уточнение, а не замена
    expect(feature(state, '0', 'frozen')).toBeCloseTo(-0.5);

    beta.statuses = { frozen: { until: 'ownerNextTurnEnd', atTurn: 1 } };
    expect(feature(state, '0', 'statusShort')).toBeCloseTo(0);
    expect(feature(state, '0', 'statusLong')).toBeCloseTo(-0.5);
  });

  it('важный помощник весит в листе отдельно от обычного тела', () => {
    const { state } = stateOf();
    // у Анубиса Амат важна (8 hp, на ней пелена)
    state.players[0].fighters.push({
      id: 'amat',
      name: 'Амат',
      type: 'assistant',
      group: 'amat',
      currentHp: 6,
      currentPosition: 2,
    });
    expect(feature(state, '1', 'keyBodies')).toBeCloseTo(-0.5); // глазами Ифрита это чужой важный
    expect(feature(state, '0', 'keyBodies')).toBeCloseTo(0.5);

    // у Медузы гарпия — обычный рой, важной не считается
    state.players[1].fighters.push({
      id: 'harpy',
      name: 'Гарпия',
      type: 'assistant',
      group: 'harpies',
      currentHp: 1,
      currentPosition: 2,
    });
    state.players[1].heroId = 'medusa';
    expect(feature(state, '0', 'keyBodies')).toBeCloseTo(0.5);
  });
});

/**
 * Срок временной стихии и возврат после гибели. Временную землю снимает конец хода того, кто её
 * поставил (`shared/actions/terrain.js`), поэтому одна и та же добавка значит разное: поставленная в
 * этот ход — «на один ход», поставленная раньше — уже позиция на следующий ход. У Евы лист не видел,
 * сколько жизней осталось и где ей выгодно умирать (область возврата).
 */
describe('признаки листа про срок добавки и возврат после гибели', () => {
  const temporary = (state, cell, owner) => {
    state.map = {
      ...state.map,
      nodes: state.map.nodes.map(node =>
        node.id === cell
          ? { ...node, extraTerrain: ['desert'], ...(owner == null ? {} : { extraTerrainBy: owner }) }
          : node,
      ),
    };
  };

  it('добавка, поставленная в этот ход, гаснет; поставленная раньше — переживёт конец хода', () => {
    const { state } = stateOf();
    state.turn = { ...state.turn, playerId: '0' };
    // Анубис на пустыне, добавку поставил тот, чей ход идёт: она гаснет на ближайшем конце хода
    temporary(state, 1, '0');
    expect(feature(state, '0', 'tempTerrain')).toBeCloseTo(0.5);
    expect(feature(state, '0', 'tempTerrainKept')).toBeCloseTo(0);

    // та же добавка, но поставленная не сейчас: конец этого хода её не снимает
    const kept = stateOf();
    kept.state.turn = { ...kept.state.turn, playerId: '0' };
    temporary(kept.state, 1, '1');
    expect(feature(kept.state, '0', 'tempTerrain')).toBeCloseTo(0);
    expect(feature(kept.state, '0', 'tempTerrainKept')).toBeCloseTo(0.5);
    // с чужой стороны это та же добавка, и она тоже «переживёт ход»: у Ифрита она в `foeTempTerrainKept`
    expect(feature(kept.state, '1', 'foeTempTerrain')).toBeCloseTo(0);
    expect(feature(kept.state, '1', 'foeTempTerrainKept')).toBeCloseTo(-0.5);
  });

  it('область возврата: функция осталась для политики, но в листе её нет', () => {
    // линия пустыни 1—2—3—4: Ева на 1, враг на 4 с дальностью 1 — клетка 3 под ударом, 2 свободна
    const map = {
      id: 'eva-area',
      nodes: [
        { id: 1, neighbors: [2], terrain: 'desert' },
        { id: 2, neighbors: [1, 3], terrain: 'desert' },
        { id: 3, neighbors: [2, 4], terrain: 'desert' },
        { id: 4, neighbors: [3], terrain: 'desert' },
      ],
    };
    const state = createState({ map });
    state.players[0].heroId = 'eva';
    state.players[0].fighters = [
      state.players[0].fighters.find(fighter => fighter.type === 'hero'),
    ];
    state.players[0].fighters[0].currentPosition = 1;
    state.players[1].fighters = [state.players[1].fighters.find(f => f.type === 'hero')];
    state.players[1].fighters[0].currentPosition = 4;
    state.players[1].fighters[0].attackRange = 1;

    // в признаках листа её нет: как признак она дважды выучилась в минус (§86)
    expect(featureNames).not.toContain('deathArea');
    expect(featureNames).not.toContain('livesLeft');
    expect(featureNames).not.toContain('junction');

    // сама функция живёт для политики: без жетона возврата умирать некуда — ноль
    expect(deathAreaOf(state, state.players[0])).toBe(0);
    state.players[0].items = [{ id: 'life', group: 'life', state: 'active', count: 1 }];
    // свободна только клетка 2 (3 и 4 под ударом, 1 занята) — из шести это 1/6
    expect(deathAreaOf(state, state.players[0])).toBeCloseTo(1 / 6);
  });
});
