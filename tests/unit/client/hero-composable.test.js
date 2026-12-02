import { describe, expect, it } from 'vitest';
import { ref } from 'vue';
import { initialsOf } from '../../../app/composables/ui/useInitials.js';
import { useHero } from '../../../app/composables/ui/useHero.js';

describe('initialsOf', () => {
  it('берёт первые буквы первых двух слов', () => {
    expect(initialsOf('Снежная королева')).toBe('СК');
    expect(initialsOf('  анубис ')).toBe('А');
    expect(initialsOf('')).toBe('');
  });
});

describe('useHero', () => {
  it('отдаёт имя, портрет и инициалы одного героя', () => {
    const hero = ref({ name: 'Снежная королева', portrait: '/snow.webp' });
    const view = useHero(hero);

    expect(view.name.value).toBe('Снежная королева');
    expect(view.portrait.value).toBe('/snow.webp');
    expect(view.heroPortrait.value).toBe('/snow.webp');
    expect(view.hexPortrait.value).toBe('/snow.webp');
    expect(view.initials.value).toBe('СК');
    expect(view.locked.value).toBe(false);
  });

  it('большой арт героя перекрывает обычный портрет', () => {
    const view = useHero(() => ({
      name: 'Ева (Евлентий)',
      portrait: '/eva.webp',
      heroPortrait: '/hero.webp',
    }));

    expect(view.heroPortrait.value).toBe('/hero.webp');
  });

  it('отдельный кадр гекса перекрывает обычный портрет', () => {
    const view = useHero(() => ({
      name: 'Ева (Евлентий)',
      portrait: '/eva.webp',
      hexPortrait: '/eva-hex.webp',
    }));

    expect(view.hexPortrait.value).toBe('/eva-hex.webp');
  });

  it('закрытый герой помечен `locked`', () => {
    const view = useHero(() => ({ name: 'Анубис', locked: true }));

    expect(view.locked.value).toBe(true);
  });

  it('пустой портрет заменяет картинкой героя', () => {
    const view = useHero(() => ({ name: 'Анубис', portrait: '', image: '/anubis.webp' }));

    expect(view.portrait.value).toBe('/anubis.webp');
  });
});
