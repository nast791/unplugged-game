/**
 * Принятые эволюционные чемпионы (кампания 20–21.12.2026: 500 партий, `seed=2`, 12 генов, порог +5):
 * только изменённые гены, остальное — из `HERO_GENES`. Источник — `.data/evolution/<герой>.json`.
 * Накладываются как живой слой после профиля (`policy.js: withGenome`) и входят в `HERO_GENES`;
 * `BOT_GENE_*` и явный `setBotGenome` остаются сильнее.
 */
export const CHAMPION_GENES = {
  anubis: {
    stepAway: 6.413,
    cardIdle: 5.124,
    teleport: 1.658,
    heroTarget: 6.062,
    discardWorth: 0.873,
    reserveTarget: 3.315,
    damageHp: 1.756,
    terrain: 5.427,
  },
  eva: {
    cardValue: 1.327,
    guardFloor: 0,
  },
};

export default CHAMPION_GENES;
