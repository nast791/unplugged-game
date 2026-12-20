/**
 * Цены осей «угроза» — в **действиях**, а не в весах (`.docs/hero-balance.md` §88–§89).
 *
 * Здесь только мера: сколько **моих действий** отнимает его механика. Знак и перевод в сырые единицы
 * листа (`total -= ACTION_RAW * diff(...)`) живут в `bot/play/value.js: outsideWorth` — так цена и
 * лист не расходятся, а ручные цены остаются в одной шкале с `mechanicLoss`.
 *
 * Почему в действиях. Веса этих осей переворачивались от ретрейна к ретрейну (§84 → §86 → §87:
 * `swarmGap` −0,744 → −1,872, `statusDamage` −1,499 → −0,160, `handRisk` −0,540 → +0,032 → −0,412).
 * Мера «действие» от обучения не зависит: её задают правила пака и подсчёт карт.
 *
 * Четыре общих правила, чтобы цены не спорили друг с другом:
 * 1. **Одна карта = одно действие.** Карты играются, добираются и сбрасываются действиями, поэтому
 *    «потерял карту» и «потратил действие» — одна величина.
 * 2. **Урон переводится в действия ударом пака** (`capabilities.attack`): `hp / удар` — столько моих атак
 *    стоит столько-то здоровья. Тот же счёт, что у цены роя (`need = ceil(hp / удар)`).
 * 3. **Тело стоит половину действия**: тела не тратят действий героя, их шаг дешевле.
 * 4. **Запрет читается из реестра статусов** (`shared/constants/statuses.js`), а не из формулы героя:
 *    `forbids`, `attackRange`, `cardValueDelta`. Поэтому Дороти платит за заморозку шагом (обмен
 *    «Серебряные башмачки» от запретов не зависит — `SWAP_FIGHTERS { ignoreForbids: true }`), а не
 *    выдуманной потерей дальности.
 */
import { STATUS_IDS, hasStatus, statusOf } from '#shared/constants/statuses.js';
import { cardById } from './pool.js';
import { capabilitiesOf } from './capabilities.js';
import {
  attackHandsOf,
  healRiskOf,
  pressureRiskOf,
  statusRiskOfKind,
} from './counting.js';

const fightersOf = player => (player?.fighters ?? []).filter(fighter => (Number(fighter.currentHp) || 0) > 0);

/** Тип карты в руке: у карт из руки он есть не всегда, поэтому читается и по реестру контента. */
const typeOf = card => String(card?.type ?? cardById(card?.id)?.type ?? '');

const heroOf = player => fightersOf(player).find(fighter => String(fighter.type) === 'hero') ?? null;

/** Удар пака: им переводим урон и потерю значения карты в действия. */
const strikeOf = player => {
  const caps = capabilitiesOf(String(player?.heroId ?? ''));
  return Math.max(1, Number(caps.attack) || 3);
};

/**
 * Сколько действий отнимает **один** статус у **одного** моего бойца.
 *
 * - запрет движения (`frozen.forbids`: move/teleport) — потерянное действие движения; телепорт входит
 *   сюда же: это тот же слот действия, а не второй;
 * - `blinded` действия не отнимает: дальнику нужен лишний шаг сближения, и каждая боевая карта в руке
 *   теряет `cardValueDelta` значения — урон, переведённый в действия ударом пака.
 */
export const statusLossOf = (player, fighter, statusId) => {
  const status = statusOf(statusId);
  if (status == null || fighter == null) return 0;
  const hero = String(fighter.type) === 'hero';
  const heroWeight = hero ? 1 : 0.5;
  const strike = strikeOf(player);

  if ((status.forbids ?? []).includes('move')) return heroWeight;

  const rangeLoss = (Number(fighter.attackRange) || 1) > 1 ? heroWeight : 0;
  if (!hero) return rangeLoss;

  const combat = (player?.hand?.cards ?? []).filter(card =>
    ['attack', 'defense', 'hybrid'].includes(typeOf(card)),
  ).length;
  const valueLoss = (combat * Math.abs(Number(status.cardValueDelta) || 0)) / strike;
  return rangeLoss + valueLoss;
};

/**
 * **Применённые статусы** — сколько действий у меня уже отнято сейчас. До §89 этой стороны не было
 * вовсе: `statusPriceOf` считал только **будущий** риск (что у него в руке), а статус, уже стоящий на
 * моих бойцах, в листе почти ничего не стоил (выученные веса `frozen` 0,054 и `blinded` −0,133 при
 * масштабе признака ½ дают ≈0,05 hp за бойца).
 */
export const appliedStatusOf = (player) => {
  let total = 0;
  for (const fighter of fightersOf(player)) {
    for (const statusId of STATUS_IDS) {
      if (!hasStatus(fighter, statusId)) continue;
      total += statusLossOf(player, fighter, statusId);
    }
  }
  return total;
};

/**
 * **Будущие статусы** — ожидание по его руке: для каждого статуса, который есть в его паке, вероятность
 * (`counting.js: statusRiskOfKind`) умножается на потерю от этого статуса у моего героя.
 */
