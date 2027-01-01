import { listAssistantModels, TEXT_MODELS } from './providers.js';

const field = id => document.getElementById(id);
const input = field('assistantModel');
const keyField = field('assistantKey');
const providerField = field('assistantProvider');
const picker = field('modelPicker');
const results = field('modelResults');
const list = field('modelList');
const status = field('modelStatus');
let catalog;
let showAll = false;
let activeOption;

function closeList() {
  results.hidden = true;
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');
  activeOption = null;
}

export function resetModelPicker() {
  catalog?.controller.abort();
  catalog = null;
  closeList();
  list.replaceChildren();
  status.textContent = '';
  input.placeholder = TEXT_MODELS[providerField.value];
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
    option.id = `model-option-${index}`;
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', 'false');
    option.dataset.model = id;
    let label = id;
    if (unsupported) {
      option.setAttribute('aria-disabled', 'true');
      label += ' · non supporta generateContent';
    } else if (id === input.placeholder) {
      label += ' · predefinito';
    }
    option.textContent = label;
    options.append(option);
  }
  list.replaceChildren(options);
  list.hidden = !matches.length;
  list.scrollTop = 0;
  status.textContent = catalog.message || (!matches.length ? 'Nessuna corrispondenza. Puoi inserire un ID a mano.' :
    `${matches.length} di ${catalog.models.length} modelli`);
}

async function load(provider, key) {
  catalog?.controller.abort();
  const controller = new AbortController();
  const fallback = [{ id: TEXT_MODELS[provider], unsupported: false }];
  const next = { provider, key, controller, models: key ? [] : fallback,
    message: key ? 'Caricamento dei modelli…' : 'Inserisci la chiave dell’assistente per vedere il catalogo completo.' };
  catalog = next;
  if (!key) return;
  try {
    next.models = await listAssistantModels(provider, key, controller.signal);
    next.message = next.models.length ? '' : 'Il servizio non ha restituito modelli per questa chiave.';
  } catch (error) {
    if (controller.signal.aborted) return;
    const reason = error.name === 'TypeError' || error.name === 'TimeoutError' ? 'Servizio non raggiungibile.' : error.message;
    next.failed = true;
    next.message = `${reason} Premi «Mostra tutti» per riprovare o inserisci un ID a mano.`;
    next.models = fallback;
  }
  if (catalog === next) render();
}

function openList(all = false, retry = false) {
  showAll = all;
  results.hidden = false;
  input.setAttribute('aria-expanded', 'true');
  const provider = providerField.value;
  const key = keyField.value.trim();
  if (!catalog || catalog.provider !== provider || catalog.key !== key || (retry && catalog.failed)) void load(provider, key);
  render();
}

function choose(option) {
  if (!option || option.getAttribute('aria-disabled') === 'true') return;
  input.value = option.dataset.model;
  input.focus();
  closeList();
}

keyField.addEventListener('input', resetModelPicker);
input.addEventListener('focus', () => openList());
input.addEventListener('click', () => { if (results.hidden) openList(); });
input.addEventListener('input', () => openList());
field('showModels').addEventListener('click', () => {
  input.focus();
  openList(true, true);
});
list.addEventListener('mousedown', event => { if (event.target.closest('[role=option]')) event.preventDefault(); });
list.addEventListener('click', event => choose(event.target.closest('[role=option]')));
// The list is inline. Closing on pointer-induced blur would move the Save
// button between mousedown and mouseup, swallowing the user's click.
document.addEventListener('click', event => {
  if (!results.hidden && !picker.contains(event.target)) closeList();
});
picker.addEventListener('keydown', event => {
  if (event.key === 'Tab') closeList();
});
input.addEventListener('keydown', event => {
  if (event.isComposing) return;
  if (event.key === 'Escape' && !results.hidden) {
    event.preventDefault();
    closeList();
  } else if (event.key === 'Enter' && activeOption) {
    event.preventDefault();
    choose(activeOption);
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (results.hidden) openList();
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
