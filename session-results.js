// Questions and findings can both belong to sessions without a saved transcript.
export function sessionResults(selector, load, orderKey, emptyLabel, render) {
  let groups = new Map();
  let active = {};
  let revision = 0;
  const show = () => render(groups.get(selector.value) || [], selector.value);
  selector.addEventListener('change', show);

  async function refresh(preferred) {
    const version = ++revision;
    const rows = await load();
    if (version !== revision) return;
    rows.sort((a, b) => b.startedAt - a.startedAt || a[orderKey] - b[orderKey]);
    groups = new Map();
    if (active.id) groups.set(active.id, []);
    for (const row of rows) {
      if (!groups.has(row.sessionId)) groups.set(row.sessionId, []);
      groups.get(row.sessionId).push(row);
    }
    const key = preferred || selector.value;
    const options = Array.from(groups, ([id, items]) => new Option(id === active.id ?
      `In corso · ${active.title}` : `${new Date(items[0].startedAt).toLocaleString()} · ${items[0].title}`, id));
    selector.replaceChildren(...(options.length ? options : [new Option(emptyLabel, '')]));
    if (groups.has(key)) selector.value = key;
    show();
  }

  async function setSession(state) {
    const changed = state.id !== active.id;
    active = state;
    if (changed) await refresh(state.id);
  }
  return { refresh, setSession, show };
}
