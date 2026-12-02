import { playerByRole, zoneCards } from '#shared/helpers/base.js';
import { cardHasTag, cardUiView } from '#shared/helpers/cards.js';
import {
  activePlayerId,
  handCards,
  handLimitFor,
  isMomentMine,
  momentOf,
  mustDiscardCount,
} from '#shared/helpers/turn.js';

/** Игрок из контекста факта: явный playerId важнее ctx.player, иначе — активный игрок хода. */
const contextPlayerId = ctx => ctx.playerId ?? ctx.player?.id ?? ctx.state?.turn?.playerId;

/** ACTIVE_PLAYER — чей ход; params: { id } — проверить конкретного игрока. */
export const ACTIVE_PLAYER = (ctx, params = {}) => {
  const activeId = activePlayerId(ctx.state);
  const checkedId = params.id ?? ctx.playerId ?? ctx.player?.id ?? activeId;
  return {
    ok: activeId != null && checkedId != null && String(activeId) === String(checkedId),
    value: activeId == null ? null : String(activeId),
  };
};

/**
 * AP — действия в ходу. `min`/`max` считают остаток (по умолчанию min = 1); `action` — какое по счёту
 * действие хода идёт сейчас, с единицы: «первым действием» — это `action: 1`. Номер берётся из маркера
 * действия (`shared/helpers/turn.js: openAction`), поэтому сдвигать его в правиле не нужно и опасно —
 * так молча умерло свойство карты Евы. Счёт идёт от `actionsTotal`, поэтому лишнее действие от умения
 * («Пламя преисподней») сдвигает нумерацию, а не ломает её.
 *
 * Старой формы `spentMin`/`spentMax` больше нет: ошибка на единицу делала свойство мёртвым молча
 * (карта Евы «Шерсть в твоём стакане» написала `spentMax: 0`), поэтому такая запись теперь падает.
 */
export const AP = (ctx, params = {}) => {
  if (params.spentMin != null || params.spentMax != null) {
    throw new Error('fact AP: spentMin/spentMax убраны — номер действия пишется как action: N');
  }

  const turn = ctx.state?.turn ?? {};
  const left = Number(turn.actionsLeft) || 0;
  const total = Number(turn.actionsTotal) || 0;
  // идёт объявленное действие — его номер записан в маркере; иначе это номер следующего действия
  const open = ctx.state?.action ?? null;
  const current = open?.number ?? Math.max(0, total - left) + 1;
  const number = params.action == null ? null : Number(params.action);
  if (number != null && (!Number.isInteger(number) || number < 1)) {
    throw new Error(`fact AP: неверный action "${params.action}" (нужно целое от 1)`);
  }

  // номер действия снимает нижнюю границу остатка: последним действием в ходу остаётся 0
  const min = params.min ?? (number == null ? 1 : 0);
  const max = params.max == null ? Infinity : Number(params.max);

  return {
    ok: left >= min && left <= max && (number == null || current === number),
    value: left,
  };
};

/**
 * IN_PROGRESS — идёт ли момент хода (movement | combat | targeting).
 * params: { has, mine } — mine: true (по умолчанию) значит «момент мой».
 */
export const IN_PROGRESS = (ctx, params = {}) => {
  const names = params.has == null ? ['movement', 'combat', 'targeting'] : [params.has];
  const mine = params.mine !== false;
  const playerId = contextPlayerId(ctx);

  for (const name of names) {
    const moment = momentOf(ctx.state, name);
    if (!moment) continue;
    if (mine && !isMomentMine(ctx.state, playerId, name)) continue;
    return { ok: true, value: { name, moment } };
  }

  return { ok: false, value: null };
};

/** TARGETING — открыт ли выбор цели; params: { mine } (по умолчанию true — мой выбор). */
export const TARGETING = (ctx, params = {}) => {
  const targeting = ctx.state?.targeting ?? null;
  if (!targeting) return { ok: false, value: null };

  if (params.mine !== false) {
    const playerId = contextPlayerId(ctx);
    if (playerId == null || String(targeting.playerId) !== String(playerId)) {
      return { ok: false, value: null };
    }
  }

  return { ok: true, value: targeting };
};

/**
 * DECK — колода игрока: сколько карт осталось; params: { of, min, max }.
 * Нужна картам, которые платят топливом из колоды («сбросьте верхнюю карту»): на пустой колоде цена
 * не платится, и свойство не должно срабатывать. `of` — чья колода, по умолчанию своя.
 */
