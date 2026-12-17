export default {
  modal_overlay: 'fixed inset-0 z-50 bg-app/78 backdrop-blur-16',
  // рамка и фон — как у «Меню партии» (`.party-menu-frame`), заголовок — как в шапке карточки героя
  modal_content:
    'party-menu-frame rounded-10 fixed top-1/2 left-1/2 z-50 flex max-h-[90dvh] w-1360 max-w-[calc(100dvw-48*var(--spacing))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden text-ink',
  modal_header: 'block p-0',
  modal_body: 'flex flex-col gap-20 px-24 pt-28 pb-28',
  modal_footer: 'block p-0',
  modal_error: 'text-16 text-brick mr-auto',
  modal_title: 'text-26 leading-none font-normal tracking-[0.12em] text-white uppercase',
  modal_description: 'text-16 text-dim',
};
