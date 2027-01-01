export const falRouter = 'openrouter/router';
export const falTranscribers = ['fal-ai/whisper', 'fal-ai/wizper'];
export const routedJevModel = 'typesafe/jev-1.13';
export const defaultFalEndpoint = { assistant: falRouter, asr: falTranscribers[0], jev: `${falRouter}/decisions` };
const routerModel = { catalog: 'openrouter', required: true, fallback: 'openai/gpt-4o-mini' };

// A gallery/API link identifies a model. Neither it nor a server URL from its
// OpenAPI document is used as the destination of an authenticated request.
export function falEndpointId(value) {
  const invalid = 'Inserisci l’ID fal.ai oppure un link HTTPS alla pagina del modello o al suo endpoint fal.run.';
  let id = typeof value === 'string' ? value.trim() : '';
  if (/^(?:(?:www\.)?fal\.ai|(?:queue\.)?fal\.run)\//i.test(id)) id = 'https://' + id;
  if (/^https:\/\//i.test(id)) {
    let url;
    try { url = new URL(id); } catch { throw new Error(invalid); }
    if (url.username || url.password || url.port) throw new Error(invalid);
    if (['fal.ai', 'www.fal.ai'].includes(url.hostname)) {
      if (url.pathname === '/api/openapi/queue/openapi.json') id = url.searchParams.get('endpoint_id') || '';
      else {
        if (!url.pathname.startsWith('/models/')) throw new Error(invalid);
        id = url.pathname.slice('/models/'.length).replace(/\/(?:api|playground|llms\.txt)\/?$/, '');
      }
    } else if (['fal.run', 'queue.fal.run'].includes(url.hostname)) id = url.pathname.slice(1);
    else throw new Error(invalid);
  }
  id = id.replace(/\/$/, '');
  const parts = id.split('/');
  if (parts.length < 2 || !/^[a-z0-9][a-z0-9_-]*$/i.test(parts[0]) || parts.some(part => !/^[a-z0-9][a-z0-9_.-]*$/i.test(part)) ||
      parts.slice(2).some(part => ['requests', 'stream'].includes(part))) throw new Error(invalid);
  return id;
}

// Known contracts also keep existing 2.5 installations working offline.
export function builtInFalEndpoint(role, id) {
  if (role === 'asr' && falTranscribers.includes(id)) {
    return { id, input: 'audio_url', output: 'text', options: { task: 'transcribe', language: null } };
  }
  if (role === 'jev' && id === defaultFalEndpoint.jev) {
    return { id, input: 'state', output: 'answers', model: { catalog: 'decisions', required: false, fallback: routedJevModel } };
  }
  if (role === 'assistant') {
    if (id === falRouter) return { id, input: 'prompt', system: 'system_prompt', output: 'output', model: routerModel };
    // These documented OpenAI passthroughs deliberately have open object schemas.
    if (id === `${falRouter}/openai/v1/chat/completions`) return { id, input: 'messages', output: 'choices', model: routerModel };
    if (id === `${falRouter}/openai/v1/responses`) {
      return { id, input: 'input', system: 'instructions', output: 'output', format: 'responses', model: routerModel };
    }
  }
  return null;
}

function localSchema(spec, schema) {
  const seen = new Set();
  while (schema?.$ref) {
    const name = /^#\/components\/schemas\/([^/]+)$/.exec(schema.$ref)?.[1];
    if (!name || seen.has(name) || !Object.hasOwn(spec.components?.schemas || {}, name)) return {};
    seen.add(name);
    schema = spec.components.schemas[name];
  }
  return schema || {};
}

function variant(spec, schema, type) {
  const base = localSchema(spec, schema);
  return (base.anyOf || base.oneOf || [base]).map(item => localSchema(spec, item)).find(item =>
    item.type === type || (Array.isArray(item.type) && item.type.includes(type)));
}

export function readFalContract(role, id, spec) {
  const fail = reason => { throw new Error(`fal.ai · ${id}: ${reason}`); };
  const metaId = spec?.info?.['x-fal-metadata']?.endpointId;
  if (metaId && metaId !== id) fail('lo schema appartiene a un altro endpoint.');
  const paths = spec?.paths || {};
  let path = `/${id}`;
  if (!paths[path]?.post && metaId === id) {
    // Some gallery aliases have a different deployment name in their schema.
    const submissions = Object.keys(paths).filter(p => paths[p].post && !p.includes('/requests/'));
    if (submissions.length === 1) path = submissions[0];
  }
  const post = paths[path]?.post;
  const result = paths[`${path}/requests/{request_id}`]?.get?.responses?.['200'] || post?.responses?.['200'];
  const jsonSchema = content => localSchema(spec, content?.['application/json']?.schema);
  const input = jsonSchema(post?.requestBody?.content), output = jsonSchema(result?.content);
  if (!input.properties || !output.properties) fail('lo schema pubblico non descrive i campi della richiesta e del risultato.');
  function field(schema, names, type) {
    const matches = names.filter(name => variant(spec, schema.properties[name], type));
    return matches.find(name => schema.required?.includes(name)) || matches[0];
  }
  const contract = { id };
  if (role === 'jev') {
    const objectState = variant(spec, input.properties.state, 'object');
    const acceptsState = objectState || variant(spec, input.properties.state, 'string');
    if (!acceptsState || !variant(spec, input.properties.questions, 'object') || !variant(spec, output.properties.answers, 'object')) {
      fail('per i suggerimenti serve un endpoint Decisions con state, questions e answers.');
    }
    contract.input = 'state';
    contract.output = 'answers';
    if (!objectState) contract.textState = true;
  } else if (role === 'asr') {
    contract.input = field(input, ['audio_url', 'audio_file_url', 'audio', 'file_url', 'input_audio_url'], 'string');
    contract.output = field(output, ['text', 'transcription', 'transcript', 'transcribed_text', 'output'], 'string');
    if (!contract.input || !contract.output) fail('per trascrivere servono un ingresso audio e un risultato di testo.');
    const task = variant(spec, input.properties.task, 'string');
    if (task?.enum?.includes('transcribe') || task?.default === 'transcribe') contract.options = { task: 'transcribe' };
  } else {
    const messages = variant(spec, input.properties.messages, 'array');
    const item = localSchema(spec, messages?.items);
    const roles = variant(spec, item.properties?.role, 'string');
    const chat = roles && variant(spec, item.properties?.content, 'string') &&
      !(item.required || []).some(name => !['role', 'content'].includes(name)) &&
      (!roles.enum || ['user', 'assistant'].every(role => roles.enum.includes(role)));
    const prompt = field(input, ['prompt', 'input', 'text', 'query', 'user_prompt', 'question', 'message'], 'string');
    contract.input = chat && (!prompt || input.required?.includes('messages')) ? 'messages' : prompt;
    contract.output = field(output, ['output', 'text', 'response', 'answer', 'generated_text', 'output_text', 'result'], 'string');
    if (!contract.output) {
      const choices = variant(spec, output.properties.choices, 'array');
      const choice = localSchema(spec, choices?.items);
      const message = localSchema(spec, choice.properties?.message);
      if (variant(spec, message.properties?.content, 'string')) contract.output = 'choices';
    }
    if (!contract.input || !contract.output) fail('per le risposte servono un prompt o messaggi e un risultato di testo.');
    const system = field(input, ['system_prompt', 'system_instruction', 'instructions', 'system'], 'string');
    if (system) contract.system = system;
    else if (contract.input === 'messages' && roles.enum && !roles.enum.includes('system')) contract.instructUser = true;
  }
  const model = role !== 'asr' && variant(spec, input.properties.model, 'string');
  if (model) {
    contract.model = { required: !!input.required?.includes('model'), fallback: input.properties.model.default || model.default || '' };
    if (model.enum) contract.model.choices = model.enum.filter(choice => typeof choice === 'string');
  }
  const supplied = [contract.input, contract.system, contract.model && 'model', ...Object.keys(contract.options || {})];
  if (role === 'jev') supplied.push('questions');
  const missing = (input.required || []).filter(name => !supplied.includes(name));
  if (missing.length) fail(`richiede anche questi campi, che l’estensione non fornisce: ${missing.join(', ')}.`);
  return contract;
}

export function falInnerModel(endpoint, value) {
  const spec = endpoint.model;
  if (!spec) return '';
  const model = value || spec.fallback;
  if (!model && spec.required) throw new Error(`Indica il modello interno richiesto da ${endpoint.id}.`);
  if (model && spec.choices && !spec.choices.includes(model)) throw new Error(`Scegli uno dei modelli interni ammessi da ${endpoint.id}.`);
  return model;
}

export function falTextBody(endpoint, model, instruction, messages) {
  const body = {};
  const inner = falInnerModel(endpoint, model);
  if (inner) body.model = inner;
  if (endpoint.system) body[endpoint.system] = instruction;
  if (endpoint.format === 'responses') {
    body.input = messages;
    body.store = false;
  } else if (endpoint.input === 'messages') {
    if (endpoint.system) body.messages = messages;
    else if (endpoint.instructUser) body.messages = [{ ...messages[0], content: `${instruction}\n\n${messages[0].content}` }, ...messages.slice(1)];
    else body.messages = [{ role: 'system', content: instruction }, ...messages];
  } else {
    const history = messages.slice(0, -1);
    const prompt = (history.length ? `Cronologia della conversazione (JSON):\n${JSON.stringify(history)}\n\n` : '') + messages.at(-1).content;
    body[endpoint.input] = endpoint.system ? prompt : `${instruction}\n\n${prompt}`;
  }
  return body;
}

export function falResult(endpoint, data) {
  let text = data?.[endpoint.output];
  if (endpoint.output === 'choices') text = text?.[0]?.message?.content;
  if (endpoint.format === 'responses') {
    const output = Array.isArray(text) ? text : [];
    const parts = output.filter(item => item?.type === 'message' && Array.isArray(item.content))
      .flatMap(item => item.content).filter(part => part?.type === 'output_text' && typeof part.text === 'string');
    text = parts.length && (!data.status || data.status === 'completed') ? parts.map(part => part.text).join('\n') : null;
  }
  if (data?.error || data?.partial || typeof text !== 'string') {
    throw new Error(`fal.ai · ${endpoint.id}: risposta incompleta o priva del testo previsto (${endpoint.output}).`);
  }
  return text.trim();
}
