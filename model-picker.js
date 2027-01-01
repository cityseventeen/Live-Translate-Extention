import { listTaskModels } from './providers.js';

export function initModelPicker(picker, role) {
  const input = picker.querySelector('input');
  const results = picker.querySelector('.model-results');
  const list = results.querySelector('[role=listbox]');
  const status = results.querySelector('[role=status]');
  let provider, key, endpoint, catalog, activeOption;
  let showAll = false;

  function close() {
    results.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    activeOption = null;
  }

  function render() {
    if (results.hidden) return;
    const query = showAll ? '' : input.value.trim().toLowerCase();
    const matches = catalog.models.filter(model => model.id.toLowerCase().includes(query));
    activeOption = null;
    input.removeAttribute('aria-activedescendant');
    const options = document.createDocumentFragment();
    for (const [index, { id, unsupported }] of matches.entries()) {
      const option = document.createElement('li');
      option.id = `${list.id}-option-${index}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.dataset.model = id;
      let label = id;
      if (unsupported) {
        option.setAttribute('aria-disabled', 'true');
        label += ' · non supporta generateContent';
      } else if (id === input.placeholder) label += ' · predefinito';
      option.textContent = label;
      options.append(option);
    }
    list.replaceChildren(options);
    list.hidden = !matches.length;
    list.scrollTop = 0;
    const unit = role === 'asr' && provider === 'fal' ? 'esempi' : 'modelli';
    const empty = unit === 'esempi' ? 'Puoi incollare anche un endpoint che non compare tra gli esempi.' : 'Nessuna corrispondenza.';
    status.textContent = catalog.message || (matches.length ? `${matches.length} di ${catalog.models.length} ${unit}` : empty);
  }

  async function load() {
    catalog?.controller.abort();
    const controller = new AbortController();
    const next = { controller, models: input.placeholder ? [{ id: input.placeholder }] : [], message: 'Caricamento dei modelli…' };
    catalog = next;
    if (!key && provider !== 'openrouter' && provider !== 'fal') {
      next.message = 'Seleziona una chiave per vedere il catalogo completo.';
      return;
    }
    try {
      next.models = await listTaskModels(role, provider, key, controller.signal, endpoint);
      next.message = next.models.length ? '' : 'Il servizio non ha restituito modelli per questa chiave.';
    } catch (error) {
      if (controller.signal.aborted) return;
      const reason = error.name === 'TypeError' || error.name === 'TimeoutError' ? 'Servizio non raggiungibile.' : error.message;
      next.failed = true;
      next.message = `${reason} Premi «Mostra tutti» per riprovare.`;
    }
    if (catalog === next) render();
  }

  function open(all = false, retry = false) {
    if (!provider || provider === 'auto') return;
    showAll = all;
    results.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (!catalog || (retry && catalog.failed)) void load();
    render();
  }

  function choose(option) {
    if (!option || option.getAttribute('aria-disabled') === 'true') return;
    input.value = option.dataset.model;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.focus();
    close();
  }

  input.addEventListener('focus', () => open());
  input.addEventListener('click', () => { if (results.hidden) open(); });
  input.addEventListener('input', () => open());
  picker.querySelector('button').addEventListener('click', () => {
    input.focus();
    open(true, true);
  });
  list.addEventListener('mousedown', event => { if (event.target.closest('[role=option]')) event.preventDefault(); });
  list.addEventListener('click', event => choose(event.target.closest('[role=option]')));
  // Pointer-induced blur would move the Save button between mousedown and mouseup.
  document.addEventListener('click', event => { if (!results.hidden && !picker.contains(event.target)) close(); });
  picker.addEventListener('keydown', event => { if (event.key === 'Tab') close(); });
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape' && !results.hidden) {
      event.preventDefault();
      close();
    } else if (event.key === 'Enter' && activeOption) {
      event.preventDefault();
      choose(activeOption);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (results.hidden) open();
      const choices = Array.from(list.querySelectorAll('[role=option]:not([aria-disabled=true])'));
      if (event.key === 'ArrowUp') choices.reverse();
      const next = choices[choices.indexOf(activeOption) + 1] || activeOption;
      if (!next) return;
      activeOption?.setAttribute('aria-selected', 'false');
      activeOption = next;
      activeOption.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', activeOption.id);
      activeOption.scrollIntoView({ block: 'nearest' });
    }
  });

  return (nextProvider, nextKey, fallback, nextEndpoint) => {
    input.placeholder = fallback || '';
    if (nextProvider === provider && nextKey === key && nextEndpoint?.id === endpoint?.id) return;
    provider = nextProvider;
    key = nextKey;
    endpoint = nextEndpoint;
    catalog?.controller.abort();
    catalog = null;
    close();
    list.replaceChildren();
  };
}
