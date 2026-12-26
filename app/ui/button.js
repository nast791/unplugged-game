const METAL_BASE =
  'party-menu-item relative flex items-center justify-center rounded-7 border-2 transition-[filter,color,box-shadow]';

export default {
  button:
    'inline-flex items-center justify-center gap-8 rounded-4 border-2 border-transparent px-20 py-10 text-18 font-medium transition-colors select-none disabled:cursor-not-allowed disabled:opacity-40',
  button_primary: 'bg-accent text-app hover:bg-accent-hover',
  button_secondary: 'border-line bg-surface/70 text-ink hover:border-dim',
  button_cancel:
    'group relative inline-flex items-center justify-center rounded-7 border-1 border-[#4A5362]/80 bg-gradient-to-b from-[#232830] via-[#1A1E24] to-[#13161B] px-24 py-12 text-20 font-normal tracking-wide text-[#D6DCE5] shadow-[inset_0_calc(var(--spacing)*1)_0_rgba(215,228,248,0.16),0_calc(var(--spacing)*2)_calc(var(--spacing)*8)_rgba(0,0,0,0.35)] transition-all duration-200 hover:border-[#6B778C] hover:from-[#2A303A] hover:to-[#171B21] hover:text-[#F3F5F8] hover:shadow-[inset_0_calc(var(--spacing)*1)_0_rgba(225,236,255,0.24),0_0_calc(var(--spacing)*14)_rgba(148,168,198,0.12)] active:scale-[0.99]',
  button_silver: `${METAL_BASE} px-24 py-12 text-20 font-normal`,
  button_bronze: `${METAL_BASE} party-menu-item--bronze px-24 py-12 text-20 font-normal`,
  button_gold: `${METAL_BASE} party-menu-item--gold border-transparent px-24 py-12 text-20 font-normal`,
  button_ghost: 'text-dim hover:text-ink',
  button_menu:
    'border-line/60 text-ink/80 hover:border-accent hover:bg-accent hover:text-app focus-visible:border-accent focus-visible:bg-accent focus-visible:text-app h-52 py-0 w-full',
  button_party: `${METAL_BASE} h-60 w-full px-17 py-0 text-22 font-light`,
  button_danger: 'bg-brick text-app hover:opacity-90',
  button_icon: 'px-10 py-10',
  button_block: 'w-full',
  button_label: 'relative z-10',
  button_loading: 'pointer-events-none',
  spinner: 'size-18 shrink-0 animate-spin rounded-full border-4 border-line border-t-gold-soft',
};
