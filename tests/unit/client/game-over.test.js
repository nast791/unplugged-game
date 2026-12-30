import { describe, expect, it } from 'vitest';
import {
  WINDOWS,
  defeatHeroOf,
  defeatReasonOf,
  heroAliveOf,
  mySeatsOf,
  outOfGameOf,
  waitingMyPickOf,
  windowModeOf,
} from '../../../app/composables/results/useGameOverState.js';

/**
 * Окна итогов — правила, по которым они открываются: чьи места считаются моими (аккаунт играет за все
 * человеческие места стола), когда все мои герои выбыли, чей аватар показывать и какое из двух окон
 * выводить. Логика чистая, поэтому проверяется без компонентов и без Nuxt.
 */

const hero = (id, hp = 10) => ({ id, name: `Герой ${id}`, type: 'hero', currentHp: hp });
const assistant = (id, hp = 5) => ({ id, name: `Боец ${id}`, type: 'assistant', currentHp: hp });

const seat = (id, overrides = {}) => ({
  id,
  heroId: id,
  control: 'human',
  name: 'Аня',
  order: Number(id) + 1,
  fighters: [hero(id)],
  lost: [],
  ...overrides,
});

const fallen = (id, outSeq, overrides = {}) => ({
  id: String(id),
  playerId: String(id),
  heroId: id,
  control: 'human',
  name: 'Аня',
  fighters: [],
  lost: [{ ...hero(id, 0), outSeq, diedRound: 3 }],
  ...overrides,
});

describe('мои места', () => {
  it('по умолчанию это все человеческие места: аккаунт играет за каждое', () => {
    const players = [seat('1'), seat('2', { control: 'ai', name: '' }), seat('3')];
    expect(mySeatsOf(players, 'Аня').map(entry => entry.id)).toEqual(['1', '3']);
  });

  it('место под другим ником в мои не попадает', () => {
    const players = [seat('1'), seat('2', { name: 'Боря' })];
    expect(mySeatsOf(players, 'Аня').map(entry => entry.id)).toEqual(['1']);
  });

  it('пустой ник — все человеческие места, иначе не определить мои', () => {
    const players = [seat('1', { name: '' }), seat('2', { name: '' })];
    expect(mySeatsOf(players, '').map(entry => entry.id)).toEqual(['1', '2']);
  });
});

describe('все мои герои выбыли', () => {
  it('пока жив хоть один мой герой, партия за меня идёт', () => {
    expect(heroAliveOf(seat('1'))).toBe(true);
    expect(outOfGameOf([seat('1'), fallen('2', 1)])).toBe(false);
  });

  it('герой пал и помощников нет — место выбыло', () => {
    expect(heroAliveOf({ ...seat('1'), fighters: [assistant('a')] })).toBe(false);
    expect(outOfGameOf([fallen('1', 1), fallen('2', 2)])).toBe(true);
  });

  it('сдавшееся место выбыло, даже если бойцы почему-то остались', () => {
    expect(heroAliveOf(seat('1', { resigned: true }))).toBe(false);
  });

  it('мест нет — окна не открываются', () => {
    expect(outOfGameOf([])).toBe(false);
  });
});

describe('аватар поражения', () => {
  it('показываем того, кто продержался дольше всех', () => {
    const heroInfo = defeatHeroOf([fallen('1', 2), fallen('2', 5)]);
    expect(heroInfo.heroId).toBe('2');
    expect(heroInfo.dead).toBe(true);
    expect(heroInfo.name).toBe('Герой 2');
  });

  it('порядок выбывания важнее порядка мест: герой второго места мог пасть раньше', () => {
    expect(defeatHeroOf([fallen('2', 1), fallen('1', 4)]).heroId).toBe('1');
  });

  it('выбыли сдачей — берём живого героя любого моего места', () => {
    const resigned = { ...seat('1', { resigned: true }), fighters: [], lost: [] };
    const heroInfo = defeatHeroOf([resigned]);
    expect(heroInfo).toEqual({ heroId: '1', name: null, image: null, dead: false });
  });
});

