/** Кто видит поле: roles.visibility — 'self' | 'team' | 'enemy'. */

export const stateFields = {
  id: ['self', 'team', 'enemy'],
  hook: ['self', 'team', 'enemy'],
  round: ['self', 'team', 'enemy'],
  winner: ['self', 'team', 'enemy'],
  turn: ['self', 'team', 'enemy'],
  map: ['self', 'team', 'enemy'],
  settings: ['self', 'team', 'enemy'],
  combat: ['self', 'team', 'enemy'],
  effect: ['self', 'team', 'enemy'],
  // последняя разыгранная эффектная карта для общей анимации: { seq, playerId, card }
  effectReveal: ['self', 'team', 'enemy'],
  // последняя карта, сброшенная на усиление перемещения: общая анимация и подсказка
  discardReveal: ['self', 'team', 'enemy'],
  // раскрытые карты — публичная информация: «Раскройте» значит «покажите всем»
  reveal: ['self', 'team', 'enemy'],
  movement: ['self', 'team', 'enemy'],
  targeting: ['self', 'team', 'enemy'],
  // отложенное окно выбора (`defer: 'actionEnd'`): только своё и только признаком «ответа ждут» —
  // чужие до открытия наружу не идут, кандидатов у окна ещё нет (`projectPendingTargeting` в `server/party.js`)
  pendingTargeting: ['self'],
  lastCombat: ['self', 'team', 'enemy'],
  // итог битвы ещё не закрыт окном: пока он есть, ход остаётся за атакующим (`UI_CLOSE_BATTLE`)
  awaitingBattleClose: ['self', 'team', 'enemy'],
  lastBonus: ['self', 'team', 'enemy'],
  // последнее сработавшее умение: карточка героя показывает по нему плашку «Умение»
  lastSkill: ['self', 'team', 'enemy'],
  // журнал партии: записи собирает сервер (`server/game-log.js`); черновик перемещения сюда не пишется
  log: ['self', 'team', 'enemy'],
  // номер выбывания: общий счётчик партии, по нему видно, кто ушёл последним (имя не раскрывает)
  outSeq: ['self', 'team', 'enemy'],
};

export const playerFields = {
  id: ['self', 'team', 'enemy'],
  heroId: ['self', 'team', 'enemy'],
  order: ['self', 'team', 'enemy'],
  control: ['self', 'team', 'enemy'],
  name: ['self', 'team', 'enemy'],
  team: ['self', 'team', 'enemy'],
  color: ['self', 'team', 'enemy'],
  skill: ['self', 'team', 'enemy'],
  // продолжительное умение действует сейчас: ставит и снимает само правило умения (`SET_SKILL`)
  skillActive: ['self', 'team', 'enemy'],
  // лимит руки героя из пака (`limitHand`): базовое число, от которого считается перебор
  limitHand: ['self', 'team', 'enemy'],
  // лимит действий героя из пака (`limitActions`): бюджет хода (`turn.actionsTotal`) на его ходу
  limitActions: ['self', 'team', 'enemy'],
  // лимит руки игрока: своё число, а не базовый лимит героя — умение ставит чужой стороне 5 вместо 7
  // (`SET_HAND_LIMIT`). Открыт всем: это свойство правила, а не скрытая карта; по нему считается
  // перебор, и панель карт над гексом показывает изменённый лимит.
  handLimit: ['self', 'team', 'enemy'],
  items: ['self', 'team', 'enemy'],
  fighters: ['self', 'team', 'enemy'],
  // павшие бойцы — публичный факт: карточка игрока и окно битвы показывают их убитыми
  // (запись несёт `outSeq`, `diedRound`, `diedBy` и `diedByFighter` — по ним окно итогов ставит
  // порядок смертей и называет бойца, нанёсшего последний удар)
  lost: ['self', 'team', 'enemy'],
  // счётчики партии: урон, бои, карты, убийства — их показывает окно поражения и окно победы
  stats: ['self', 'team', 'enemy'],
  placementReady: ['self', 'team', 'enemy'],
  resigned: ['self', 'team', 'enemy'],
  // почему место выбыло ('menu' | 'timeout'): по этому окно поражения пишет строку под заголовком
  resignReason: ['self', 'team', 'enemy'],
  outSeq: ['self', 'team', 'enemy'],
  deck: [],
  // рука — только своя: союзник её не видит, как и противник
  hand: ['self'],
  discard: ['self', 'team', 'enemy'],
  // уничтоженные карты: публичная стопка вне игры, в сброс и руку не возвращаются
  destroyed: ['self', 'team', 'enemy'],
};
