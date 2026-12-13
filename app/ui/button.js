export default {
  button:
    'inline-flex items-center justify-center gap-8 rounded-4 border-2 border-transparent px-20 py-10 text-18 font-medium transition-colors select-none disabled:cursor-not-allowed disabled:opacity-40',
  button_primary: 'bg-accent text-app hover:bg-accent-hover',
  button_secondary: 'border-line bg-surface/70 text-ink hover:border-dim',
  // золотая кнопка в духе табов: тонкая золотая рамка и мягкий градиент вместо акцентной заливки
  button_gold:
    'border border-gold-soft/70 bg-gradient-to-b from-gold-light/40 via-gold-soft/20 to-gold-soft/8 px-24 py-12 text-20 font-normal text-ink hover:border-gold-soft hover:from-gold-light/45 hover:via-gold-soft/25 hover:to-gold-soft/12',
  button_ghost: 'text-dim hover:text-ink',
  button_menu:
    'border-line/60 text-ink/80 hover:border-accent hover:bg-accent hover:text-app focus-visible:border-accent focus-visible:bg-accent focus-visible:text-app h-52 py-0 w-full',
  button_party:
    'party-menu-item relative flex h-60 w-full items-center justify-center rounded-7 border-2 px-17 py-0 text-22 font-light transition-[filter,color,box-shadow] select-none disabled:opacity-40',
  button_danger: 'bg-danger text-app hover:opacity-90',
  // «Закрыть»/«Закончить действие» в окне битвы: тонкая золотая рамка и тёплое свечение
  // (двухслойный фон — класс `.battle-action`, `app/assets/styles.css`)
  button_battle:
    'rounded-8 border-1 font-light text-cream shadow-[inset_0_1px_0_rgba(255,240,210,0.20),inset_0_-4px_8px_rgba(0,0,0,0.35),0_0_calc(var(--spacing)*10)_0_rgba(233,207,151,0.45),0_0_calc(var(--spacing)*26)_0_rgba(233,207,151,0.22)] hover:text-white hover:shadow-[inset_0_1px_0_rgba(255,245,220,0.3),inset_0_-4px_8px_rgba(0,0,0,0.3),0_0_calc(var(--spacing)*12)_0_rgba(233,207,151,0.6),0_0_calc(var(--spacing)*30)_0_rgba(233,207,151,0.3)]',
  button_icon: 'px-10 py-10',
  button_block: 'w-full',
  button_loading: 'pointer-events-none',
  spinner: 'size-18 shrink-0 animate-spin rounded-full border-4 border-line border-t-accent',
};
