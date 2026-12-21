import { describe, expect, it } from 'vitest';
import { genesOf, weightsFor } from '../../../bot/play/policy.js';

/**
 * Принятые эволюционные чемпионы (Анубис 500 партий, +7,6; Ева +5,6) должны работать в живых весах,
 * но не подменять замороженные эталоны и фаззер: `cards` обязан остаться без позиции, `economy`/`basic`
 * и `random` — прежними.
 */
describe('живые чемпионы генома', () => {
  it('гены принятых чемпионов доезжают до genesOf и живой политики', () => {
    expect(genesOf('anubis').stepAway).toBeCloseTo(6.413, 3);
    expect(genesOf('anubis').terrain).toBeCloseTo(5.427, 3);
    expect(genesOf('eva').cardValue).toBeCloseTo(1.327, 3);
    expect(genesOf('eva').guardFloor).toBe(0);

    const anubis = weightsFor('trade', { heroId: 'anubis', hand: 3, canDraw: true });
    expect(anubis.stepAway).toBeCloseTo(6.413, 3);
    expect(anubis.terrain).toBeCloseTo(5.427, 3);
    const eva = weightsFor('trade', { heroId: 'eva', hand: 3, canDraw: true });
    expect(eva.cardValue).toBeCloseTo(1.327, 3);
    expect(eva.guardFloor).toBe(0);
  });

  it('замороженные эталоны и фаззер чемпионов не получают', () => {
    expect(weightsFor('cards', { heroId: 'anubis' }).stepAway).toBe(0);
    expect(weightsFor('economy', { heroId: 'anubis' }).heroTarget).toBe(6);
    expect(weightsFor('basic', { heroId: 'anubis' }).heroTarget).toBe(1);
    expect(weightsFor('random', { heroId: 'eva' }).cardValue).toBe(0);
  });
});
