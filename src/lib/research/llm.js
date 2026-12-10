// The one place that talks to a model. Everything else gets a `complete` function, so the tests run with a pretend model and no money is spent.
//
//   const llm = await makeLLM({ store, caps })       // uses ANTHROPIC_API_KEY (or the network proxy's credential) and the official SDK
//   const { json, usage } = await llm.json({ stage: 'extract', system, user, schema, maxTokens })
//
// Spending is checked BEFORE each call against the daily and monthly limits (research_usage), and recorded AFTER it, so a runner stops by itself at the limit.
import { MODELS, costMicros } from './constants.js';

export class SpendLimit extends Error { constructor(msg) { super(msg); this.name = 'SpendLimit'; } }
export class ModelRefused extends Error { constructor(msg) { super(msg); this.name = 'ModelRefused'; } }

export function modelFor(stage, env = process.env) {
  return (stage === 'extract' ? env.RESEARCH_MODEL_EXTRACT : env.RESEARCH_MODEL_WRITE) || MODELS[stage] || MODELS.write;
}

// complete({ model, system, user, schema, maxTokens, effort }) -> { text, usage: { in, out }, stop }
// This is the only code that knows the SDK. `client` can be given (tests, or a shared one).
export async function sdkComplete({ client, model, system, user, schema, maxTokens = 8000, effort = 'low' }) {
  const res = await client.messages.create({
    model,
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content: user }],
    output_config: { effort, format: { type: 'json_schema', schema } },
  });
  if (res.stop_reason === 'refusal') throw new ModelRefused(`the model declined (${res.stop_details?.category || 'no category'})`);
  if (res.stop_reason === 'max_tokens') throw new Error('the model ran out of room before it finished');
  const text = (res.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  return { text, usage: { in: res.usage?.input_tokens || 0, out: res.usage?.output_tokens || 0 }, stop: res.stop_reason };
}

export async function makeLLM({ store, caps = {}, complete, client, env = process.env, concurrency = 4 } = {}) {
  if (!complete) {
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    client = client || new Anthropic();   // ANTHROPIC_API_KEY, or the credential the environment provides
    complete = (a) => sdkComplete({ client, ...a });
  }
  let inflight = 0; const waiters = [];
  const slot = async () => { if (inflight >= concurrency) await new Promise((r) => waiters.push(r)); inflight++; };
  const free = () => { inflight--; waiters.shift()?.(); };
  const session = { requests: 0, tokensIn: 0, tokensOut: 0, costMicros: 0 };

  async function json({ stage, system, user, schema, maxTokens, effort }) {
    const model = modelFor(stage, env);
    if (store && caps.daily != null) {
      const { day, month } = await store.spend();
      if (day >= caps.daily * 1e6) throw new SpendLimit(`the daily spending limit ($${caps.daily}) is reached`);
      if (caps.monthly != null && month >= caps.monthly * 1e6) throw new SpendLimit(`the monthly spending limit ($${caps.monthly}) is reached`);
    }
    await slot();
    let out;
    try { out = await complete({ model, system, user, schema, maxTokens, effort }); } finally { free(); }
    const cost = costMicros(model, out.usage.in, out.usage.out);
    session.requests++; session.tokensIn += out.usage.in; session.tokensOut += out.usage.out; session.costMicros += cost;
    if (store) await store.recordUsage(model, out.usage.in, out.usage.out, cost);
    let parsed;
    try { parsed = JSON.parse(out.text); } catch { throw new Error('the model did not return valid JSON'); }
    return { json: parsed, usage: { in: out.usage.in, out: out.usage.out, cost, model } };
  }
  return { json, session };
}
