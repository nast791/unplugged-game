import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import { movementDestinations, movementRejection, remainingActions } from '#shared/helpers/turn.js';
import ifritCards from '../../../server/content/heroes/ifrit/cards.js';
import { createState, discard, fighter, PHASES, player } from '../../fixtures/state.js';

const card = ifritCards.find(entry => entry.id === 'ifrit_10');

/** Линия 1—2—3—4—5: Ифрит на 1, Бета встаёт на 2 и перекрывает путь. */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3, 5], terrain: 'ice' },
    { id: 5, neighbors: [4], terrain: 'ice' },
  ],
};

const zone = cards => ({ visibility: [], cards });

const unit = (id, cell, hp, extra = {}) => ({
  ...fighter({
    id,
    name: id,
    type: 'hero',
    currentPosition: cell,
    currentHp: hp,
    move: 2,
    attackRange: 1,
  }),
  startHp: hp,
  ...extra,
});

/** Духи встают в хвост линии (клетки 4 и 5): путь Ифрита они не занимают. */
const spirit = index =>
  unit(`ash_${index}`, 3 + index, 1, {
    name: `Пепельный дух ${index}`,
    type: 'assistant',
    group: 'ash',
  });

const deadSpirit = index => ({ ...spirit(index), currentPosition: null, currentHp: 0 });

const slot = (id, name, order, fighters, hand = []) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone([]),
  hand: zone(hand),
  discard: zone([]),
  fighters,
});

/**
 * Ифрит на 1 держит «Пепельный ветер», живых духов — по списку `spirits` (их места в хвосте),
 * убитые лежат в `lost`. Бета на `betaCell` перекрывает линию.
 */
const buildState = ({ spirits = [1, 2, 3], betaCell = 2 } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Ифрит',
        1,
        [unit('ifrit', 1, 14, { attackRange: 3 }), ...spirits.map(index => spirit(index))],
        [{ ...card, instanceId: 'ifrit_10_1' }],
      ),
      slot('1', 'Бета', 2, [unit('beta', betaCell, 14)]),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

const play = state =>
  runAction(state, { type: 'PICK', kind: 'card', id: 'ifrit_10_1', playerId: '0' });

