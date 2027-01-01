import { defaultFalEndpoint } from './fal-endpoints.js';
import { resolveFalEndpoint } from './providers.js';

export function initFalField(role, input, status, onEdit, onRecognized) {
  let current;
  const lookups = new WeakMap();

  function describe(endpoint) {
    if (!endpoint.input) return 'Incolla il link o scrivi l’ID. Lo schema viene verificato senza usare la chiave.';
    return `Endpoint riconosciuto: ${endpoint.id} · ${endpoint.input} → ${endpoint.output}.` +
      (role === 'assistant' && !endpoint.model ? ' Questo endpoint non richiede un modello interno.' : '');
  }

  async function check(selection) {
    if (!selection.input) {
      if (current === selection) status.textContent = 'Verifica dello schema fal.ai…';
      if (!lookups.has(selection)) {
        const lookup = resolveFalEndpoint(role, selection).then(endpoint => Object.assign(selection, endpoint));
        lookups.set(selection, lookup);
      }
      try { await lookups.get(selection); }
      catch (error) {
        if (current === selection) status.textContent = error.message;
        throw error;
      } finally { lookups.delete(selection); }
    }
    if (current === selection) {
      input.value = selection.id;
      status.textContent = describe(selection);
      onRecognized();
    }
  }

  // A paste is recognized immediately. Typed IDs are checked on blur or Save,
  // rather than requesting a schema for each keystroke.
  input.addEventListener('input', event => {
    if (!current) return;
    current = { id: input.value.trim() || defaultFalEndpoint[role] };
    onEdit(current);
    status.textContent = describe(current);
    onRecognized();
    if (event.inputType === 'insertFromPaste') void check(current).catch(() => {});
  });
  input.addEventListener('change', () => { if (current) void check(current).catch(() => {}); });
  return {
    show(selection) {
      current = selection;
      if (!selection) return;
      input.value = selection.id;
      status.textContent = describe(selection);
    },
    check,
  };
}
