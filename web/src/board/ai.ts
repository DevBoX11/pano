import { lsGet, lsSet } from '@/lib/utils';
import { HABITATS } from './model';

/**
 * Yerel yapay zekâ (LM Studio). İstekler tarayıcıdan doğrudan kullanıcının bilgisayarına gider;
 * pano verisi web sunucusuna uğramaz.
 */
const LS = 'moganbox-pano-ai';
export type AiConfig = { base: string; model: string };
export const aiConfig: AiConfig = { base: 'http://localhost:1234', model: '' };
try {
  Object.assign(aiConfig, JSON.parse(lsGet(LS) || '{}'));
} catch {
  /* yok */
}
export const saveAiConfig = () => lsSet(LS, JSON.stringify(aiConfig));

const SYSTEM =
  'Sen küçük bağımsız bir oyun stüdyosunun tasarım asistanısın. Panodaki kartlar ekibin oyun fikirleri, görselleri ve notlarıdır; önerilerini onlara dayandır. Cevapların Türkçe, kısa, somut ve oyunda yapılabilir olsun.';

class AiError extends Error {
  constructor(
    msg: string,
    public status = 0,
  ) {
    super(msg);
  }
}

async function aiFetch(path: string, body?: unknown, signal?: AbortSignal) {
  const url = aiConfig.base.replace(/\/+$/, '') + path;
  const loop = /^https?:\/\/(localhost|127\.|\[::1\])/i.test(aiConfig.base);
  const init: RequestInit & { targetAddressSpace?: string } = {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    signal,
  };
  let res: Response;
  try {
    try {
      res = await fetch(url, { ...init, targetAddressSpace: loop ? 'loopback' : 'local' } as RequestInit);
    } catch (e: any) {
      if (e?.name === 'TypeError' && /enum|targetAddressSpace/i.test(e.message)) res = await fetch(url, init);
      else throw e;
    }
  } catch (e: any) {
    if (e?.name === 'AbortError') throw e;
    throw new AiError(
      'LM Studio\'ya ulaşılamadı. Sunucunun açık olduğunu ve Developer > Settings bölümünde "Enable CORS" seçeneğinin açık olduğunu kontrol et. Tarayıcı yerel ağ izni isterse izin ver.',
    );
  }
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new AiError(`Yapay zekâ sunucusu hata verdi (${res.status}). ${t.slice(0, 160)}`, res.status);
  }
  return res.json();
}

export async function aiModels(): Promise<string[]> {
  const r = await aiFetch('/v1/models');
  const models = ((r.data || []) as { id: string }[]).map(m => m.id).filter(id => !/embed/i.test(id));
  if (!models.length) throw new AiError("LM Studio açık ama yüklü bir model yok. LM Studio'da bir model yükle.");
  if (!models.includes(aiConfig.model)) {
    aiConfig.model = models[0];
    saveAiConfig();
  }
  return models;
}

function parseJson(text: string) {
  text = String(text || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();
  try {
    return JSON.parse(text);
  } catch {
    /* aşağıda dene */
  }
  const m = text.match(/[[{][\s\S]*[\]}]/);
  if (m) {
    try {
      return JSON.parse(m[0]);
    } catch {
      /* yok */
    }
  }
  throw new AiError('Yapay zekânın cevabı okunamadı. Tekrar dene ya da başka bir model seç.');
}

export async function aiAsk(content: unknown, schema: object, signal: AbortSignal, maxTokens = 1500): Promise<any> {
  if (!aiConfig.model) await aiModels();
  const body: any = {
    model: aiConfig.model,
    temperature: 0.85,
    max_tokens: maxTokens,
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content },
    ],
    response_format: { type: 'json_schema', json_schema: { name: 'cevap', strict: true, schema } },
  };
  let r;
  try {
    r = await aiFetch('/v1/chat/completions', body, signal);
  } catch (e: any) {
    if (e?.status !== 400) throw e;
    delete body.response_format;
    r = await aiFetch('/v1/chat/completions', body, signal);
  }
  const msg = r.choices?.[0]?.message;
  return parseJson(msg && (msg.content || msg.reasoning_content));
}

export const IDEAS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: { ideas: { type: 'array', minItems: 1, maxItems: 10, items: { type: 'string' } } },
  required: ['ideas'],
};
export const CREATURE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    name: { type: 'string' },
    habitat: { type: 'string', enum: HABITATS },
    trait: { type: 'string' },
    routine: {
      type: 'object',
      additionalProperties: false,
      properties: { sabah: { type: 'string' }, ogle: { type: 'string' }, aksam: { type: 'string' }, gece: { type: 'string' } },
      required: ['sabah', 'ogle', 'aksam', 'gece'],
    },
    colors: { type: 'array', minItems: 3, maxItems: 4, items: { type: 'string' } },
    notes: { type: 'string' },
  },
  required: ['name', 'habitat', 'trait', 'routine', 'colors', 'notes'],
};
export const TAG_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    tags: { type: 'array', maxItems: 5, items: { type: 'string' } },
    description: { type: 'string' },
  },
  required: ['tags', 'description'],
};
