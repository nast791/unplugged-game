import { findFighter, findPlayer, isTeamFormat } from '#shared/helpers/base.js';
import { noteDamageDealt } from '#shared/helpers/damage.js';
import { runDeathMoment } from '#shared/helpers/death.js';
import { addStat, maxStat, nextOutSeq, noteCardDamage } from '#shared/helpers/stats.js';

/**
 * id бойцов из параметров. Факты отдают объекты (FIGHTERS → { fighterId, … }), поэтому
 * принимаем и объект, и строку: иначе урон молча уходил бы в никуда.
 */
const targetIds = action => {
  const list = Array.isArray(action.fighterIds)
    ? action.fighterIds
    : action.fighterId != null
      ? [action.fighterId]
      : [];

  return list
    .map(entry => {
      if (entry == null) return null;
      if (typeof entry === 'object') {
        const id = entry.fighterId ?? entry.id;
        return id == null ? null : String(id);
      }
      return String(entry);
    })
    .filter(Boolean);
};

/**
 * SET_HEALTH — здоровье бойцов: урон (delta < 0) и лечение (delta > 0).
 * params: { fighterId | fighterIds, delta }
 * Боец с 0 HP убирается с поля и попадает в `player.lost` — оттуда его возвращает эффект воскрешения
 * (REVIVE_FIGHTER). Ушедшего с поля бойца пропускаем без ошибки: к моменту расчёта эффекта или сдачи
 * игрока его может уже не быть. Проверка победы — отдельно (fact ALIVE_SIDES).
 *
 * Урон вдобавок помечает **наносящего** флагом «наносил урон в этом ходу»
 * (`shared/helpers/damage.js`): условие «если герой не наносил урон» (умение Анубиса) читает его,
 * а не `movedThisTurn`. Лечение флаг не ставит.
 */
export const SET_HEALTH = (partyState, action = {}) => {
  const ids = targetIds(action);
  if (ids.length === 0) {
    throw new Error('SET_HEALTH: нужны fighterId или fighterIds');
  }

  // `damage` — урон положительным числом: «урон, равный числу карт эффектов в сбросе».
  // DSL не умеет арифметику, поэтому знак ставит действие, а не текст правила.
  const delta = action.delta != null ? Number(action.delta) : -Math.abs(Number(action.damage ?? 0));
  if (!Number.isFinite(delta) || delta === 0) {
    throw new Error('SET_HEALTH: нужен ненулевой delta (или damage)');
  }

  if (delta < 0) noteDamageDealt(partyState, { ...action, fighterIds: ids });

  // Кому записать урон и убийства: источник урона движок кладёт в действие (`action.playerId`),
  // у урона боя это атакующий, а не действующий игрок (`actions/combat.js: resolveCombat`).
  const source = action.playerId == null ? null : findPlayer(partyState, action.playerId);
  // Номер выбывания и след смерти: по ним окно итогов ставит героев в порядке, кто дольше продержался,
  // и решает победу, когда живых не осталось (`shared/helpers/results.js: lastOutPlayerId`).
  const fallenEntry = (fighter, { removedWithHero = false } = {}) => {
    // признак «ушёл вместе с героем» — состояние этой смерти, а не свойство бойца: воскрешённый
    // помощник не должен пронести его в следующую гибель
    const entry = { ...fighter };
    delete entry.removedWithHero;
    return {
      ...entry,
      currentHp: 0,
      currentPosition: null,
      outSeq: nextOutSeq(partyState),
      diedRound: Number(partyState.round) || 1,
      diedBy: action.playerId == null ? null : String(action.playerId),
      // свита уходит с поля вместе с героем, но урона ей никто не наносил: окно битвы не должно
      // записывать её смерть в «урон свойства» (см. `damagedSince`/`hurtSince`)
      ...(removedWithHero ? { removedWithHero: true } : {}),
    };
  };

  let maxHit = 0;
  for (const fighterId of ids) {
    const { player, fighter, index } = findFighter(partyState, fighterId);
    if (!fighter) continue;

    const maxHp = Number(fighter.startHp);
    const limit = Number.isFinite(maxHp) ? maxHp : Infinity;
    const hpBefore = Number(fighter.currentHp) || 0;
    const nextHp = Math.max(0, Math.min(limit, hpBefore + delta));

    if (nextHp < hpBefore) {
      const lost = hpBefore - nextHp;
      maxHit = Math.max(maxHit, lost);
      addStat(player, 'damageTaken', lost);
      addStat(source, 'damageDealt', lost);
      if (action.exhaustion === true) addStat(player, 'exhaustionDamage', lost);
      if (action.playedCard != null) noteCardDamage(source, action.playedCard, lost);
      // Первый чистый урон по здоровью за партию и первый раунд, в котором боец его получил.
      if (partyState.firstDamageSeen !== true) {
        partyState.firstDamageSeen = true;
        partyState.firstDamageBy = source ? String(source.id) : null;
      }
      if (!Number(player.stats?.firstDamageRound)) {
        player.stats = {
          ...(player.stats ?? {}),
          firstDamageRound: Math.max(1, Number(partyState.round) || 1),
        };
      }
    }

    if (nextHp > hpBefore) {
      addStat(player, 'healed', nextHp - hpBefore);
    }

    if (nextHp <= 0) {
      player.fighters.splice(index, 1);
      player.lost = [...(player.lost ?? []), fallenEntry(fighter)];
      addStat(source, 'kills', 1);
      if (fighter.type === 'hero') addStat(source, 'heroKills', 1);

      // Где боец погиб: клетку ещё видно здесь, а в `lost` он уже без позиции. По ней факты считают
      // «область бойца», когда он вне поля (урон по области в момент гибели — «Мастер акупунктуры»
      // Евы), и по ней умение возврата выбирает область возврата.
      partyState.lastDeath = {
        fighterId: String(fighter.id),
        playerId: String(player.id),
        cellId: fighter.currentPosition == null ? null : String(fighter.currentPosition),
      };

      // Момент `lost`: правила умения владельца погибшего бойца («когда ворона погибает…») и правила
      // карты, нанёсшей смертельный урон («погибает от этого эффекта»). Исполнителя даёт слой правил
      // (`shared/helpers/death.js`), поэтому кирпич здоровья о правилах не знает: он лишь передаёт
      // сведения об источнике, которые движок положил в каждое действие (`shared/rules/run.js`).
      runDeathMoment(partyState, player, fighter, {
        source: action.source ?? null,
        playedCard: action.playedCard ?? null,
        playerId: action.playerId ?? null,
      });

      // герой повержен — его свита уходит с поля вместе с ним. В командной игре (2 на 2) помощники
      // остаются: партнёр продолжает бой, и терять фигуры на его ходу нельзя
      if (fighter.type === 'hero' && !isTeamFormat(partyState) && player.fighters.length > 0) {
        const retinue = player.fighters.map(assistant =>
          fallenEntry(assistant, { removedWithHero: true }),
        );
        player.lost = [...(player.lost ?? []), ...retinue];
        player.fighters = [];
        addStat(source, 'kills', retinue.length);
      }
      continue;
    }

    player.fighters[index] = { ...fighter, currentHp: nextHp };
  }

  if (maxHit > 0) maxStat(source, 'maxHit', maxHit);

  return partyState;
};

export default SET_HEALTH;