describe('какое окно показывать', () => {
  it('партия идёт, я выбыл и окна ещё не было — поражение', () => {
    expect(windowModeOf({ outOfGame: true, gameFinished: false, defeatSeen: false })).toBe(
      WINDOWS.defeat,
    );
  });

  it('окно поражения уже было — второго нет', () => {
    expect(windowModeOf({ outOfGame: true, gameFinished: false, defeatSeen: true })).toBe(null);
  });

  it('партия кончилась, а поражения я ещё не видел — «Вы проиграли» с победителем', () => {
    expect(windowModeOf({ outOfGame: true, gameFinished: true, defeatSeen: false })).toBe(
      WINDOWS.defeatFinal,
    );
  });

  it('партия кончилась после досмотра — только итог', () => {
    expect(windowModeOf({ outOfGame: true, gameFinished: true, defeatSeen: true })).toBe(
      WINDOWS.final,
    );
  });

  it('мои герои живы — только итог', () => {
    expect(windowModeOf({ outOfGame: false, gameFinished: true, defeatSeen: false })).toBe(
      WINDOWS.final,
    );
  });
});

describe('окно выбора держит моё место в партии', () => {
  /** Открытое окно выбора: у Евы — клетка возврата («Девять жизней»). */
  const window = overrides => ({
    playerId: '1',
    source: 'eva_skill',
    kind: 'cells',
    required: true,
    picked: null,
    ...overrides,
  });

  it('бойцов нет, но окно моего места ждёт ответа — место ещё не выбыло', () => {
    // `outOfGameOf` получает только мои места, как и в `useGameOver` (чужое место сюда не попадает)
    const mine = [fallen('1', 1)];

    // «мои герои пали» без окна — поражение
    expect(outOfGameOf(mine)).toBe(true);
    expect(waitingMyPickOf(mine, window())).toBe(true);
    // а с открытым окном возврата место ещё в партии: движок ждёт клик по клетке
    expect(outOfGameOf(mine, window())).toBe(false);
    expect(
      windowModeOf({
        outOfGame: outOfGameOf(mine, window()),
        gameFinished: false,
        defeatSeen: false,
      }),
    ).toBe(null);
  });

  it('чужое окно выбывания моего места не отменяет', () => {
    const mine = [fallen('1', 1)];

    expect(waitingMyPickOf(mine, window({ playerId: '2' }))).toBe(false);
    expect(outOfGameOf(mine, window({ playerId: '2' }))).toBe(true);
  });

  it('сдавшееся место окно не держит: из партии оно уже ушло', () => {
    const mine = [fallen('1', 1, { resigned: true })];

    expect(waitingMyPickOf(mine, window())).toBe(false);
    expect(outOfGameOf(mine, window())).toBe(true);
  });

  it('отложенное окно моего места держит его так же, как открытое', () => {
    const mine = [fallen('1', 1)];
    // окно ждёт конца действия (гибель во время чужого шага): кандидатов ещё нет, но ответ нужен
    const pending = [{ playerId: '1', source: 'eva_skill', required: true }];

    expect(waitingMyPickOf(mine, [])).toBe(false);
    expect(waitingMyPickOf(mine, pending)).toBe(true);
    expect(outOfGameOf(mine, pending)).toBe(false);
  });

  it('окно закрыли — место выбыло и показывается поражение', () => {
    const mine = [fallen('1', 1)];

    expect(outOfGameOf(mine, null)).toBe(true);
    expect(
      windowModeOf({
        outOfGame: outOfGameOf(mine, null),
        gameFinished: false,
        defeatSeen: false,
      }),
    ).toBe(WINDOWS.defeat);
  });
});

describe('причина выбывания', () => {
  it('таймер пишет причину, смерть героев — нет', () => {
    expect(defeatReasonOf([fallen('1', 1)])).toBe(null);
    expect(
      defeatReasonOf([seat('1', { resigned: true, resignReason: 'timeout' })]),
    ).toBe('timeout');
  });
});
