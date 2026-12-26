export const TAB_LABEL =
  'text-12 flex-1 border-b-2 px-6 py-8 leading-none font-semibold tracking-[0.06em] whitespace-nowrap uppercase';

export default {
  tabs_root: 'flex min-h-0 flex-col gap-12',
  // табы в одну строку: не влезли — горизонтальный скролл, а не перенос на вторую строку
  // (замечание владельца: «Ифрит» уезжал под ряд, и окно росло)
  tabs_list:
    'flex w-full flex-nowrap gap-4 overflow-x-auto overflow-y-hidden rounded-4 border-2 border-line bg-surface/60 p-4',
  tabs_trigger:
    'cursor-pointer rounded-2 px-16 py-8 text-16 whitespace-nowrap text-dim transition-colors hover:text-ink data-[state=active]:bg-surface-2 data-[state=active]:text-ink',
  tabs_list_indicator: 'relative',
  tabs_content: 'flex min-h-0 flex-1 flex-col',
  tabs_label: TAB_LABEL,
};
