import { computed, watch } from 'vue';
import { HINTS } from '#shared/constants/hints.js';
import { matchResults } from '#shared/helpers/results.js';
import { battleResultShown } from '~/composables/battle/useBattleGate.js';
import { battleRevealHints } from '~/composables/battle/useBattleRevealGate.js';
import { useGameView } from '~/composables/game/useGameView.js';
import {
  WINDOWS,
  defeatHeroOf,
  defeatReasonOf,
  gameOverState,
  mySeatsOf,
  outOfGameOf,
  windowModeOf,
} from './useGameOverState.js';
import { useProfile } from '~/composables/profile/useProfile.js';

/**
 * Окна итогов партии: «Вы проиграли» (мои места выбыли, партия идёт) и итог (партия кончилась).
 *
 * Правила (`.docs/game-screen.md`, «Итоги партии»):
 * - окно поражения — когда **все мои места выбыли**: герои пали или места сдались (меню, таймер).
 *   Пока жив хоть один мой герой, окон нет вовсе;
 * - смерть, которая закончила партию, окна поражения не показывает: сразу итог, но с надписью
 *   «Вы проиграли» и строкой о победителе — для выбывшего это не радость (`defeat-final`);
 * - «Смотреть партию» есть, только пока партия идёт: после неё игрок досматривает бой ботов и на
 *   финале видит общий итог;
 * - «Выйти» уводит в лобби и ничего в партии не меняет: место уже выбыло;
 * - окно поражения застывает: цифры в нём — на момент выбывания, бой ботов их не двигает;
 * - окно не закрывается ни оверлеем, ни Esc: работают только его кнопки.
 *
 * Само состояние — в `useGameOverState.js`: его читают ещё окно битвы и цикл компьютера.
 */

/** Как назвать владельца места в строке о победителе: «бот» или «игрок». */
export const ownerLabelOf = entry =>
  entry == null
    ? null
    : String(entry.control) === 'ai'
      ? HINTS.results.ownerBot()
      : HINTS.results.ownerPlayer();

export const useGameOver = () => {
  const { view, hostState, gameId } = useGameView();
  const { nick } = useProfile();
  const { kind, defeatSnapshot, defeatSeen, partyKey, spectating } = gameOverState();

  const players = computed(() => view.value?.players ?? []);
  const mine = computed(() => mySeatsOf(players.value, nick.value));
  // окна выбора моего места: открытое (клетка возврата Евы) или отложенное до конца действия
  const pickWait = computed(() => [
    ...(view.value?.targeting == null ? [] : [view.value.targeting]),
    ...(view.value?.pendingTargeting ?? []),
  ]);
  // партия ждёт моего ответа — поражение объявлять нечего: оверлей закрыл бы доску и сам выбор
  const outOfGame = computed(() => outOfGameOf(mine.value, pickWait.value));
  const gameFinished = computed(
    () => view.value?.winner != null || view.value?.phase === 'gameEnd',
  );
  const battleBusy = computed(
    () =>
      view.value?.awaitingBattleClose != null ||
      battleResultShown().value ||
      battleRevealHints().value,
  );

  const results = computed(() => (hostState.value == null ? null : matchResults(hostState.value)));

  const mode = computed(() =>
    windowModeOf({
      outOfGame: outOfGame.value,
      gameFinished: gameFinished.value,
      defeatSeen: defeatSeen.value,
    }),
  );

  const winner = computed(() => {
    const winnerId = results.value?.winner ?? null;
    if (winnerId == null) return null;
    const entry = results.value.players.find(player => player.playerId === String(winnerId));
    if (!entry) return null;
    const teamFormat = results.value.format === 'teams_2v2';
    // в команде победа общая: моё место — и тот, кто ходил первым, и его союзник
    const ownSeat = mine.value.find(
      player =>
        String(player.id) === entry.playerId ||
        (teamFormat &&
          player.team != null &&
          String(player.team) === String(entry.team)),
    );
    const own = ownSeat
      ? (results.value.players.find(player => player.playerId === String(ownSeat.id)) ?? entry)
      : entry;
    return {
      ...own,
      isMine: Boolean(ownSeat),
    };
  });

  const defeatHero = computed(() => defeatHeroOf(mine.value));
  const defeatReason = computed(() => defeatReasonOf(mine.value));
  const myIds = computed(() => mine.value.map(player => String(player.id)));

  const sync = () => {
    const next = mode.value;
    spectating.value = outOfGame.value && !gameFinished.value;

    if (next === WINDOWS.defeat) {
      if (kind.value === WINDOWS.defeat) return;
      // сначала читают итог битвы, потом поражение (порядок окон, `.docs/game-screen.md`)
      if (battleBusy.value) return;
      defeatSnapshot.value = results.value;
      defeatSeen.value = true;
      kind.value = WINDOWS.defeat;
      return;
    }

    if (next === WINDOWS.final || next === WINDOWS.defeatFinal) {
      // финальный экран — только когда бой полностью закрыт и карты исчезли
      if (battleBusy.value) return;
      defeatSeen.value = true;
      kind.value = next;
    }
    // триггера нет: уже открытое окно поражения остаётся до кнопки
  };

  // новая партия в той же вкладке — окна сбрасываются; сброс идёт до sync, иначе
  // после перезагрузки оконченная партия теряла бы уже открытое окно итогов
  watch(
    gameId,
    id => {
      if (partyKey.value === id) return;
      partyKey.value = id;
      kind.value = null;
      defeatSnapshot.value = null;
      defeatSeen.value = false;
      spectating.value = false;
    },
    { immediate: true },
  );

  watch([mode, battleBusy, results], sync, { immediate: true, flush: 'post' });

  /** «Смотреть партию»: окно закрывается, экран остаётся на доске, компьютер продолжает играть. */
  const watchGame = () => {
    defeatSeen.value = true;
    kind.value = null;
  };

  /** «Выйти»: окно закрывается, переход в лобби делает сам компонент окна. */
  const close = () => {
    defeatSeen.value = true;
    kind.value = null;
  };

  return {
    kind,
    // окно поражения застыло на снимке, итог показывает текущую сводку
    results: computed(() =>
      kind.value === WINDOWS.defeat ? defeatSnapshot.value : results.value,
    ),
    finalResults: results,
    myIds,
    mine,
    defeatHero,
    defeatReason,
    winner,
    canWatch: computed(() => !gameFinished.value),
    watchGame,
    close,
  };
};

export { WINDOWS };
export default useGameOver;
