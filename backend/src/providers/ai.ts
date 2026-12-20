import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { istDate } from '../utils/time.js';
import { AppError } from '../utils/errors.js';

/** Thin Claude client over HTTPS (no SDK, so nothing new to install). The API key stays on the server and never reaches the browser. */
export interface AiTool { name: string; description: string; input_schema: Record<string, unknown> }
export interface AiMessage { role: 'user' | 'assistant'; content: string | any[] }
export interface AiReply { stop_reason: string; content: any[] }

const provider = (): 'anthropic' | 'groq' | null => (env.AI_PROVIDER === 'groq' && env.GROQ_API_KEY ? 'groq' : env.ANTHROPIC_API_KEY && env.AI_PROVIDER !== 'groq' ? 'anthropic' : env.GROQ_API_KEY ? 'groq' : null);
export const aiConfigured = () => !!provider() && env.AI_DAILY_CALL_LIMIT > 0;

// Cost ceiling: one counter per IST day, per process. Set AI_DAILY_CALL_LIMIT=0 to switch the model off entirely.
let day = istDate(); let used = 0;
function spend() {
  const today = istDate();
  if (today !== day) { day = today; used = 0; }
  if (used >= env.AI_DAILY_CALL_LIMIT) throw new AppError(503, 'AI_BUSY', 'The assistant is resting for today. Please use search for now.');
  used += 1;
}
export const aiCallsToday = () => ({ day, used, limit: env.AI_DAILY_CALL_LIMIT });

export async function callClaude(o: { system: string; messages: AiMessage[]; tools?: AiTool[]; maxTokens?: number }): Promise<AiReply> {
  const which = provider();
  if (!which) throw new AppError(503, 'AI_OFF', 'The assistant is not switched on yet.');
  spend();
  if (which === 'groq') return callGroq(o);
  let res: Response;
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: AbortSignal.timeout(25_000),
      headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY ?? '', 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: env.AI_MODEL, max_tokens: o.maxTokens ?? 700, system: o.system, messages: o.messages, ...(o.tools?.length ? { tools: o.tools } : {}) }),
    });
  } catch { throw new AppError(502, 'AI_FAILED', 'The assistant could not answer right now. Please try again.'); }
  if (!res.ok) {
    const j: any = await res.json().catch(() => ({}));
    logger.error({ status: res.status, type: j?.error?.type }, 'claude api rejected the request'); // never log prompts or answers
    throw new AppError(502, 'AI_FAILED', 'The assistant could not answer right now. Please try again.');
  }
  return (await res.json()) as AiReply;
}

// ---- Groq: OpenAI-compatible API. We translate to and from the Anthropic-shaped messages the rest of the app uses. ----
const toGroqMessages = (system: string, msgs: AiMessage[]) => {
  const out: any[] = [{ role: 'system', content: system }];
  for (const m of msgs) {
    if (typeof m.content === 'string') { out.push({ role: m.role, content: m.content }); continue; }
    if (m.role === 'assistant') {
      const text = m.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n');
      const calls = m.content.filter((b: any) => b.type === 'tool_use').map((b: any) => ({ id: b.id, type: 'function', function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }));
      out.push({ role: 'assistant', content: text || null, ...(calls.length ? { tool_calls: calls } : {}) });
    } else {
      for (const b of m.content) if (b.type === 'tool_result') out.push({ role: 'tool', tool_call_id: b.tool_use_id, content: String(b.content ?? '') });
    }
  }
  return out;
};

async function callGroq(o: { system: string; messages: AiMessage[]; tools?: AiTool[]; maxTokens?: number }): Promise<AiReply> {
  let res: Response;
  try {
    res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(25_000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.GROQ_API_KEY}` },
      body: JSON.stringify({ model: env.GROQ_MODEL, max_tokens: o.maxTokens ?? 700, messages: toGroqMessages(o.system, o.messages),
        ...(o.tools?.length ? { tools: o.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } })), tool_choice: 'auto' } : {}) }),
    });
  } catch { throw new AppError(502, 'AI_FAILED', 'The assistant could not answer right now. Please try again.'); }
  if (!res.ok) {
    const j: any = await res.json().catch(() => ({}));
    logger.error({ status: res.status, type: j?.error?.type }, 'groq api rejected the request'); // never log prompts or answers
    throw new AppError(502, 'AI_FAILED', 'The assistant could not answer right now. Please try again.');
  }
  const msg: any = ((await res.json()) as any)?.choices?.[0]?.message ?? {};
  const content: any[] = [];
  if (msg.content) content.push({ type: 'text', text: String(msg.content) });
  for (const c of msg.tool_calls ?? []) {
    let input: unknown = {}; try { input = JSON.parse(c.function?.arguments || '{}'); } catch { /* malformed arguments: run the tool with no filters */ }
    content.push({ type: 'tool_use', id: c.id, name: c.function?.name, input });
  }
  return { stop_reason: (msg.tool_calls ?? []).length ? 'tool_use' : 'end_turn', content };
}
