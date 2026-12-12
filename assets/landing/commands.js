(() => {
  const toolbar = document.querySelector('.cmd-toolbar');
  const search = toolbar.querySelector('input');
  const filters = toolbar.querySelectorAll('[data-filter]');
  const cards = document.querySelectorAll('.cmd-grid article');
  const results = document.querySelector('#cmd-results');
  let category = '';

  function filter() {
    const query = search.value.trim().toLowerCase();
    let count = 0;
    for (const card of cards) {
      card.hidden = (category !== '' && card.dataset.category !== category)
        || !card.textContent.toLowerCase().includes(query);
      if (!card.hidden) count++;
    }
    results.textContent = count === 0 ? 'No commands found. Try another search or category.'
      : category || query ? `${count} of ${cards.length} commands` : '';
  }

  for (const button of filters) {
    button.addEventListener('click', () => {
      category = button.dataset.filter;
      for (const item of filters) item.setAttribute('aria-pressed', String(item === button));
      filter();
    });
  }
  search.addEventListener('input', filter);
  toolbar.hidden = false;
  filter();
})();
