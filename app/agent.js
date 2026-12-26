// A single choice, streamed over Chat Completions. Never forward raw provider frames.
async function readTurn(response, emit, meter, structured) {
  if (!response.ok) throw Error(`MODEL_HTTP_${response.status}`);
  if (!response.body) throw Error('NO_STREAM');
  let buffer = '', text = '', finish, done = false;
  const calls = new Map();
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') { done = true; break; }
      const frame = JSON.parse(payload);
      if (frame.error) throw Error('MODEL_ERROR');
      if (typeof frame.model === 'string') meter.servedModel = frame.model;
      if (frame.usage) meter.usage = frame.usage;
      const choice = frame.choices?.[0];
      if (!choice) continue;
      const delta = choice.delta ?? {};
      if (delta.content) {
        text += delta.content;
        emit('assistant.delta', delta.content);
      }
      for (const part of delta.tool_calls ?? []) {
        if (!Number.isInteger(part.index) || part.index < 0 || part.index >= 8) throw Error('BAD_TOOL_INDEX');
        const item = calls.get(part.index) ?? { type: 'function', id: '', function: { name: '', arguments: '' } };
        if (part.id) item.id = part.id;
        item.function.name += part.function?.name ?? '';
        item.function.arguments += part.function?.arguments ?? '';
        calls.set(part.index, item);
      }
      if (choice.finish_reason) finish = choice.finish_reason;
    }
    if (done) break;
  }
  if (!done || finish !== (calls.size ? 'tool_calls' : 'stop')) throw Error('INCOMPLETE_STREAM');
  if (!structured && !calls.size && !text.trim()) throw Error('EMPTY_ANSWER');
  return { text, calls: [...calls.values()] };
}

export async function runAgent({ config, history, registry, card, emit = () => {}, usage = () => {},
  transport = fetch, signal = AbortSignal.timeout(60000) }) {
  const { key, base, model } = config;
  if (!key?.trim()) throw Error('NO_KEY');
  const url = new URL(base.replace(/\/+$/, '') + '/chat/completions');
  if (url.protocol !== 'https:') throw Error('INVALID_BASE');
  const messages = [...history];
  const tools = Object.values(registry).map(t => ({ type: 'function', function: t.schema }));
  let repairing = false;
  const ids = new Set();
  for (let round = 1; round <= 5; round++) {
    const meter = { round, model, usage: null };
    let result;
    try {
      const response = await transport(url, {
        method: 'POST', signal, redirect: 'error',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model, messages, stream: true,
          ...(repairing ? {} : { tools, tool_choice:'auto' }),
          ...(card ? { response_format:{type:'json_object'} } : {}),
          stream_options: { include_usage: true }, max_tokens: 768,
          ...(url.hostname === 'api.deepseek.com' ? { thinking: { type: 'disabled' } } : {}) })
      });
      result = await readTurn(response, emit, meter, !!card);
    } finally { usage(meter); }
    signal.throwIfAborted();
    if (repairing && result.calls.length) throw Error('BAD_TOOL_CALL');
    if (!result.calls.length) {
      if (card) {
        const checked = card.validate(result.text);
        if (checked.content) return checked;
        // Only a complete but invalid card is repairable. Never retry an unknown stream or a transport failure.
        const retry = !repairing && round < 5 && !signal.aborted;
        card.rejected(round, checked, retry);
        if (!retry) throw Error(checked.reason === 'UNCHANGED_CTA' ? 'UNCHANGED_CTA' : 'INVALID_CARD');
        repairing = true;
        // Keep the trusted context and tool results, not the rejected output. No second tool loop.
        messages.push({role:'user',content:'Regenerate the requested JSON card now. Validation: '+checked.reason+
          (checked.field ? ' ('+checked.field+')' : '')+'. Keep all merchant requirements. Use only the required JSON fields, nonempty strings, no links or commentary.'});
        continue;
      }
      messages.push({ role: 'assistant', content: result.text });
      return { text: result.text, messages };
    }
    messages.push({ role: 'assistant', content: result.text || null, tool_calls: result.calls });
    for (const { id, function: fn } of result.calls) {
      if (!id || ids.has(id) || ids.size >= 8 || !Object.hasOwn(registry, fn.name)) throw Error('BAD_TOOL_CALL');
      ids.add(id);
      emit('tool.started', fn.name);
      try {
        const args = JSON.parse(fn.arguments);
        const data = await registry[fn.name].execute(args);
        messages.push({ role: 'tool', tool_call_id: id, content: JSON.stringify(data) });
        emit('tool.completed', fn.name, registry[fn.name].summary?.(data));
      } catch (err) {
        emit('tool.failed', fn.name);
        throw err;
      }
    }
  }
  throw Error('ROUND_LIMIT');
}
