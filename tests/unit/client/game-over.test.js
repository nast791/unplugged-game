import { describe, expect, it } from 'vitest';
import {
  WINDOWS,
  defeatHeroOf,
  defeatReasonOf,
  heroAliveOf,
  mySeatsOf,
  outOfGameOf,
  windowModeOf,
} from '../../../app/composables/game/useGameOverState.js';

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

describe('причина выбывания', () => {
  it('таймер пишет причину, смерть героев — нет', () => {
    expect(defeatReasonOf([fallen('1', 1)])).toBe(null);
    expect(
      defeatReasonOf([seat('1', { resigned: true, resignReason: 'timeout' })]),
    ).toBe('timeout');
  });
});
