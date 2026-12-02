import { describe, expect, it } from 'vitest';
import { SET_HEALTH } from '#shared/actions/health.js';
import { SET_TARGETING } from '#shared/actions/targeting.js';
import { runAction, runFact, runUi } from '#shared/core.js';
import { rules } from '#shared/constants/rules.js';
import { promotePendingTargeting } from '#shared/helpers/targeting.js';
import { runSkillMoment } from '#shared/skills/run.js';
import eva from '../../../server/content/heroes/eva/index.js';
import { createState, player } from '../../fixtures/state.js';

/**
 * «Девять жизней» Евы: гибель открывает окно возврата, а возврат ограничен **областью клетки гибели**.
 * Движок отдаёт клетку гибели фактом `DEATH` (поле `cellId` служебного `_death`), а `CELLS { areaOfCell }`
 * переводит её в список свободных клеток тех же земель. Клетку выбирает владелец, поэтому возврат идёт
 * окном, а не сразу; пока окно открыто, партия не завершается (иначе итог объявили бы до ответа игрока).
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
const evaState = ({ terrains = ['water', 'desert', 'water', 'forest'], evaCell = 9 } = {}) => {
  const state = createState({ map: terrainMap(terrains) });
  const me = player(state, '0');
  me.skill = structuredClone(eva.skill);
  me.fighters = [
    {
      id: 'eva',
      name: 'Ева (Евлентий)',
      type: 'hero',
      group: null,
      move: eva.heroes[0].move,
      attackRange: eva.heroes[0].attackRange,
      currentHp: eva.heroes[0].hp,
      startHp: eva.heroes[0].hp,
      currentPosition: evaCell,
    },
  ];
  // один жетон жизни, как в паке: активен — возврат доступен, потрачен — гаснет серым
  me.items = [
    { ...structuredClone(eva.items[0]), id: 'life_1', group: 'life', copies: 1, state: 'active' },
  ];
  return state;
};

/** Состояние жетона: `active` — возврат ещё доступен, `inactive` — потрачен. */
const token = state => player(state, '0').items.find(item => item.group === 'life')?.state;

const evaFighter = state => player(state, '0').fighters.find(entry => entry.id === 'eva');

const lostIds = state => (player(state, '0').lost ?? []).map(entry => entry.id);

/** Гибель и конец действия: отложенное окно открывает `promotePendingTargeting` — его зовёт сам `runAction`. */
const kill = state => {
  SET_HEALTH(state, { fighterId: 'eva', delta: -20, playerId: '1' });
  return promotePendingTargeting(state);
};

const cellsFact = (state, params) => runFact(state, 'CELLS', params, { playerId: '0' });

describe('CELLS { areaOfCell } — клетки области указанной клетки', () => {
  it('принимает id клетки и оставляет только её земли', () => {
    const state = evaState();

    // `free: false` — проверяем сам фильтр областей: Ева стоит на 9, бета на 10
    // 9 — пустыня, других пустынь на карте нет
    expect(cellsFact(state, { areaOfCell: '9', free: false })).toEqual({ ok: true, value: ['9'] });
    // 8 — вода: в её области обе водные клетки, 8 и 10
    expect(cellsFact(state, { areaOfCell: '8', free: false }).value).toEqual(['8', '10']);
    // по умолчанию занятые клетки не отдаются: 10 держит бета, 8 свободна
    expect(cellsFact(state, { areaOfCell: '8' }).value).toEqual(['8']);
  });

  it('принимает объект факта с cellId — так его отдаёт DEATH', () => {
    const state = evaState();

    expect(cellsFact(state, { areaOfCell: [{ cellId: '9' }], free: false }).value).toEqual(['9']);
  });

  it('пустая или неизвестная клетка не даёт кандидатов', () => {
    const state = evaState();

    expect(cellsFact(state, { areaOfCell: 'нет-такой' })).toEqual({ ok: false, value: [] });
    expect(cellsFact(state, { areaOfCell: [] })).toEqual({ ok: false, value: [] });
  });
});

