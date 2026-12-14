#!/usr/bin/env node
/**
 * **Потолок подготовки** (§95.3): в какой доле решений в руке вообще есть карта с **позиционным** условием,
 * которое сейчас не выполнено. Это нулевая метрика будущей волны: если подготовка как вариант может
 * появиться только в X% решений, её потолок — X%, и никакие проценты «от всех» его не поднимут.
 *
 * Сканируются те же факты `FIGHTERS`, что читает `bot/play/decide.js: handSetupBonus` (подготовка под
 * карту): «свой рядом» (`adjacentTo`), «свой в той же области» (`areaOf`), «цель на земле» (`terrain`).
 * Условие считается выполненным, если оно уже выполнено **сейчас**; иначе карта ждёт подготовки.
 *
 * Это **верхняя граница**: считается по руке, а не по тому, существует ли клетка/действие, которое условие
 * выполнит. Реальный потолок ниже.
 *
 *   node bot/tools/prep-ceiling.js --games=40
 */
import { playDuel } from '../play/duel.js';
import { actionsFor } from '../play/decide.js';
import { handSetupBonus } from '../play/decide.js';
import { heroAreaCells } from '../play/features.js';
import { cardById, matchups, heroIds as pool } from '../play/pool.js';
import { numberArg, stringArg } from '../learn/args.js';

const games = Math.max(1, numberArg('games', 40));
const sampleEvery = Math.max(1, numberArg('step-every', 5));
const policy = stringArg('policy', 'trade');
const seed = Math.max(1, numberArg('seed', 1));

const terrainOf = (state, cellId) => {
  const node = (state.map?.nodes ?? []).find(entry => String(entry.id) === String(cellId));
  const list = Array.isArray(node?.terrain) ? node.terrain : [node?.terrain];
  return new Set(list.filter(Boolean).map(String));
};

/** Позиционные условия карт руки, которые сейчас не выполнены. */
const waitingConditions = (state, playerId) => {
  const player = (state.players ?? []).find(entry => String(entry.id) === String(playerId));
  const own = (player?.fighters ?? []).filter(fighter => (Number(fighter.currentHp) || 0) > 0);
  const hero = own.find(fighter => String(fighter.type) === 'hero') ?? null;
  const others = own.filter(fighter => String(fighter.id) !== String(hero?.id));
  const runner = own.find(
    fighter =>
      String(fighter.type) !== 'hero' && fighter.currentPosition != null,
  );
  void runner;
  const neighbors = new Set();
  const node = (state.map?.nodes ?? []).find(entry => String(entry.id) === String(hero?.currentPosition));
  for (const id of node?.neighbors ?? []) neighbors.add(String(id));
  const area = new Set(heroAreaCells(state, playerId));

  const allFighters = (state.players ?? []).flatMap(entry => entry.fighters ?? []);
  let waiting = 0;
  for (const card of player?.hand?.cards ?? []) {
    for (const rule of cardById(card?.id)?.rules ?? []) {
      for (const fact of [...(rule.when ?? []), ...(rule.any ?? []).flat()]) {
        if (String(fact?.fact ?? '') !== 'FIGHTERS') continue;
        const params = fact?.params ?? {};
        if (params.adjacentTo != null && params.terrain == null) {
          const met = others.some(fighter => neighbors.has(String(fighter.currentPosition)));
          if (!met) waiting += 1;
        } else if (params.areaOf != null) {
          const met = others.some(
            fighter =>
              fighter.currentPosition != null &&
              area.has(String(fighter.currentPosition)) &&
              String(fighter.currentPosition) !== String(hero?.currentPosition),
          );
          if (!met) waiting += 1;
        } else if (params.terrain != null) {
          const wanted = String(params.terrain);
          const met = allFighters.some(
            fighter =>
              fighter.currentPosition != null && terrainOf(state, fighter.currentPosition).has(wanted),
          );
          if (!met) waiting += 1;
        }
      }
    }
  }
  return waiting;
};

let decisions = 0;
let waiting = 0;
let offeredSetup = 0;
const setupWeights = { handSetup: 1, setupAdjacent: 1, setupSameArea: 1, setupTargetTerrain: 1 };
for (let index = 0; index < games; index += 1) {
  const pair = matchups(pool)[index % matchups(pool).length];
  playDuel({
    seed: seed + Math.floor(index / matchups(pool).length),
    heroA: pair.heroA,
    heroB: pair.heroB,
    policy,
    policyB: policy,
    onStep: ({ step, state, playerId }) => {
      if (step % sampleEvery !== 0) return;
      const options = actionsFor(state, playerId, { policy });
      const offered = options.filter(entry => Number(entry.weight) > 0);
      const entries = (offered.length > 0 ? offered : options).filter(entry => entry?.action != null);
      if (entries.length < 2) return;
      decisions += 1;
      const count = waitingConditions(state, playerId);
      if (count > 0) {
        waiting += 1;
      }
      // второй, более узкий потолок: уже сейчас есть **предложенный вариант-ход**, который готовит карту
      const me = (state.players ?? []).find(player => String(player.id) === String(playerId));
      const setup = entries.some(entry => {
        const action = entry.action;
        if (action?.kind !== 'cell' || action?.fighterId == null) return false;
        const fighter = (me?.fighters ?? []).find(entryFighter => String(entryFighter.id) === String(action.fighterId));
        if (fighter == null) return false;
        return handSetupBonus(state, playerId, fighter, action.id, setupWeights) > 0;
      });
      if (setup) offeredSetup += 1;
    },
  });
}

const share = value => ((value / Math.max(1, decisions)) * 100).toFixed(1);
console.log(
  `решений ${decisions}; в руке есть карта с невыполненным позиционным условием: ${waiting} (${share(waiting)}%) — верхняя граница потолка подготовки\n` +
    `ход-подготовка есть среди предложенных вариантов: ${offeredSetup} (${share(offeredSetup)}%) — тот же потолок в перечислении`,
);
