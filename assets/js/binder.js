// Store owns availability and inventory requests. Reflect its current state.
(() => {
  const binder = document.querySelector('.binder');
  const tools = binder.querySelector('.album-tools');
  const cards = [...binder.querySelectorAll('[data-store-product-card]')];
  const empty = binder.querySelector('[data-binder-empty]');
  function filter() {
    const selected = tools.querySelector('[data-stock][aria-pressed=true]').dataset.stock;
    let visible = 0;
    for (const card of cards) {
      const state = card.querySelector('[data-store-availability]').dataset.storeInventoryState;
      const sold = state === 'unavailable';
      card.hidden = selected === 'sold' ? !sold : selected === 'available' && (sold || state === 'pending');
      if (!card.hidden) visible++;
    }
    empty.hidden = visible > 0;
  }
  tools.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    button.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === button));
    if (button.dataset.view) binder.classList.toggle('work-mat', button.dataset.view === 'mat');
    else filter();
  });
  new MutationObserver(filter).observe(binder, {attributes: true, subtree: true, attributeFilter: ['data-store-inventory-state']});
  filter();
  tools.hidden = false;
})();
