import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { actions } from '#shared/actions/index.js';
import { isMoment } from '#shared/constants/moments.js';
import { facts } from '#shared/facts/registry.js';
import { runSkillMoment } from '#shared/skills/run.js';
import { heroes } from '../../../server/content/index.js';
import { createState, PHASES, player } from '../../fixtures/state.js';

/**
 * Страж умений: одно место на всех героев вместо повторения контракта в каждом файле.
 *
 * Своих ожиданий о том, «как должно работать», здесь нет — их держит сценарный файл героя
 * (`tests/unit/skills/<герой>.test.js`). Этот страж проверяет то, что легко забыть при добавлении или
 * правке героя: контракт `skill` в паке, моменты из `shared/constants/moments.js`, действия и факты из
 * реестров (опечатка в `SET_*`/факте иначе тихо делает умение мёртвым) и обязательный файл теста
 * (правило — `.docs/testing.md`). Новый герой попадает под проверки сам, без правок этого файла.
 */
const SKILLS_DIR = join(process.cwd(), 'tests/unit/skills');

const packsWithSkill = Object.entries(heroes).filter(([, pack]) => pack.skill != null);

/** Условия правила одним списком: `when` плюс ветки `any` (срабатывает первая подошедшая). */
const conditionsOf = rule => [...(rule.when ?? []), ...(rule.any ?? []).flat()];

describe('умения героев: контракт пака', () => {
  it('способность объявлена правильно: type, свой боец, title, text, непустые правила', () => {
    for (const [id, pack] of packsWithSkill) {
      const { skill } = pack;

      expect(skill.id, id).toBeTruthy();
      expect(skill.type, id).toBe('skill');
      // способность принадлежит бойцу своего пака: `fighter` — id героя или его помощника
      const fighterIds = [...pack.heroes, ...(pack.assistants ?? [])].map(entry => entry.id);
      expect(fighterIds, id).toContain(skill.fighter);
      expect(String(skill.title ?? '').length, id).toBeGreaterThan(0);
      expect(String(skill.text ?? '').length, id).toBeGreaterThan(0);
      expect(Array.isArray(skill.rules), id).toBe(true);
      expect(skill.rules.length, id).toBeGreaterThan(0);
    }
  });

  it('правила используют только известные моменты, действия и факты', () => {
    for (const [id, pack] of packsWithSkill) {
      for (const rule of pack.skill.rules) {
        expect(isMoment(rule.moment), `${id}: момент ${rule.moment}`).toBe(true);
        // текст правила печатается в окне выбора без префикса момента (`rule-texts.test.js` — про карты)
        expect(String(rule.text ?? '').length, `${id}: текст ${rule.moment}`).toBeGreaterThan(0);
        expect(Array.isArray(rule.then), `${id}: ${rule.moment}`).toBe(true);

        for (const step of rule.then) {
          expect(Object.hasOwn(actions, step.action), `${id}: действие ${step.action}`).toBe(true);
        }
        for (const condition of conditionsOf(rule)) {
          expect(Object.hasOwn(facts, condition.fact), `${id}: факт ${condition.fact}`).toBe(true);
        }
      }
    }
  });

  it('каждый момент способности движок прогоняет без падения', () => {
    for (const [id, pack] of packsWithSkill) {
      const moments = [...new Set(pack.skill.rules.map(rule => rule.moment))];

      for (const moment of moments) {
        const state = createState({ phase: PHASES.turn });
        player(state, '0').skill = structuredClone(pack.skill);

        // правило могло не сработать (условия не выполнены) — проверяется не эффект, а то, что движок
        // не падает на самом паке: неизвестный момент или действие сюда не доходят
        expect(() => runSkillMoment(state, '0', moment), `${id}: ${moment}`).not.toThrow();
      }
    }
  });

  it('у каждого героя со способностью есть свой тест — и наоборот', () => {
    const files = readdirSync(SKILLS_DIR).filter(name => name.endsWith('.test.js'));
    // `run.test.js` — прогон правил как таковой, он не про героя
    const expected = ['run.test.js', ...packsWithSkill.map(([id]) => `${id}.test.js`)];

    expect(files.sort()).toEqual(expected.sort());
  });
});
