export default {
  flag_wrap: 'relative shrink-0',
  // Тень у начала флажка: едва заметное затемнение внутри, у самой верхней кромки, а не полоса.
  flag_top_shadow:
    'pointer-events-none absolute inset-x-0 top-0 h-6 bg-gradient-to-b from-black/20 via-black/8 to-transparent',
  // Контактная тень под уголком флажка: эллипс на арте под вырезом.
  flag_shadow:
    'pointer-events-none absolute -bottom-3 left-1/2 h-6 w-24 -translate-x-1/2 rounded-full bg-black/55 blur-10',
  // Тонкая серая рамка, как у гекса героя (`dim → gray → app`), сверху кромки нет — флажок от шапки.
  flag_frame:
    'flag-clip relative bg-gradient-to-b from-dim via-gray to-app px-1 pt-0 pb-1 drop-shadow-[0_calc(var(--spacing)*8)_calc(var(--spacing)*18)_rgba(0,0,0,0.55),0_0_calc(var(--spacing)*4)_rgba(0,0,0,0.45)]',
  flag_body: 'flag-clip bg-surface-2 relative flex w-40 flex-col items-center gap-6 px-4 pt-8 pb-14',
  flag_sheen:
    'pointer-events-none absolute inset-0 bg-gradient-to-b from-white/15 via-transparent to-app/55',
  icon: 'text-white size-20! shrink-0',
  value: 'text-16 relative leading-none font-semibold text-ink lining-nums',
  value_down: 'text-danger',
  value_up: 'text-success',
};
