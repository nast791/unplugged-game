import { rules } from '#shared/constants/rules.js';
import { clearDamageDealt } from '#shared/helpers/damage.js';
import { finishedSides, nextAlivePlayerId, queryPlayers } from '#shared/facts/players.js';

export default {
  name: 'turnStart',
  phases: [],

  enter: partyState => {
    let state = {
      ...partyState,
      _enteredHooks: { ...(partyState._enteredHooks ?? {}), turn: false },
    };

    const nextPlayerId = nextAlivePlayerId(state);
    if (nextPlayerId == null) {
      return { ...state, hook: 'gameEnd', winner: state.winner ?? null };
    }

    const playerId = String(nextPlayerId);
    state.turn = { ...state.turn, playerId };

    // Бюджет действий хода задаёт герой пака (`limitActions`); правила — только запасной вариант
    const activePlayer = (state.players ?? []).find(player => String(player.id) === playerId);
    const actionsTotal = Number(activePlayer?.limitActions) || rules.actionsPerTurn;

    // «двигался в этом ходу» — флаг живёт ровно один ход: в начале хода он снят у всех бойцов.
    // Вместе с ним снимается «наносил урон в этом ходу» (`shared/helpers/damage.js`): у умения
    // Анубиса «Взвешивание сердца» условие про урон, а не про шаг.
    state.players = (state.players ?? []).map(player => {
      // временное состояние предмета живёт до начала хода своего владельца («Пелена» после «Зала суда»)
      const items =
        String(player.id) === playerId
          ? (player.items ?? []).map(item => {
              if (item.temporary?.until !== 'turnStart') return item;
              const { temporary, ...rest } = item;
              return { ...rest, state: temporary.restore ?? rest.state };
            })
          : player.items;
      return {
        ...player,
        ...(items == null ? {} : { items }),
        fighters: (player.fighters ?? []).map(fighter =>
          fighter.movedThisTurn ? { ...fighter, movedThisTurn: false } : fighter,
        ),
      };
    });
    clearDamageDealt(state);

    const alivePlayers = queryPlayers(state, { alive: true }, {});
    const { finished, winner } = finishedSides(state);
    if (finished) {
      return { ...state, hook: 'gameEnd', winner };
    }

    const aliveIds = new Set(alivePlayers.map(entry => String(entry.playerId)));
    // Круг закрыт, когда ход возвращается к тому, кто в этом круге уже ходил: тогда round += 1,
    // а список ходивших начинается заново. Проверять «все живые уже ходили» нельзя: после сброса
    // списка условие выполнялось бы на каждом следующем ходу, и на двоих round рос каждый ход.
    const actedBefore = (state.turn?.actedRound ?? []).filter(id => aliveIds.has(String(id)));
    const startsNewRound = actedBefore.some(id => String(id) === playerId);

    state.turn = {
      ...state.turn,
      index: (state.turn?.index ?? 0) + 1,
      actionsTotal,
      actionsLeft: actionsTotal,
      bonus: { movement: 0, attack: 0, defense: 0, actions: 0 },
      actedRound: startsNewRound ? [playerId] : [...new Set([...actedBefore, playerId])],
    };

    if (startsNewRound) {
      state.round = (state.round ?? 1) + 1;
    }

    return state;
  },

  body: () => true,

  exit: partyState => partyState,
};

/*
 Хук 2: начало хода игрока. Автоматически после gameStart и после каждого turnEnd.

 Живой игрок: FFA — жив герой; команда — в team нужен живой герой; свой герой или (мёртвый герой + свои помощники при живом герое союзника); без героя и помощников — выбыл.

 1. Находим следующего живого игрока по order (при playerId null — первый по order; мёртвых пропускаем).
 2. Если нет живых игроков, то gameEnd.
 3. turn.playerId — текущий активный игрок, который начинает ход.
 4. Если осталась одна сторона (FFA: один игрок; команда: одна team), то gameEnd, winner — первый живой по order, actionsLeft = 0.
 5. Прибавляем к счетчику ходов 1 (turn.index += 1).
 6. Общее количество действий и оставшееся количество действий в ходе сбрасываем на `limitActions`
    героя (`player.limitActions`, запасной вариант — `rules.actionsPerTurn`).
 7. Обнуляем все временные бонусы (movement, attack, defense, actions).
 8. В turn.actedRound добавляем текущего игрока (id мёртвых выпадают, без дублей). Если ход вернулся к тому,
    кто в этом круге уже ходил, — круг закрыт: round += 1, actedRound = [текущий игрок].
 9. TODO: проверяем скилл героя активного игрока - срабатывает ли он в этом хуке.
 10. После body core переводит hook в turn.
 */