export const threatenedStatusOf = (state, player) => {
  const mine = heroOf(player);
  if (mine == null) return 0;
  let total = 0;
  for (const rival of (state?.players ?? []).filter(entry => String(entry.id) !== String(player?.id))) {
    const sources = capabilitiesOf(String(rival?.heroId ?? ''))?.threats?.status?.sources ?? [];
    const kinds = new Set(
      sources.map(source => String(source.status ?? '')).filter(id => statusOf(id) != null),
    );
    for (const statusId of kinds) {
      const risk = statusRiskOfKind(state, String(player?.id ?? ''), statusId, {
        heroId: rival?.heroId,
      });
      if (risk > 0) total += risk * statusLossOf(player, mine, statusId);
    }
  }
  return total;
};

/**
 * **Лечение соперника** — сколько моих действий отменяет его лечение за ход. Он лечит героя на
 * `healPower` hp, то есть мои удары на эти hp приходится повторить: `hp / мой удар` действий. Всё
 * считается из досье пака (`capabilities.healPower`) и остатка его колоды (`healRiskOf`), новой
 * константы нет — только тот же перевод hp в действия. Если лечение живёт в умении или предмете, а не
 * в карте, шанса «в руке» не бывает: берётся готовность ресурса (`threatOf.dose`, большее из двух).
 */
export const healOf = (state, player) => {
  const strike = strikeOf(player);
  let total = 0;
  for (const rival of (state?.players ?? []).filter(entry => String(entry.id) !== String(player?.id))) {
    const caps = capabilitiesOf(String(rival?.heroId ?? ''));
    const power = Number(caps?.healPower) || 0;
    if (power <= 0) continue;
    const risk = healRiskOf(state, String(player?.id ?? ''), { heroId: rival?.heroId });
    total += (risk * power) / strike;
  }
  return total;
};

/**
 * **Давление на руку** — сколько моих карт он отнимает за ход. Карта стоит действия, поэтому потеря
 * карты считается действием: лимит забирает всё сверх порога, сброс — одну карту. Пороги и механизмы
 * приходят из досье пака (`capabilities.js: emptyPressure`), шанс — из его остатка (`pressureRiskOf`).
 *
 * До §89 это был **признак** `handRisk` с выученным весом, и вес гулял: −0,54 → +0,03 → −0,41 → −0,558.
 */
export const handPressureOf = (state, player) => {
  const hand = (player?.hand?.cards ?? []).length;
  if (hand <= 0) return 0;
  let total = 0;
  for (const rival of (state?.players ?? []).filter(entry => String(entry.id) !== String(player?.id))) {
    const mechanisms = capabilitiesOf(String(rival?.heroId ?? ''))?.pressure ?? [];
    if (mechanisms.length === 0) continue;
    const risk = pressureRiskOf(state, String(player?.id ?? ''), { heroId: rival?.heroId });
    if (!(risk > 0)) continue;

    let cardsLost = 0;
    for (const mechanism of mechanisms) {
      if (mechanism.kind === 'limit') cardsLost += Math.max(0, hand - (Number(mechanism.threshold) || 0));
      else if (mechanism.kind === 'discard') cardsLost += 1;
    }
    // терять больше, чем есть в руке, нечего: два способа сброса — это не две карты из одной
    total += risk * Math.min(hand, cardsLost);
  }
  return total;
};

/**
 * **Риск остаться без ответа**: сколько моих действий стоит ожидаемый урон по герою, который не закрыть
 * защитой из руки. Первая атака закрывается лучшей защитой (`defense` / `hybrid`, по числу карты),
 * вторая — следующей; больше `rules.actionsPerTurn` атак за ход соперник не сделает. Вероятности — из
 * его остатка (`counting.js: attackHandsOf`), число атаки — среднее по остатку: чужая рука закрыта.
 * Как `lethalRiskOf`, дальность и позиция не входят: это цена **стоячей** опции, а не «удар в этот ход».
 * Карты, которыми нельзя защищаться, в запас не входят; без защиты рискует весь удар.
 *
 * Считается только защита **смотрящего**: его рука известна, чужие защиты не читаются (иначе оценка
 * смотрела бы в закрытую руку). Знак не берётся: мера возвращается потерей (действия ≥ 0), в сырые
 * единицы листа её переводит `value.js: defensePriceOf`.
 */
export const defenseRiskOf = (state, player) => {
  const hero = heroOf(player);
  const hp = Math.max(0, Number(hero?.currentHp) || 0);
  if (hero == null || hp <= 0) return 0;

  const defenses = (player?.hand?.cards ?? [])
    .filter(card => ['defense', 'hybrid'].includes(typeOf(card)))
    .map(card => Math.max(0, Number(card?.value) || 0))
    .sort((left, right) => right - left);

  const strike = strikeOf(player);
  let worst = 0;
  for (const hand of attackHandsOf(state, player?.id ?? '')) {
    let damage = 0;
    hand.chances.forEach((chance, index) => {
      const defense = defenses[index] ?? 0;
      damage += chance * Math.max(0, hand.mean - defense);
    });
    worst = Math.max(worst, Math.min(hp, damage));
  }
  return worst / strike;
};