const step = (state, cellId) =>
  runAction(state, { type: 'PICK', kind: 'cell', id: cellId, fighterId: 'ifrit', playerId: '0' });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта ifrit_10 «Пепельный ветер»', () => {
  it('описана правилами, моменты — из списка', () => {
    expect(card.rules.map(rule => rule.moment)).toEqual(['effect', 'effect', 'effect', 'effect']);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card.hook).toBeUndefined();
    expect(card).toMatchObject({
      type: 'effect',
      value: null,
      // четвёрка колоды отдана «Плате пеплом»: у «Ветра» бонус 3
      bonus: 3,
      quantity: 2,
      fighter: 'ifrit',
    });
    // четыре тира по числу **мёртвых** духов: бюджет 4 / 4 / 3 / 2 — «мёртвых + 2, но не больше 4»
    expect(card.rules.map(rule => rule.when[0].params)).toEqual([
      { side: 'self', group: 'ash', min: 0, max: 0 },
      { side: 'self', group: 'ash', min: 1, max: 1 },
      { side: 'self', group: 'ash', min: 2, max: 2 },
      { side: 'self', group: 'ash', min: 3, max: 3 },
    ]);
    expect(card.rules.map(rule => rule.then[0].budget)).toEqual([4, 4, 3, 2]);
    expect(card.text).toContain('но не больше 4');
    for (const rule of card.rules) {
      expect(rule.then[0]).toMatchObject({
        action: 'SET_MOVEMENT',
        op: 'open',
        fighters: ['ifrit'],
        throughEnemies: true,
        // «крадёт здоровье»: урон на проходе и столько же себе
        damageOnPass: 1,
        healOnPass: 1,
        optional: true,
      });
    }
  });

  it('три живых духа — мёртвых нет, бюджет перемещения 2', () => {
    const played = play(buildState({ spirits: [1, 2, 3] }));

    expect(remainingActions(played)).toBe(1);
    expect(played.movement).toMatchObject({
      playerId: '0',
      budget: 2,
      throughEnemies: true,
      stepwise: true,
      damageOnPass: 1,
      healOnPass: 1,
      optional: true,
      fighters: ['ifrit'],
    });
    // шаг — одна клетка: Ифрит на 1 видит только соседнюю 2, где стоит Бета (пройти можно)
    expect(movementDestinations(played, '0', 'ifrit')).toEqual(['2']);
  });

  it('проход сквозь врага — именно свойство карты: без него с 1 не уйти', () => {
    const played = play(buildState({ spirits: [1, 2, 3] }));

    // на копии состояния выключаем флаг: путь перекрыт врагом на 2, соседних свободных клеток нет
    const noPass = structuredClone(played);
    noPass.movement.throughEnemies = false;
    noPass.movement.stepwise = false;

    expect(movementDestinations(played, '0', 'ifrit')).toEqual(['2']);
    expect(movementDestinations(noPass, '0', 'ifrit')).toEqual([]);
    expect(movementRejection(noPass, '0', 'ifrit', '3')).toMatch(/нет доступных клеток/);
  });

  it('два живых духа — мёртвый один, бюджет 3', () => {
    const state = buildState({ spirits: [1, 2] });
    player(state, '0').lost = [deadSpirit(3)];

    const played = play(state);

    expect(played.movement.budget).toBe(3);
    expect(movementDestinations(played, '0', 'ifrit')).toEqual(['2']);
  });

  it('один живой дух — мёртвых двое, бюджет 4', () => {
    const state = buildState({ spirits: [1] });
    player(state, '0').lost = [deadSpirit(2), deadSpirit(3)];

    const played = play(state);

    expect(played.movement.budget).toBe(4);
    expect(movementDestinations(played, '0', 'ifrit')).toEqual(['2']);
  });

  it('духов нет — мёртвых трое, но бюджет ограничен 4: за спину врага встать всё равно можно', () => {
    const state = buildState({ spirits: [] });
    player(state, '0').lost = [1, 2, 3].map(deadSpirit);

    const played = play(state);

    expect(played.movement.movementBudget ?? played.movement.budget).toBe(4);
    // первый шаг — на клетку врага, второй — дальше за ним
    const onto = step(played, '2');
    expect(String(fighterOf(onto, '0', 'ifrit').currentPosition)).toBe('2');
    expect(movementDestinations(onto, '0', 'ifrit')).toEqual(['1', '3']);
    expect(remainingActions(played)).toBe(1);
    expect(discard(player(played, '0')).map(entry => entry.id)).toEqual(['ifrit_10']);
  });

  it('шаг идёт по клеткам: бюджет 2 — ровно два шага, потом окно не предлагает клеток', () => {
    const played = play(buildState({ spirits: [1, 2, 3] }));
    const first = step(played, '2');
    const second = step(first, '3');

    expect(String(fighterOf(second, '0', 'ifrit').currentPosition)).toBe('3');
    expect(fighterOf(second, '0', 'ifrit').movedThisTurn).toBe(true);
    expect(movementDestinations(second, '0', 'ifrit')).toEqual([]);
  });

  it('проход сквозь врага крадёт здоровье: враг теряет 1, Ифрит получает 1', () => {
    const state = buildState({ spirits: [1, 2, 3] });
    // Ифрит ранен: лечение видно, и предел здоровья не мешает
    player(state, '0').fighters[0] = unit('ifrit', 1, 10, { attackRange: 3, startHp: 14 });

    const played = play(state);
    const moved = step(played, '2');

    // шаг на клетку Беты и есть проход: ей 1 урона, Ифриту 1 лечения
    expect(fighterOf(moved, '1', 'beta').currentHp).toBe(13);
    expect(fighterOf(moved, '0', 'ifrit').currentHp).toBe(11);

    // у бюджета 2 два шага: заходим на клетку Беты и возвращаемся, урона больше не будет
    const back = step(moved, '1');

    expect(fighterOf(back, '1', 'beta').currentHp).toBe(13);
    expect(fighterOf(back, '0', 'ifrit').currentHp).toBe(11);
  });

  it('повторный проход через того же врага снова крадёт здоровье', () => {
    const state = buildState({ spirits: [] });
    player(state, '0').lost = [1, 2, 3].map(deadSpirit);
    player(state, '0').fighters[0] = unit('ifrit', 1, 10, { attackRange: 3, startHp: 14 });

    const played = play(state);
    const first = step(played, 2);
    expect(fighterOf(first, '1', 'beta').currentHp).toBe(13);
    expect(fighterOf(first, '0', 'ifrit').currentHp).toBe(11);

    // уход с клетки Беты не считается проходом, а возврат на неё — второй проход
    const away = step(first, 1);
    expect(fighterOf(away, '1', 'beta').currentHp).toBe(13);
    expect(fighterOf(away, '0', 'ifrit').currentHp).toBe(11);

    const back = step(away, 2);
    expect(fighterOf(back, '1', 'beta').currentHp).toBe(12);
    expect(fighterOf(back, '0', 'ifrit').currentHp).toBe(12);
  });

  it('от перемещения можно отказаться: Ифрит остаётся на месте', () => {
    const played = play(buildState({ spirits: [1, 2, 3] }));
    const declined = runAction(played, { type: 'UI_OK', playerId: '0' });

    expect(declined.movement ?? null).toBeNull();
    expect(String(fighterOf(declined, '0', 'ifrit').currentPosition)).toBe('1');
    expect(declined.effect ?? null).toBeNull();
  });
});
