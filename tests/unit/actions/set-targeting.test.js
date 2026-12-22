import { describe, expect, it } from 'vitest';
import { SET_TARGETING } from '#shared/actions/targeting.js';
import { createState } from '../../fixtures/state.js';

/**
 * SET_TARGETING — окно выбора цели: бойцы, клетки или варианты свойства. Движок открывает окно с
 * кандидатами, игрок отмечает, эффект применяет тот, кто окно открыл. Признаки окна (`auto`, `manual`,
 * `toggle`, `required`, `count`) — это то, как игрок отвечает: отметкой, кнопкой или вообще без клика.
 */
describe('SET_TARGETING', () => {
  const opened = () =>
    SET_TARGETING(createState(), {
      op: 'open',
      playerId: '0',
      source: 'skill',
      candidates: [{ fighterId: 'beta', playerId: '1', name: 'Beta', position: 10 }],
    });

  it('open нормализует кандидатов и пишет источник', () => {
    const state = opened();
    expect(state.targeting).toEqual({
      playerId: '0',
      source: 'skill',
      required: false,
      auto: false,
      kind: 'fighters',
      count: 1,
      candidates: [{ fighterId: 'beta', playerId: '1', name: 'Beta', position: 10 }],
      picked: null,
    });
  });

  it('open с auto: true помечает окно «без выбора» (движок отметит единственного кандидата)', () => {
    const state = SET_TARGETING(createState(), {
      op: 'open',
      playerId: '0',
      source: 'skill',
      candidates: [{ fighterId: 'beta' }],
      auto: true,
    });

    expect(state.targeting.auto).toBe(true);
    expect(state.targeting.required).toBe(false);
  });

  it('open с moverFighterId запоминает, кого двигает окно клеток (список — первый id)', () => {
    const state = SET_TARGETING(createState(), {
      op: 'open',
      playerId: '0',
      kind: 'cells',
      candidates: ['9'],
      moverFighterId: ['amat'],
    });

    expect(state.targeting.moverFighterId).toBe('amat');
  });

  it('open с toggle: true — окно-переключатель: повторный клик снимает отметку', () => {
    const state = SET_TARGETING(createState(), {
      op: 'open',
      playerId: '0',
      candidates: ['beta', 'gamma'],
      toggle: true,
    });

    expect(state.targeting.toggle).toBe(true);
    SET_TARGETING(state, { op: 'pick', playerId: '0', fighterId: 'beta' });
    expect(state.targeting.picked).toBe('beta');

    SET_TARGETING(state, { op: 'pick', playerId: '0', fighterId: 'beta' });
    expect(state.targeting.picked).toBeNull();
  });

  it('toggle на несколько целей снимает отметку, даже когда набор уже полон', () => {
    const state = SET_TARGETING(createState(), {
      op: 'open',
      playerId: '0',
      candidates: ['beta', 'gamma'],
      count: 2,
      toggle: true,
    });

    SET_TARGETING(state, { op: 'pick', playerId: '0', fighterId: 'beta' });
    SET_TARGETING(state, { op: 'pick', playerId: '0', fighterId: 'gamma' });
    expect(state.targeting).toMatchObject({ picked: ['beta', 'gamma'], complete: true });

    SET_TARGETING(state, { op: 'pick', playerId: '0', fighterId: 'beta' });
    expect(state.targeting).toMatchObject({ picked: ['gamma'], complete: false });
  });

  it('open с kind cells: кандидаты — клетки, выбор по клетке', () => {
    const state = SET_TARGETING(createState(), {
      op: 'open',
      playerId: '0',
      kind: 'cells',
      candidates: ['9', { cellId: 10 }],
      count: 1,
    });

    expect(state.targeting.kind).toBe('cells');
    expect(state.targeting.candidates).toEqual([{ cellId: '9' }, { cellId: '10' }]);
    // без moverFighterId окно прежнее: доске нечего подсвечивать, кроме клеток
    expect(state.targeting.moverFighterId).toBeUndefined();

    const picked = SET_TARGETING(state, {
      op: 'pick',
      playerId: '0',
      cellId: '10',
    });
    expect(picked.targeting.picked).toBe('10');

    expect(() => SET_TARGETING(state, { op: 'pick', playerId: '0', cellId: '1' })).toThrow(
      /не среди кандидатов/,
    );
  });

  it('count: по умолчанию одна цель, несколько целей окно принимает, невозможный счёт — нет', () => {
    const one = SET_TARGETING(createState(), {
      op: 'open',
      playerId: '0',
      candidates: ['beta'],
      count: 1,
    });
    expect(one.targeting.count).toBe(1);
    // у окна на одну цель признака «набор собран» нет: отметка и есть завершение
    expect('complete' in one.targeting).toBe(false);

    const two = SET_TARGETING(createState(), {
      op: 'open',
      playerId: '0',
      candidates: ['beta', 'gamma'],
      count: 2,
    });
    expect(two.targeting).toMatchObject({ count: 2, picked: null, complete: false });

    // `max` — тот же счёт, что `count`
    expect(
      SET_TARGETING(createState(), {
        op: 'open',
        playerId: '0',
        candidates: ['beta', 'gamma'],
        max: 2,
      }).targeting.count,
    ).toBe(2);

    // целей больше, чем кандидатов: у обязательного окна не было бы выхода
    expect(() =>
      SET_TARGETING(createState(), {
        op: 'open',
        playerId: '0',
        candidates: ['beta'],
        count: 2,
      }),
    ).toThrow(/доступных кандидатов/);

    expect(() =>
      SET_TARGETING(createState(), {
        op: 'open',
        playerId: '0',
        candidates: ['beta', 'gamma'],
        count: 0,
      }),
    ).toThrow(/число целей не меньше 1/);
  });

  it('окно на несколько целей собирает список отметок: дубль и перебор отклоняются', () => {
    const state = SET_TARGETING(createState(), {
      op: 'open',
      playerId: '0',
      candidates: ['beta', 'gamma', 'delta'],
      count: 2,
      required: true,
    });

    SET_TARGETING(state, { op: 'pick', playerId: '0', fighterId: 'beta' });
    expect(state.targeting).toMatchObject({ picked: ['beta'], complete: false });
    expect(() => SET_TARGETING(state, { op: 'pick', playerId: '0', fighterId: 'beta' })).toThrow(
      /уже отмечен/,
    );

    SET_TARGETING(state, { op: 'pick', playerId: '0', fighterId: 'gamma' });
    expect(state.targeting).toMatchObject({ picked: ['beta', 'gamma'], complete: true });
    expect(() => SET_TARGETING(state, { op: 'pick', playerId: '0', fighterId: 'delta' })).toThrow(
      /уже отмечено 2 цели/,
    );
  });

  it('open принимает и просто id бойцов', () => {
    const state = SET_TARGETING(createState(), {
      op: 'open',
      playerId: '0',
      candidates: ['beta'],
    });
    expect(state.targeting.candidates).toEqual([
      { fighterId: 'beta', playerId: null, name: null, position: null },
    ]);
    expect(state.targeting.required).toBe(false);
  });

  it('pick отмечает выбранного кандидата', () => {
    const state = opened();
    SET_TARGETING(state, { op: 'pick', playerId: '0', fighterId: 'beta' });
    expect(state.targeting.picked).toBe('beta');
  });

  it('pick отклоняет чужой выбор, не-кандидата и отсутствие выбора', () => {
    const state = opened();
    expect(() => SET_TARGETING(state, { op: 'pick', playerId: '1', fighterId: 'beta' })).toThrow(
      /чужой выбор/,
    );
    expect(() => SET_TARGETING(state, { op: 'pick', playerId: '0', fighterId: 'alpha' })).toThrow(
      /не среди кандидатов/,
    );
    expect(() =>
      SET_TARGETING(createState(), {
        op: 'pick',
        playerId: '0',
        fighterId: 'beta',
      }),
    ).toThrow(/не открыт/);
  });

  it('close снимает выбор, чужой игрок — нет', () => {
    const state = opened();
    expect(() => SET_TARGETING(state, { op: 'close', playerId: '1' })).toThrow(/чужой выбор/);
    SET_TARGETING(state, { op: 'close', playerId: '0' });
    expect(state.targeting).toBeNull();
  });

  it('open отклоняет повтор, пустых кандидатов и неизвестный op', () => {
    const state = opened();
    expect(() => SET_TARGETING(state, { op: 'open', playerId: '0', candidates: ['beta'] })).toThrow(
      /уже открыт/,
    );
    expect(() =>
      SET_TARGETING(createState(), {
        op: 'open',
        playerId: '0',
        candidates: [],
      }),
    ).toThrow(/candidates/);
    expect(() =>
      SET_TARGETING(createState(), {
        op: 'open',
        playerId: 'nope',
        candidates: ['beta'],
      }),
    ).toThrow(/не найден/);
    expect(() => SET_TARGETING(createState(), { op: 'fly' })).toThrow(/op/);
  });

  it('кандидат с disabled: true не принимается кликом', () => {
    const state = SET_TARGETING(createState(), {
      op: 'open',
      playerId: '0',
      candidates: [{ fighterId: 'beta', disabled: true }, { fighterId: 'gamma' }],
      count: 1,
      required: false,
    });

    expect(() => SET_TARGETING(state, { op: 'pick', playerId: '0', fighterId: 'beta' })).toThrow(
      /недоступен/,
    );
  });

  it('defer: actionEnd откладывает открытие окна до конца действия', () => {
    const state = SET_TARGETING(createState(), {
      op: 'open',
      playerId: '0',
      kind: 'cells',
      candidates: ['9'],
      required: true,
      defer: 'actionEnd',
    });

    expect(state.targeting ?? null).toBeNull();
    expect(state.pendingTargeting).toHaveLength(1);
    expect(state.pendingTargeting[0]).toMatchObject({
      playerId: '0',
      kind: 'cells',
      required: true,
      picked: null,
    });
  });

  it('неизвестный defer — ошибка', () => {
    expect(() =>
      SET_TARGETING(createState(), {
        op: 'open',
        playerId: '0',
        candidates: ['beta'],
        defer: 'now',
      }),
    ).toThrow(/actionEnd/);
  });
});
