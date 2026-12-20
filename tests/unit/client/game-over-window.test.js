import { describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { WINDOWS, useGameOver } from '../../../app/composables/game/useGameOver.js';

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

vi.mock('~/composables/ui/useProfile.js', async () => {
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
});
