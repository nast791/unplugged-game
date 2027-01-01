import { describe, expect, it } from 'vitest';
import { runAction, runUi } from '#shared/publicApi.js';
import { view } from '../../../server/party.js';
import ifritCards from '../../../server/content/heroes/ifrit/cards.js';
import anubisCards from '../../../server/content/heroes/anubis/cards.js';
import { createState, fighter, PHASES } from '../../fixtures/state.js';

const card = ifritCards.find(entry => entry.id === 'ifrit_11');
const damageCard = anubisCards.find(entry => entry.id === 'anubis_11');

const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3], terrain: 'ice' },
  ],
};

const zone = cards => ({ visibility: [], cards });

const unit = (id, cell, hp) => ({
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
});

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

/** Ифрит держит выбранную эффектную карту; у карты есть окно вариантов. */
const buildState = (handCard = card) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Ифрит',
        1,
        [{ ...unit('ifrit', 2, 10), startHp: 14 }],
        [{ ...handCard, instanceId: 'effect_1' }],
      ),
      slot('1', 'Бета', 2, [unit('beta', 1, 14)]),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { turn: true },
  });

/** Повторяет путь клиента: объявление с показом карты, затем окончание анимации. */
const playShown = (state, handCard = card) => {
  const played = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'effect_1',
    playerId: '0',
    reveal: true,
  });
  return runAction(played, {
    type: 'UI_EFFECT_REVEAL',
    playerId: '0',
    seq: played.effectReveal.seq,
  });
};

/** Анубис разыгрывает «Книгу мёртвых»: в сбросе уже лежат два эффекта, после розыгрыша — три. */
const buildDamageState = (opponents = 1) => {
  const state = createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Анубис',
        1,
        [{ ...unit('anubis', 2, 10), name: 'Анубис', startHp: 15 }],
        [{ ...damageCard, instanceId: 'effect_1' }],
      ),
      slot(
        '1',
        'Соперник',
        2,
        [
          { ...unit('beta', 1, 14), name: 'Ифрит', startHp: 15 },
          ...(opponents > 1
            ? [{ ...unit('gamma', 3, 14), name: 'Дороти', startHp: 15 }]
            : []),
        ],
      ),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { turn: true },
  });
  state.players[0].discard.cards.push(
    { id: 'extra_1', title: 'Лишний эффект 1', type: 'effect', value: 0, bonus: 0, instanceId: 'extra_1_0' },
    { id: 'extra_2', title: 'Лишний эффект 2', type: 'effect', value: 0, bonus: 0, instanceId: 'extra_2_0' },
  );
  return state;
};

const hpOf = (state, fighterId) => {
  const found = state.players.flatMap(entry => entry.fighters).find(entry => entry.id === fighterId);
  return found?.currentHp;
};

const markAndConfirm = (state, optionId) =>
  runAction(
    runAction(state, { type: 'PICK', kind: 'option', id: optionId, playerId: '0' }),
    { type: 'UI_OK', playerId: '0' },
  );

describe('показ выбора вариантов эффекта', () => {
  it('после показа карты выбор не применяется сразу: сначала общая пауза и текст для всех', () => {
    const shown = playShown(buildState());
    const gated = markAndConfirm(shown, 'heal');

    expect(gated.effect).toMatchObject({
      awaitingChoice: true,
      choiceReveal: {
        playerId: '0',
        picked: ['Восстановите Ифриту 2 здоровья.'],
        awaiting: true,
      },
    });
    expect(gated.targeting).toMatchObject({ kind: 'options', picked: 'heal' });
    expect(hpOf(gated, 'ifrit')).toBe(10);

    // выбранный вариант виден всем, а окно и кнопка выбора на паузе не предлагаются
    expect(runUi(gated, '0').hint).toContain('Восстановите Ифриту 2 здоровья.');
    expect(runUi(gated, '1').hint).toContain('Восстановите Ифриту 2 здоровья.');
    expect(view(gated, '1').effect.choiceReveal).toMatchObject({
      picked: ['Восстановите Ифриту 2 здоровья.'],
    });
    expect(runUi(gated, '0').controls.ok).toMatchObject({ visible: false, enabled: false });
    expect(runUi(gated, '0').playableCardIds).toEqual([]);
    expect(() => runAction(gated, { type: 'UI_OK', playerId: '0' })).toThrow(
      /выбор эффекта уже сделан/,
    );

    // чужой игрок может дать общую команду «дочитали»: применяется выбор того, кто выбирал
    const applied = runAction(gated, {
      type: 'UI_EFFECT_CHOICE',
      playerId: '1',
      seq: gated.effectReveal.seq,
    });

    expect(hpOf(applied, 'ifrit')).toBe(12);
    expect(applied.targeting).toBeNull();
    expect(applied.effect).toBeNull();
  });

  it('женщина-герой получает женскую форму выбора', () => {
    const state = buildState();
    state.players[0].name = 'Снежная королева';
    state.players[0].fighters[0].name = 'Снежная королева';
    state.players[0].fighters[0].gender = 'female';

    const gated = markAndConfirm(playShown(state), 'heal');

    expect(runUi(gated, '0').hint).toContain('Снежная королева выбрала');
    expect(runUi(gated, '1').hint).toContain('Снежная королева выбрала');
  });

  it('устаревший номер показа не применяет выбор', () => {
    const gated = markAndConfirm(playShown(buildState()), 'heal');
    const stale = runAction(gated, { type: 'UI_EFFECT_CHOICE', playerId: '0', seq: 999 });

    expect(stale.effect.awaitingChoice).toBe(true);
    expect(hpOf(stale, 'ifrit')).toBe(10);
  });

  it('без показа карты прежний путь применяет выбор сразу', () => {
    const played = runAction(buildState(), { type: 'PICK', kind: 'card', id: 'effect_1', playerId: '0' });
    const confirmed = markAndConfirm(played, 'heal');

    expect(confirmed.effect?.awaitingChoice).not.toBe(true);
    expect(confirmed.targeting).toBeNull();
    expect(hpOf(confirmed, 'ifrit')).toBe(12);
  });

  it('в паузу попадают все выбранные варианты, а не только первый', () => {
    const multi = {
      ...card,
      id: 'ifrit_multi',
      title: 'Два эффекта',
      options: [
        { id: 'first', text: 'Первый эффект.' },
        { id: 'second', text: 'Второй эффект.' },
      ],
      rules: [
        {
          moment: 'effect',
          text: 'Выберите два свойства.',
          then: [
            {
              action: 'SET_TARGETING',
              op: 'open',
              kind: 'options',
              candidates: ['first', 'second'],
              count: 2,
              required: true,
            },
          ],
        },
      ],
    };
    const shown = playShown(buildState(multi), multi);
    const marked = runAction(shown, {
      type: 'PICK',
      kind: 'option',
      id: 'first',
      playerId: '0',
    });
    const gated = runAction(
      runAction(marked, { type: 'PICK', kind: 'option', id: 'second', playerId: '0' }),
      { type: 'UI_OK', playerId: '0' },
    );

    expect(gated.effect.choiceReveal.picked).toEqual(['Первый эффект.', 'Второй эффект.']);
  });
});

