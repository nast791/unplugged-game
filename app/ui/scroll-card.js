// Скролл текста карты — та же вторая тонкая рамка карты: волосяная полоса в её тоне (`--card-line`),
// а не светлый жёлоб пресета `app/ui/scroll.js`. Курсор — рука захвата: полоса тянется мышью,
// поэтому при нажатии она сжимается (`cursor-grabbing`)
export default {
  scroll_root: 'relative flex min-h-0 flex-1 flex-col overflow-hidden',
  scroll_viewport: 'size-full overscroll-contain pr-8',
  scrollbar_y: 'm-2 flex w-1 cursor-grab justify-center rounded-8 bg-transparent',
  thumb_y:
    'relative w-full! cursor-grab rounded-8 bg-[var(--card-line)] transition-colors hover:bg-dim active:cursor-grabbing',
  scrollbar_x: 'flex h-1 items-center rounded-8 bg-app/40 transition-colors',
  thumb_x: 'relative h-full! rounded-8 bg-dim/50 transition-colors hover:bg-dim',
  scroll_corner: '',
};
