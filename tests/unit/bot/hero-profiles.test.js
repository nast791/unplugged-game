import { describe, expect, it } from 'vitest';
import { HERO_PROFILES, profileOf } from '../../../bot/play/hero-profiles.js';
import {
  CROWD_STEP,
  KEEP_DEFENSE,
  holdWeight,
  movementWeight,
  policies,
  weightsFor,
} from '../../../bot/play/policy.js';

/**
 * Профиль героя: числа, которыми один пак переопределяет веса политики. Проверяем две вещи — что профиль
 * действительно доезжает до весов (и только до своего героя) и что он не ломает чужих решений.
 * Числа профиля — гипотезы под механики пака, поэтому тесты держат не «красивое значение», а правила:
 * чужому герою ничего не достается, профиль перекрывает базу, гены остаются сильнее.
 */
describe('профиль героя', () => {
  it('у Ифрита, Дороти, Евы и Анубиса есть профиль, у остальных — нет', () => {
    expect(profileOf('ifrit')).toBe(HERO_PROFILES.ifrit);
    expect(profileOf('dorothy')).toBe(HERO_PROFILES.dorothy);
    expect(profileOf('eva')).toBe(HERO_PROFILES.eva);
    expect(profileOf('anubis')).toBe(HERO_PROFILES.anubis);
    expect(profileOf('unknown-hero')).toBeNull();
    expect(profileOf('')).toBeNull();
    expect(profileOf(undefined)).toBeNull();
  });

  it('профиль накладывается на веса политики: лава и удержание у Ифрита другие', () => {
    const base = weightsFor('greedy', {});
    const ifrit = weightsFor('greedy', { heroId: 'ifrit' });

    expect(base.terrain).toBe(5);
    expect(ifrit.terrain).toBe(HERO_PROFILES.ifrit.terrain);
    expect(ifrit.guard).toBe(HERO_PROFILES.ifrit.guard);
    expect(ifrit.spread).toBe(HERO_PROFILES.ifrit.spread);
    // «встать на лаву без смены дистанции» не должно перебивать удар: 9 против attack 10
    expect(ifrit.hold + ifrit.terrain).toBeLessThan(ifrit.attack);
  });

  it('профиль Дороти доезжает до весов: контакт, обмен, якорь, расстановка', () => {
    const dorothy = weightsFor('greedy', { heroId: 'dorothy' });
    const base = weightsFor('greedy', { heroId: 'anubis' });

    expect(dorothy.stepCloser).toBe(8);
    expect(dorothy.stepAway).toBe(4);
    expect(dorothy.swap).toBe(2);
    expect(dorothy.anchor).toBe(1);
    expect(dorothy.place).toBe(2);
    // обмен — её единственный способ менять дистанцию, поэтому он ценнее общего
    expect(dorothy.swap).toBeGreaterThan(base.swap);
    expect(dorothy.stepCloser).toBeGreaterThan(dorothy.stepAway);
  });

  it('профиль Евы доезжает до весов: сближение, стойка, риск и `handstill`', () => {
    const eva = weightsFor('trade', { heroId: 'eva' });
    const base = weightsFor('trade', { heroId: 'unknown-hero' });

    expect(eva.stepCloser).toBe(8);
    expect(eva.hold).toBe(5);
    expect(eva.exposed).toBe(3);
    expect(eva.handstill).toBe(0.5);
    // её сила — в контакте и в неподвижности: сближение дороже, стойка дешевле, чем у любого другого
    expect(eva.stepCloser).toBeGreaterThan(base.stepCloser);
    expect(eva.hold).toBeGreaterThan(base.hold);
    // риск выше общего: у неё 9 hp и нет ни одного тела-заслона
    expect(eva.exposed).toBeGreaterThan(base.exposed);
  });

  it('профиль Анубиса: покой дороже, шаг против карты «не двигался» дешевле', () => {
    const anubis = weightsFor('trade', { heroId: 'anubis' });
    const base = weightsFor('trade', { heroId: 'unknown-hero' });

    expect(anubis.hold).toBe(5);
    expect(anubis.handstill).toBe(0.5);
    // семь карт из тридцати включаются только в покое — стоять ему выгоднее общего случая
    expect(anubis.hold).toBeGreaterThan(base.hold);
    expect(anubis.handstill).toBeGreaterThan(0);
  });

  it('чужому герою чужой профиль не достается, и объект политики не портится', () => {
    const plain = weightsFor('greedy', { heroId: 'unknown-hero' });
    const ifrit = weightsFor('greedy', { heroId: 'ifrit' });

    expect(plain.terrain).toBe(5);
    expect(plain.spread).toBeUndefined();
    expect(plain.anchor).toBeUndefined();
    expect(plain.handstill).toBeUndefined();
    expect(ifrit).not.toBe(policies.greedy({}));
    // повторный вызов на чистой базе даёт те же числа: профиль не мутирует исходные веса
    expect(weightsFor('greedy', {}).terrain).toBe(5);
  });

  it('лишнее действие поднимает добор, пока рука пуста', () => {
    const short = weightsFor('trade', { heroId: 'ifrit', hand: 2, actionsLeft: 3 });
    const quiet = weightsFor('trade', { heroId: 'ifrit', hand: 2, actionsLeft: 1 });
    const full = weightsFor('trade', { heroId: 'ifrit', hand: 6, actionsLeft: 3 });

    expect(short.draw).toBeGreaterThan(quiet.draw);
    expect(short.draw).toBeGreaterThan(full.draw);
  });

  it('без профиля добор от лишнего действия не меняется', () => {
    const short = weightsFor('trade', { heroId: 'unknown-hero', hand: 2, actionsLeft: 3 });
    const quiet = weightsFor('trade', { heroId: 'unknown-hero', hand: 2, actionsLeft: 1 });

    expect(short.draw).toBe(quiet.draw);
  });
});

describe('пачка своих бойцов', () => {
  it('клетка вплотную к своим дешевле ровно на силу пачки', () => {
    const weights = { ...policies.greedy({}), spread: 1 };
    const clean = movementWeight(weights, { kind: 'closer' });
    const crowded = movementWeight(weights, { kind: 'closer', cluster: 2 });

    expect(clean - crowded).toBeCloseTo(CROWD_STEP * 2, 5);
  });

  it('без профиля штраф за пачку не включается', () => {
    const weights = policies.greedy({});

    expect(movementWeight(weights, { kind: 'closer', cluster: 2 })).toBe(
      movementWeight(weights, { kind: 'closer' }),
    );
  });

  it('держать место в пачке невыгодно, но вес не уходит в минус', () => {
    const weights = { ...policies.greedy({}), spread: 1 };

    expect(holdWeight(weights, { useful: true, cluster: 2 })).toBeLessThan(
      holdWeight(weights, { useful: true }),
    );
    expect(holdWeight(weights, { cluster: 9 })).toBe(0);
  });
});

describe('запас защит', () => {
  it('пара защит — это и есть порог: ниже него гибрид в атаку не идёт', () => {
    expect(KEEP_DEFENSE).toBe(3);
  });
});
