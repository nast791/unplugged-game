import { describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { WINDOWS, useGameOver } from '../../../app/composables/results/useGameOver.js';
import { setBattleResultShown } from '../../../app/composables/battle/useBattleGate.js';
import { setBattleRevealHints } from '../../../app/composables/battle/useBattleRevealGate.js';

/**
 * Окно поражения не перекрывает выбор клетки возврата («Девять жизней» Евы): открытое окно моего места
 * держит место в партии (`waitingMyPickOf`), и «Вы проиграли» не показывается, пока ответа нет. Иначе
 * оверлей закрыл бы доску с подсвеченными клетками, и игрок остался бы без второй жизни. Окно поражения
 * остаётся только для настоящей смерти — когда окна выбора уже нет.
 *
 * `useGameOver` тянет Nuxt (`useState`, профиль), поэтому проверяется с подменёнными зависимостями:
 * правило окна считается из `view`, а не из HTTP.
 */

const party = vi.hoisted(() => ({ view: null, hostState: null, gameId: null, nick: null }));

vi.mock('~/composables/game/useGameView.js', async () => {
  const { ref } = await import('vue');
  party.view = ref(null);
  party.hostState = ref(null);
  party.gameId = ref(null);
  return { useGameView: () => party };
});

vi.mock('~/composables/profile/useProfile.js', async () => {
  const { ref } = await import('vue');
  party.nick = ref('Аня');
  return { useProfile: () => ({ nick: party.nick }) };
});

const heroSeat = (id, { control = 'human', name = 'Аня', hp = 8 } = {}) => ({
  id,
  heroId: id,
  order: 1,
  control,
  name,
  fighters: [{ id, name: id, type: 'hero', currentHp: hp }],
  lost: [],
});

const fallenSeat = (id, overrides) => ({
  ...heroSeat(id, overrides),
  fighters: [],
  lost: [{ id, name: id, type: 'hero', currentHp: 0, outSeq: 1 }],
});

/** Проекция вида: Ева (человек) против Дороти (бот); окно возврата — клетка области гибели. */
const partyView = ({ evaDead, window, pending = false }) => ({
  id: 'game',
  winner: null,
  phase: 'turn',
  awaitingBattleClose: null,
  targeting: window
    ? {
        playerId: 'eva',
        source: 'eva_skill',
        kind: 'cells',
        required: true,
        picked: null,
        candidates: [{ cellId: '9' }],
      }
    : null,
  // отложенное окно (до конца действия) приходит только владельцу и без кандидатов
  pendingTargeting: pending ? [{ playerId: 'eva', source: 'eva_skill', required: true }] : [],
  players: [
    evaDead ? fallenSeat('eva') : heroSeat('eva'),
    heroSeat('dorothy', { control: 'ai', name: '' }),
  ],
});

describe('окно поражения ждёт возврата моего героя', () => {
  it('гибель с открытым окном возврата — поражения нет, выбор клетки остаётся доступен', async () => {
    party.gameId.value = 'game-eva-window';
    party.view.value = partyView({ evaDead: false, window: false });
    const over = useGameOver();
    await nextTick();
    expect(over.kind.value).toBe(null);

    // Ева погибла, движок открыл окно клетки возврата: героя на поле нет, но ответа окно ещё ждёт
    party.view.value = partyView({ evaDead: true, window: true });
    await nextTick();

    expect(over.kind.value).toBe(null);
  });

  it('окно закрыли, возврата не было — окно поражения показывается', async () => {
    party.gameId.value = 'game-eva-window-dead';
    party.view.value = partyView({ evaDead: false, window: false });
    const over = useGameOver();
    await nextTick();

    party.view.value = partyView({ evaDead: true, window: false });
    await nextTick();

    expect(over.kind.value).toBe(WINDOWS.defeat);
  });

  it('отложенное окно возврата (гибель во время чужого шага) тоже не даёт открыть поражение', async () => {
    party.gameId.value = 'game-eva-window-pending';
    party.view.value = partyView({ evaDead: false, window: false });
    const over = useGameOver();
    await nextTick();

    // смерть посреди действия: окно ещё не открыто, но партия уже ждёт ответа Евы
    party.view.value = partyView({ evaDead: true, window: false, pending: true });
    await nextTick();

    expect(over.kind.value).toBe(null);
  });

  it('после перезагрузки оконченная партия снова открывает окно итогов', async () => {
    party.gameId.value = 'game-eva-reload-winner';
    party.view.value = {
      ...partyView({ evaDead: false, window: false }),
      winner: 'eva',
      phase: 'gameEnd',
    };

    const over = useGameOver();
    await nextTick();

    expect(over.kind.value).toBe(WINDOWS.final);
  });

  it('оконченная партия не открывает финиш, пока бой не закрыт и карты на экране', async () => {
    setBattleResultShown(false);
    party.gameId.value = 'game-eva-battle-open';
    const finished = {
      ...partyView({ evaDead: false, window: false }),
      winner: 'eva',
      phase: 'gameEnd',
      awaitingBattleClose: {
        playerId: 'eva',
        attackerPlayerId: 'eva',
        defenderPlayerId: 'dorothy',
      },
    };
    party.view.value = finished;
    const over = useGameOver();
    await nextTick();

    expect(over.kind.value).toBe(null);

    party.view.value = { ...finished, awaitingBattleClose: null };
    await nextTick();
    expect(over.kind.value).toBe(WINDOWS.final);
  });

  it('в командной игре победа общей команды — моя, даже если первым ходил союзник-бот', async () => {
    const teamSeat = (id, { team, control = 'ai', name = '', alive = true, order }) => ({
      id,
      heroId: id,
      order,
      control,
      name,
      team,
      fighters: [{ id, name: id, type: 'hero', currentHp: alive ? 8 : 0, startHp: 8 }],
      hand: { visibility: ['self'], cards: [] },
      deck: { visibility: [], cards: [] },
      discard: { visibility: [], cards: [] },
      destroyed: { visibility: [], cards: [] },
    });
    const players = [
      teamSeat('eva', { team: 'A', control: 'human', name: 'Аня', order: 1 }),
      teamSeat('anubis', { team: 'A', order: 2 }),
      teamSeat('dorothy', { team: 'B', alive: false, order: 3 }),
      teamSeat('ifrit', { team: 'B', alive: false, order: 4 }),
    ];

    party.gameId.value = 'game-team-win';
    party.view.value = {
      id: 'game-team-win',
      winner: 'anubis',
      phase: 'gameEnd',
      awaitingBattleClose: null,
      targeting: null,
      pendingTargeting: [],
      players,
    };
    party.hostState.value = {
      settings: { format: 'teams_2v2', mode: 'teams' },
      winner: 'anubis',
      round: 3,
      turn: { index: 8 },
      map: { nodes: [] },
      players,
    };

    const over = useGameOver();
    await nextTick();

    expect(over.kind.value).toBe(WINDOWS.final);
    expect(over.winner.value?.playerId).toBe('eva');
    expect(over.winner.value?.isMine).toBe(true);
    party.hostState.value = null;
  });

  it('финиш ждёт, пока показ битвы не уберёт карты, даже если бой уже не ждёт закрытия', async () => {
    setBattleResultShown(false);
    setBattleRevealHints(true);
    party.gameId.value = 'game-eva-hints-open';
    party.view.value = {
      ...partyView({ evaDead: false, window: false }),
      winner: 'eva',
      phase: 'gameEnd',
    };

    const over = useGameOver();
    await nextTick();
    expect(over.kind.value).toBe(null);

    setBattleRevealHints(false);
    await nextTick();
    expect(over.kind.value).toBe(WINDOWS.final);
  });
});
