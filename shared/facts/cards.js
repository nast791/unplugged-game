import { findPlayer, playerRefOf, zoneCards } from '#shared/helpers/base.js';
import { cardHasTag, cardKey, cardUiView } from '#shared/helpers/cards.js';

const ZONES = ['deck', 'hand', 'discard'];

const contextPlayerId = ctx => ctx.playerId ?? ctx.player?.id ?? ctx.state?.turn?.playerId;

/**
 * CARDS — карты игрока в зоне по фильтру. Отвечает на вопросы вида «сколько карт с меткой `shard`
 * лежит в сбросе» — на этом стоит вся механика осколков Снежной королевы.
 * params: { of, zone, tag, type, min, max }
 * `of` — чей сброс/колода/рука (по умолчанию своя); `zone` — `discard` (по умолчанию), `deck`, `hand`;
 * `tag` — метка карты (её заводит пак героя, `shared/helpers/cards.js`), `type` — тип карты;
 * `min`/`max` считают число подходящих карт, `value` — всегда список карт.
 * `count: true` отдаёт в `value` число карт, а не список: «урон, равный числу карт эффектов в сбросе».
 * `limit` берёт верхние `limit` карт колоды (у колоды верх — конец массива), `exclude` выбрасывает
 * карты по ключу: так «посмотрите 2 верхние карты» становится списком кандидатов окна выбора.
 * Элемент списка годится прямо в `candidates` окна `kind: 'options'`: `optionId` — ключ копии
 * (им же карта уходит в сброс через `SET_CARDS { cardIds }`), `title` — название, `bonus` — усиление.
 * Так карта вида «посмотрите руку противника и выберите карту» открывает окно по чужой руке.
 */
export const CARDS = (ctx, params = {}) => {
  // `of` принимает роль, id игрока, объект факта `FIGHTERS` или id бойца — «рука его владельца»
  const playerId = playerRefOf(ctx.state, params.of) ?? contextPlayerId(ctx);
  const player = findPlayer(ctx.state, playerId);
  const zoneName = params.zone == null ? 'discard' : String(params.zone);
  if (!player || !ZONES.includes(zoneName)) return { ok: false, value: [] };

  const excluded = new Set(
    (Array.isArray(params.exclude) ? params.exclude : [params.exclude])
      .filter(value => value != null)
      .map(value => String(value?.cardId ?? value)),
  );
  const cards = zoneCards(player[zoneName])
    .filter(card => cardHasTag(card, params.tag))
    .filter(card => params.returnable !== true || card?.noReturn !== true)
    .filter(card => !excluded.has(cardKey(card)));
  const limited =
    params.limit == null || zoneName !== 'deck'
      ? cards.slice(0, params.limit == null ? cards.length : Number(params.limit))
      : cards.slice(-Number(params.limit));
  const filtered =
    params.type == null ? limited : limited.filter(card => card?.type === String(params.type));

  const min = params.min ?? 0;
  const max = params.max == null ? Infinity : Number(params.max);
  const ok = filtered.length >= Number(min) && filtered.length <= max;

  if (params.count === true) return { ok, value: filtered.length };

  return {
    ok,
    value: filtered.map(card => cardUiView(card, { zone: zoneName, ownerId: String(player.id) })),
  };
};

export default CARDS;
