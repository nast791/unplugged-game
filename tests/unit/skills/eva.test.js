import { describe, expect, it } from 'vitest';
import { SET_HEALTH } from '#shared/actions/health.js';
import { isMoment } from '#shared/constants/moments.js';
import { promotePendingTargeting } from '#shared/helpers/targeting.js';
import { runAction, runUi } from '#shared/publicApi.js';
import eva from '../../../server/content/heroes/eva/index.js';
import { createState, player } from '../../fixtures/state.js';

/**
 * Линия 8—11: 8 вода, 9 и 10 пустыня (область Евы), 11 лес. Ева гибнет на 9 — вернуться она может
 * только в пустыню: 9 и 10, если они свободны. Бета стоит в лесу, чтобы не занимать область возврата.
 */
const terrainMap = terrains => ({
  id: 'eva-map',
  name: 'Eva',
  nodes: terrains.map((terrain, index) => ({
    id: 8 + index,
    terrain,
    x: index,
    y: 0,
    neighbors: [8 + index - 1, 8 + index + 1].filter(id => id >= 8 && id < 8 + terrains.length),
  })),
});

/** Партия, где за игрока «0» играет Ева: её пак, её умение и один жетон жизни. */
const evaState = ({ terrains = ['water', 'desert', 'desert', 'forest'], cell = 9 } = {}) => {
  const state = createState({ map: terrainMap(terrains) });
  const me = player(state, '0');
  me.skill = structuredClone(eva.skill);
  me.fighters = [
    {
      id: 'eva',
      name: 'Ева',
      type: 'hero',
      move: eva.heroes[0].move,
      attackRange: eva.heroes[0].attackRange,
      currentHp: eva.heroes[0].hp,
      startHp: eva.heroes[0].hp,
      currentPosition: cell,
    },
  ];
  // один жетон жизни, как в паке: активен — возврат доступен, потрачен — гаснет серым
  me.items = [
    { ...structuredClone(eva.items[0]), id: 'life_1', group: 'life', copies: 1, state: 'active' },
  ];
  // бета — в лесу: её клетка не попадает в область возврата и не мешает выбору
  player(state, '1').fighters[0].currentPosition = 11;
  return state;
};

/** Состояние жетона: `active` — возврат ещё доступен, `inactive` — потрачен. */
const token = state => player(state, '0').items.find(item => item.group === 'life')?.state;

const evaFighter = state => player(state, '0').fighters.find(entry => entry.id === 'eva');

const lostIds = state => (player(state, '0').lost ?? []).map(entry => entry.id);

/**
 * Гибель и конец действия: умение открывает окно отложенно (`defer: 'actionEnd'`), поэтому окно
 * являет `promotePendingTargeting` — его зовёт сам `runAction` на выходе действия.
 */
const kill = state => {
  SET_HEALTH(state, { fighterId: 'eva', delta: -20, playerId: '1' });
  return promotePendingTargeting(state);
};

describe('способность Евы (Девять жизней)', () => {
  it('контент использует только известные моменты', () => {
    for (const rule of eva.skill.rules) {
      expect(isMoment(rule.moment)).toBe(true);
    }
  });

  it('умение описано по паспорту: гибель и возврат, два правила', () => {
    expect(eva.skill.type).toBe('skill');
    expect(eva.skill.fighter).toBe('eva');
    expect(eva.skill.title).toBe('Девять жизней');
    expect(eva.skill.text).toContain('ПОСЛЕ БИТВЫ');
    expect(eva.skill.text).toContain('жетон жизни');
    expect(eva.skill.text).toContain('9 жизнями');
    expect(eva.skill.rules.map(rule => rule.moment)).toEqual(['lost', 'picked']);
    // одиночка по паспорту: помощников нет, есть один жетон жизни
    expect(eva.heroes[0]).toMatchObject({ id: 'eva', hp: 9, move: 3, attackRange: 1 });
    expect(eva.assistants).toEqual([]);
    expect(eva.items[0]).toMatchObject({ id: 'life', count: 1, state: 'active' });
    expect(eva.items[0].states.map(entry => entry.id)).toEqual(['active', 'inactive']);
  });

  it('гибель с активным жетоном открывает окно клетки в области гибели, жетон ещё цел', () => {
    const state = evaState();

    kill(state);

    expect(state.targeting?.source).toBe('eva_skill');
    expect(state.targeting?.kind).toBe('cells');
    expect(state.targeting.required).toBe(true);
    expect(state.targeting.candidates.map(entry => entry.cellId)).toEqual(['9', '10']);
    // жетон уходит вместе с возвратом, а не при гибели: некуда встать — платить не за что
    expect(token(state)).toBe('active');
    expect(lostIds(state)).toContain('eva');
    // окно открыто — партия не объявлена законченной, пока Ева не ответила
    expect(state.hook).toBe('turn');
  });

  it('окно возврата подсвечивает клетки области и ждёт ответа игрока', () => {
    const state = evaState();
    kill(state);

    const ui = runUi(state, '0');
    expect(ui.phase).toBe('choose');
    expect(ui.highlightedCellIds).toEqual(['9', '10']);
    // сверху — текст умения: он и говорит, куда возвращаться
    expect(ui.hint).toContain('свободную клетку той же области');
  });

  it('выбранная клетка возвращает Еву с 9 жизнями и тратит жетон', () => {
    const state = evaState();
    kill(state);

    const after = runAction(state, { type: 'PICK', kind: 'cell', id: '10', playerId: '0' });

    // «с 9 жизнями» — вторая жизнь, а не возврат с тем здоровьем, что было
    expect(evaFighter(after)).toMatchObject({ currentHp: 9, currentPosition: '10' });
    expect(lostIds(after)).not.toContain('eva');
    expect(token(after)).toBe('inactive');
    expect(after.targeting).toBeFalsy();
  });

  it('клетка чужой области не принимается: возврат только в те же земли', () => {
    const state = evaState();
    kill(state);

    expect(() =>
      runAction(state, { type: 'PICK', kind: 'cell', id: '8', playerId: '0' }),
    ).toThrow(/не среди кандидатов/);
    expect(evaFighter(state)).toBeUndefined();
  });

  it('гибель в битве: окно ждёт конца боя, а не открывается посреди удара', () => {
    const state = evaState();
    state.combat = { stage: 'resolve', attackerPlayerId: '1', defenderPlayerId: '0' };

    kill(state);

    expect(state.targeting).toBeFalsy();
    expect(state.pendingTargeting).toHaveLength(1);
    // партия не закончена: по отложенному окну Ева ещё может вернуться
    expect(state.hook).toBe('turn');

    state.combat = null;
    promotePendingTargeting(state);

    expect(state.targeting?.source).toBe('eva_skill');
    expect(state.targeting.candidates.map(entry => entry.cellId)).toEqual(['9', '10']);
    expect(state.pendingTargeting).toBeUndefined();
  });

  it('жетон уже потрачен: окна нет, Ева окончательно повержена и партия завершена', () => {
    const state = evaState();
    player(state, '0').items.find(item => item.group === 'life').state = 'inactive';

    kill(state);

    expect(state.targeting).toBeFalsy();
    expect(token(state)).toBe('inactive');
    expect(lostIds(state)).toContain('eva');
    expect(state.hook).toBe('gameEnd');
  });
});
