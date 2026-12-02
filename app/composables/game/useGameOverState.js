import { ref } from 'vue';

/**
 * Состояние окон итогов партии — **без Nuxt**: только `ref`-ы и чистые функции.
 *
 * Лежит отдельно от `useGameOver` по двум причинам: состояние живёт вне компонентов (в хотсите
 * смотрящий меняется, окно не должно исчезать вместе с `view`), а читают его ещё окно битвы
 * (`useBattleView`: досмотр боя ботов) и компьютер (`useGameAi`: пауза, пока окно на экране) —
 * им нельзя тянуть за собой `useState` и запросы профиля.
 *
 * Правила окон — в `.docs/game-screen.md`, «Итоги партии».
 */

export const WINDOWS = { defeat: 'defeat', defeatFinal: 'defeat-final', final: 'final' };

const kind = ref(null);
const defeatSnapshot = ref(null);
const defeatSeen = ref(false);
const partyKey = ref(null);
// я выбыл, партия идёт и окно поражения уже закрыто — экран смотрит бой ботов
const spectating = ref(false);

export const gameOverState = () => ({ kind, defeatSnapshot, defeatSeen, partyKey, spectating });

/** На экране окно итогов: компьютер ждёт, как ждёт окна битвы. */
export const gameOverOpen = () => kind.value != null;

/** Досмотр: мои герои выбыли, партия идёт, окно поражения закрыто. */
export const spectatingNow = () => spectating.value;

/** Мои места: аккаунт играет за все человеческие места стола (ник — имя места из настройки). */
export const mySeatsOf = (players = [], nick = '') => {
  const humans = (players ?? []).filter(entry => String(entry?.control ?? 'human') === 'human');
  const own = String(nick ?? '').trim();
  if (!own) return humans;
  const byNick = humans.filter(entry => String(entry?.name ?? '').trim() === own);
  return byNick.length > 0 ? byNick : humans;
};

/** У места жив герой: сдавшееся место и место без героя в партии не играют. */
export const heroAliveOf = player =>
  player?.resigned !== true &&
  (player?.fighters ?? []).some(
    fighter => fighter.type === 'hero' && Number(fighter.currentHp) > 0,
  );

/**
 * Окно выбора (или их список) ждёт ответа моего места: открытое (`view.targeting`) или отложенное
 * (`view.pendingTargeting`). По такому окну герой может вернуться на поле («Девять жизней» Евы —
 * клетка возврата), поэтому место ещё не выбыло, хотя бойцов на поле у него нет. Сдавшееся место
 * окна не держит: оно из партии уже ушло.
 */
export const waitingMyPickOf = (players = [], windows = []) => {
  const list = Array.isArray(windows) ? windows : [windows];
  return list.some(window => {
    const owner = window?.playerId;
    if (owner == null) return false;
    return (players ?? []).some(
      player => String(player?.id) === String(owner) && player?.resigned !== true,
    );
  });
};

/**
 * Все мои герои выбыли: партия за меня больше не играет. Окно выбора моего места (открытое или
 * отложенное) — ответ, который ещё не дан: пока его не закрыли, «Вы проиграли» не показываем — окно
 * поражения закрыло бы доску и сам выбор, и возврат («Девять жизней» Евы) стал бы недоступен.
 */
export const outOfGameOf = (players = [], windows = []) =>
  (players ?? []).length > 0 &&
  !waitingMyPickOf(players, windows) &&
  players.every(entry => !heroAliveOf(entry));

/**
 * Герой для грустного аватара окна поражения: тот, кто продержался дольше всех (последний выбывший).
 * Если места выбыли не смертью, а сдачей (время на действие или на расстановку вышло), павших нет —
 * берём героя любого моего места: `heroId` остаётся в состоянии, даже когда бойцов уже увели с поля.
 */
export const defeatHeroOf = (players = []) => {
  let fallen = null;
  for (const player of players ?? []) {
    for (const fighter of player.lost ?? []) {
      if (fighter.type !== 'hero') continue;
      const seq = Number(fighter.outSeq) || 0;
      if (fallen == null || seq > fallen.seq) fallen = { seq, fighter };
    }
  }
  if (fallen) {
    return {
      heroId: String(fallen.fighter.id),
      name: fallen.fighter.name == null ? null : String(fallen.fighter.name),
      image: fallen.fighter.image == null ? null : String(fallen.fighter.image),
      dead: true,
    };
  }

  const any = (players ?? []).find(entry => entry.heroId != null || entry.id != null);
  if (!any) return null;
  return {
    heroId: String(any.heroId ?? any.id),
    name: null,
    image: null,
    dead: false,
  };
};

/**
 * Какое окно показывать сейчас: `defeat` — партия идёт, я выбыл; `defeat-final` — выбыл и партия
 * кончилась; `final` — только итог. null — окон нет.
 */
export const windowModeOf = ({ outOfGame, gameFinished, defeatSeen }) => {
  if (gameFinished) {
    return !outOfGame || defeatSeen ? WINDOWS.final : WINDOWS.defeatFinal;
  }
  if (outOfGame && !defeatSeen) return WINDOWS.defeat;
  return null;
};

/** Почему я выбыл: `null` — герои пали, 'timeout' — время на действие вышло. */
export const defeatReasonOf = (players = []) =>
  (players ?? []).some(entry => String(entry?.resignReason ?? '') === 'timeout')
    ? 'timeout'
    : null;