export const DECK = (ctx, params = {}) => {
  const playerId = params.of ?? contextPlayerId(ctx);
  const player = (ctx.state?.players ?? []).find(entry => String(entry.id) === String(playerId));
  const cards = zoneCards(player?.deck);
  const min = params.min ?? 0;
  const max = params.max == null ? Infinity : Number(params.max);

  return { ok: cards.length >= min && cards.length <= max, value: cards.length };
};

/**
 * HAND — карты руки; params: { of, type, tag, min, max, bonusMin, over }.
 * `of` — чья рука (`self` | `opponent` | `enemy` или id игрока), по умолчанию своя: эффекты вроде
 * «враг сбрасывает карту» смотрят чужую руку. `min`/`max` считают число подходящих карт:
 * «в руке противника нет карт» — это `max: 0`.
 * `over` — сравнение с рукой другого игрока (те же роли): `ok`, только если здесь карт СТРОГО больше.
 * bonusMin отсекает карты со слишком маленьким бонусом (например, «есть чем усилить атаку»),
 * tag — только карты с меткой («сбросьте карту с осколком», см. `shared/helpers/cards.js`).
 */
export const HAND = (ctx, params = {}) => {
  const selfId = contextPlayerId(ctx);
  const ownerPlayerId = playerByRole(ctx.state, selfId, params.of ?? selfId);
  const cards = handCards(ctx.state, ownerPlayerId)
    .filter(card => params.type == null || card?.type === params.type)
    .filter(card => cardHasTag(card, params.tag))
    .filter(
      card => params.bonusMin == null || (Number(card?.bonus) || 0) >= Number(params.bonusMin),
    );
  const min = params.min == null ? 0 : Number(params.min);
  const max = params.max == null ? Infinity : Number(params.max);
  const otherId =
    params.over == null
      ? null
      : playerByRole(ctx.state, selfId, params.over === true ? 'opponent' : params.over);
  const overOk = otherId == null || cards.length > handCards(ctx.state, otherId).length;
  return {
    ok: cards.length >= min && cards.length <= max && overOk,
    value: cards.map(card => cardUiView(card, { zone: 'hand', ownerId: String(ownerPlayerId) })),
  };
};

/** HAND_OVER_LIMIT — рука сверх лимита; params: { max }. Лимит по умолчанию — персональный (умения героев). */
export const HAND_OVER_LIMIT = (ctx, params = {}) => {
  const playerId = contextPlayerId(ctx);
  const size = handCards(ctx.state, playerId).length;
  const max = Number(params.max ?? handLimitFor(ctx.state, playerId));
  return {
    ok: size > max,
    value: { size, max, mustDiscard: mustDiscardCount(ctx.state, playerId) },
  };
};

/**
 * PICKED — то, что отмечено в открытом окне выбора (момент picked, окно ещё не закрыто):
 * бойцы, клетки или вариант эффекта.
 * value — список id, правило читает отметку как любое другое значение: `var: 'picked'` → `$picked`.
 * params: { is, kind, min } — `is` проверяет конкретный отмеченный id («выбран вариант discharge»),
 * `kind` — **вид окна**, из которого пришла отметка (`fighters` | `cells` | `options`): двухшаговое
 * свойство спрашивает дважды одним моментом, и правила различают шаги только видом окна
 * («Инвентаризация поверхностей» Евы: сначала боец, потом клетка).
 */
export const PICKED = (ctx, params = {}) => {
  // выбор карты в паузе эффекта закрывает само действие: окна нет, а выбранные карты лежат в `_picked`,
  // пока движок разыгрывает правила `picked` (см. shared/cards/run.js: runChoicePicked)
  const served = ctx.state?._picked ?? null;
  const picked = served ?? ctx.state?.targeting?.picked ?? null;
  const ids = picked == null ? [] : (Array.isArray(picked) ? picked : [picked]).map(String);

  if (params.kind != null) {
    const kind = String(ctx.state?.targeting?.kind ?? '');
    if (kind !== String(params.kind)) return { ok: false, value: ids };
  }

  if (params.is != null) {
    return { ok: ids.includes(String(params.is)), value: ids };
  }

  const min = params.min ?? 1;
  return { ok: ids.length >= min, value: ids };
};