describe('показ урона эффекта', () => {
  const playDamage = state => {
    const played = runAction(state, {
      type: 'PICK',
      kind: 'card',
      id: 'effect_1',
      playerId: '0',
      reveal: true,
    });
    return runAction(played, {
      type: 'UI_EFFECT_REVEAL',
      playerId: '0',
      seq: played.effectReveal.seq,
    });
  };

  it('«Книга мёртвых» показывает урон всем и держит паузу до UI_EFFECT_RESULT', () => {
    const gated = playDamage(buildDamageState());

    expect(gated.effect).toMatchObject({
      awaitingResult: true,
      resultReveal: {
        attacker: 'Анубис',
        targets: [{ name: 'Ифрит', amount: 3 }],
        moment: 'effect',
      },
    });
    expect(hpOf(gated, 'beta')).toBe(11);
    expect(runUi(gated, '0').hint).toContain('Анубис нанёс урон: Ифрит — 3');
    expect(runUi(gated, '1').hint).toContain('Анубис нанёс урон: Ифрит — 3');
    expect(runUi(gated, '0').playableCardIds).toEqual([]);
    expect(() => runAction(gated, { type: 'UI_OK', playerId: '0' })).toThrow(/результат эффекта/);

    const stale = runAction(gated, { type: 'UI_EFFECT_RESULT', playerId: '0', seq: 999 });
    expect(stale.effect.awaitingResult).toBe(true);
    expect(hpOf(stale, 'beta')).toBe(11);

    const applied = runAction(gated, {
      type: 'UI_EFFECT_RESULT',
      playerId: '0',
      seq: gated.effect.resultReveal.seq,
    });
    expect(applied.effect).toBeNull();
    expect(applied.targeting).toBeNull();
    expect(hpOf(applied, 'beta')).toBe(11);
  });

  it('женщина-герой наносит урон в женском роде', () => {
    const state = buildDamageState();
    state.players[0].name = 'Снежная королева';
    state.players[0].fighters[0].name = 'Снежная королева';
    state.players[0].fighters[0].gender = 'female';

    const gated = playDamage(state);

    expect(runUi(gated, '0').hint).toContain('Снежная королева нанесла урон');
    expect(runUi(gated, '1').hint).toContain('Снежная королева нанесла урон');
  });

  it('выбор цели вручную: урон показан после клика и тоже ждёт паузы', () => {
    const shown = playDamage(buildDamageState(2));
    expect(shown.effect.awaitingResult).not.toBe(true);
    expect(shown.targeting).toMatchObject({ kind: 'fighters' });

    const picked = runAction(shown, {
      type: 'PICK',
      kind: 'fighter',
      id: 'beta',
      playerId: '0',
    });
    expect(picked.effect).toMatchObject({
      awaitingResult: true,
      resultReveal: {
        attacker: 'Анубис',
        targets: [{ name: 'Ифрит', amount: 3 }],
        moment: 'picked',
      },
    });
    expect(hpOf(picked, 'beta')).toBe(11);
    expect(picked.targeting).not.toBeNull();
    expect(runUi(picked, '0').hint).toContain('Анубис нанёс урон: Ифрит — 3');

    const applied = runAction(picked, {
      type: 'UI_EFFECT_RESULT',
      playerId: '0',
      seq: picked.effect.resultReveal.seq,
    });
    expect(applied.effect).toBeNull();
    expect(applied.targeting).toBeNull();
  });
});