describe('«Девять жизней»: гибель и возврат', () => {
  it('гибель открывает окно возврата в области гибели, жетон тратится вместе с возвратом', () => {
    const state = evaState();

    kill(state);

    expect(state.targeting?.kind).toBe('cells');
    expect(state.targeting.candidates.map(entry => entry.cellId)).toEqual(['9']);
    expect(state.targeting.required).toBe(true);
    // жетон уходит не при гибели, а вместе с возвратом: если возвращаться некуда, платить не за что
    expect(token(state)).toBe('active');
    // окно открыто — итог партии не объявлен: игрок ещё не выбрал клетку
    expect(state.hook).toBe('turn');
    // `_death` — транзиент прогона правил
    expect('_death' in state).toBe(false);
  });

  it('отмеченная клетка возвращает Еву на поле с полным здоровьем и тратит жетон', () => {
    const state = evaState();
    kill(state);

    SET_TARGETING(state, { op: 'pick', playerId: '0', cellId: '9' });
    runSkillMoment(state, '0', 'picked');

    // решение владельца: возврат «с 9 жизнями», а не с 1 — вторая жизнь, а не ещё одно хрупкое тело
    expect(evaFighter(state)?.currentHp).toBe(9);
    expect(evaFighter(state)?.currentPosition).toBe('9');
    expect(lostIds(state)).not.toContain('eva');
    expect(token(state)).toBe('inactive');
  });

  it('возврат снимает статусы, которые висели на Еве в момент гибели', () => {
    const state = evaState();
    player(state, '0').fighters[0].statuses = {
      blinded: { until: 'sourceTurnEnd', by: '1', atTurn: 1 },
    };

    kill(state);
    SET_TARGETING(state, { op: 'pick', playerId: '0', cellId: '9' });
    runSkillMoment(state, '0', 'picked');

    expect(evaFighter(state)?.statuses).toBeUndefined();
  });

  it('клетку гибели заняли, пока шло действие: окно открывается по свободным клеткам области', () => {
    // пустыня — клетки 8 и 9: после гибели на 9 в области есть куда вернуться, кроме самой 9
    const state = evaState({ terrains: ['desert', 'desert', 'water', 'forest'], evaCell: 9 });
    kill(state);

    expect(state.targeting.candidates.map(entry => entry.cellId)).toEqual(['8', '9']);

    // окно вернули в очередь и заняли клетку гибели чужой фигурой (так бывает: убийца шагает в неё)
    const beta = player(state, '1').fighters[0];
    beta.currentPosition = 9;
    delete state.targeting;
    state.pendingTargeting = [
      {
        playerId: '0',
        kind: 'cells',
        count: 1,
        required: true,
        candidates: [{ cellId: '9' }],
        refresh: { fact: 'CELLS', params: { areaOfCell: '9' } },
        picked: null,
      },
    ];
    promotePendingTargeting(state);

    // занятая клетка из списка ушла: выбирать можно только свободную
    expect(state.targeting.candidates.map(entry => entry.cellId)).toEqual(['8']);
  });

  it('возвращаться некуда: окно не открывается и жетон не потрачен', () => {
    // пустыня одна клетка (9), и её занял чужой боец, пока шло действие
    const state = evaState();
    kill(state);
    expect(state.targeting).toBeTruthy();

    const beta = player(state, '1').fighters[0];
    beta.currentPosition = 9;
    delete state.targeting;
    state.pendingTargeting = [
      {
        playerId: '0',
        kind: 'cells',
        count: 1,
        required: true,
        candidates: [{ cellId: '9' }],
        refresh: { fact: 'CELLS', params: { areaOfCell: '9' } },
        picked: null,
      },
    ];
    promotePendingTargeting(state);

    expect(state.targeting).toBeFalsy();
    expect(state.pendingTargeting).toBeUndefined();
    expect(token(state)).toBe('active');
    expect(lostIds(state)).toContain('eva');
  });

  it('смерть на клетке с двумя землями открывает обе области', () => {
    const state = evaState({
      terrains: ['water', ['desert', 'forest'], 'water', 'forest'],
      evaCell: 9,
    });

    kill(state);

    // 9 — стык пустыни и леса: свободные клетки обеих земель — сама 9 и 11 (10 занят бетой)
    expect(state.targeting.candidates.map(entry => entry.cellId)).toEqual(['9', '11']);
  });

  it('гибель в битве: окно возврата ждёт конца действия, а не открывается посреди боя', () => {
    const state = evaState();
    // идёт бой: возврат откладывается до его конца
    state.combat = { stage: 'resolve', attackerPlayerId: '1', defenderPlayerId: '0' };

    kill(state);

    expect(state.targeting).toBeFalsy();
    expect(state.pendingTargeting).toHaveLength(1);
    // партия не объявлена законченной: по отложенному окну Ева ещё может вернуться
    expect(state.hook).toBe('turn');

    // бой закрыли — окно открывается само
    state.combat = null;
    promotePendingTargeting(state);

    expect(state.targeting?.kind).toBe('cells');
    expect(state.targeting.candidates.map(entry => entry.cellId)).toEqual(['9']);
    expect(state.pendingTargeting).toBeUndefined();
  });

  it('окно возврата всегда встаёт в очередь: поверх чужого окна его не открывают', () => {
    const state = evaState();
    // чужое окно уже открыто (свойство карты противника добило Еву правилом `picked`)
    SET_TARGETING(state, {
      op: 'open',
      playerId: '1',
      kind: 'fighters',
      candidates: ['beta'],
      required: true,
    });

    kill(state);

    // второе окно поверх первого не открывается: возврат ждёт своей очереди
    expect(state.targeting.playerId).toBe('1');
    expect(state.pendingTargeting).toHaveLength(1);

    SET_TARGETING(state, { op: 'close', playerId: '1' });
    promotePendingTargeting(state);

    expect(state.targeting?.playerId).toBe('0');
    expect(state.targeting.candidates.map(entry => entry.cellId)).toEqual(['9']);
  });

  it('окно возврата отвечает не в свой ход: фаза choose, колода и рука закрыты', () => {
    const state = evaState();
    state.turn.playerId = '1';

    kill(state);

    const ui = runUi(state, '0');
    expect(ui.phase).toBe('choose');
    expect(ui.highlightedCellIds).toEqual(['9']);
    // объявлять действия в чужой ход нельзя: ни колоды, ни руки
    expect(ui.deck.clickable).toBe(false);
    expect(ui.playableCardIds).toEqual([]);
    expect(ui.disabledCardIds).toEqual([]);
    expect(() => runAction(state, { type: 'PICK', kind: 'deck', playerId: '0' })).toThrow(
      /только выбор цели открытого окна/,
    );

    // а выбор клетки принимается и возвращает Еву на поле
    const next = runAction(state, { type: 'PICK', kind: 'cell', id: '9', playerId: '0' });
    expect(evaFighter(next)?.currentHp).toBe(9);
    expect(next.targeting).toBeFalsy();
  });

  it('ответ в чужой ход передаёт ход владельцу окна: партия не стоит после возврата', () => {
    const state = evaState();
    // ход у противника, а его действия кончились: окно возврата держит ход до ответа Евы
    state.turn.playerId = '1';
    state.turn.actionsLeft = 0;
    kill(state);

    const next = runAction(state, { type: 'PICK', kind: 'cell', id: '9', playerId: '0' });

    expect(evaFighter(next)?.currentHp).toBe(9);
    expect(next.targeting).toBeFalsy();
    // следующее действие движка передаёт ход дальше: Ева возвращается и снова ходит
    expect(next.turn.playerId).toBe('0');
    expect(next.turn.actionsLeft).toBe(rules.actionsPerTurn);
  });

  it('жетон ушёл, пока окно ждало: возврата нет, но и падения нет', () => {
    const state = evaState();
    kill(state);
    // жетоны потратила карта в той же битве: платить за возврат нечем
    for (const item of player(state, '0').items) {
      if (item.group === 'life') item.state = 'inactive';
    }

    SET_TARGETING(state, { op: 'pick', playerId: '0', cellId: '9' });
    expect(() => runSkillMoment(state, '0', 'picked')).not.toThrow();

    expect(evaFighter(state)).toBeUndefined();
    expect(lostIds(state)).toContain('eva');
  });

  it('жетон уже потрачен: окно не открывается, и партия завершается', () => {
    const state = evaState();
    player(state, '0').items.find(item => item.group === 'life').state = 'inactive';

    kill(state);

    expect(state.targeting).toBeFalsy();
    expect(token(state)).toBe('inactive');
    expect(state.hook).toBe('gameEnd');
  });
});
