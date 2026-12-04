// Единая точка обращения к провайдерам ИИ.
// Все запросы идут через callChatCompletion; ошибки превращаются в AIProviderError
// с понятным пользователю текстом. Тела ответов провайдера не логируются и не возвращаются,
// потому что могут содержать диагностические сведения.

export const PROVIDERS = {
  deepseek: {
    label: 'DeepSeek API',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-v4-flash',
    jsonMode: true,
    extraBody: { thinking: { type: 'disabled' } },
  },
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    // Фиксированная быстрая текстовая модель. В отличие от openrouter/free,
    // не выбирает случайную reasoning-модель для каждого сообщения клиента.
    model: 'baidu/ernie-5.5-flash-preview:free',
    // Не все модели OpenRouter поддерживают response_format, поэтому JSON
    // запрашивается только промптом, а ответ разбирается устойчивым парсером.
    jsonMode: false,
    // Некоторые бесплатные модели тратят лимит токенов на скрытые рассуждения и возвращают пустой текст.
    // Даже если модель использует reasoning, оставляем небольшой бюджет и не
    // возвращаем внутренние рассуждения посетителю.
    extraBody: { reasoning: { effort: 'low', exclude: true } },
    minMaxTokens: 4096,
    extraHeaders: {
      'HTTP-Referer': process.env.APP_PUBLIC_URL || 'http://localhost:3000',
      'X-Title': 'KIT Support AI',
    },
  },
  'free-deepseek-api': {
    label: 'FreeDeepseekAPI (веб-прокси)',
    baseUrl: '',
    model: 'deepseek-chat',
    jsonMode: false,
  },
  'openai-compatible': {
    label: 'OpenAI-совместимый API',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    jsonMode: true,
  },
};

// Бесплатная резервная цепочка для чата заявок. Модели выбираются явно вместо
// openrouter/free: последний может на каждом запросе выбрать другую reasoning-
// модель. Первая доступная модель отвечает посетителю; платные модели сюда
// намеренно не добавляются.
const OPENROUTER_FREE_FALLBACK_MODELS = [
  'baidu/ernie-5.5-flash-preview:free',
  'nvidia/nemotron-3.5-lightning:free',
  'google/gemma-4-26b-a4b-it:free',
];

// HTTP 429 не включён намеренно: у бесплатных моделей OpenRouter лимит часто
// общий для всего аккаунта, поэтому перебор моделей после 429 лишь быстрее
// расходует общий лимит и не даёт клиенту ответ.
const FALLBACK_ERROR_CODES = new Set(['unavailable', 'model_not_found', 'empty']);

export function providerDefaults(provider) {
  return PROVIDERS[provider] || PROVIDERS['openai-compatible'];
}

export class AIProviderError extends Error {
  constructor(code, userMessage, status = null) {
    super(userMessage);
    this.name = 'AIProviderError';
    this.code = code;
    this.status = status;
    this.userMessage = userMessage;
  }
}

const STATUS_MESSAGES = {
  400: ['bad_request', 'Провайдер отклонил запрос (HTTP 400). Возможно, выбранная модель не поддерживает нужные параметры. Проверьте модель в настройках ИИ.'],
  401: ['auth', 'Провайдер отклонил API-ключ (HTTP 401). Проверьте ключ и сохраните его повторно в настройках ИИ.'],
  402: ['billing', 'На аккаунте провайдера недостаточно средств или не подключён платный тариф (HTTP 402).'],
  403: ['auth', 'Доступ к модели запрещён для этого ключа (HTTP 403). Проверьте права ключа и доступность модели.'],
  404: ['model_not_found', 'Модель или endpoint не найдены (HTTP 404). Проверьте Base URL и название модели.'],
  429: ['rate_limit', 'Превышен лимит запросов провайдера (HTTP 429). Бесплатные модели часто ограничены по частоте: повторите позже или выберите другую модель.'],
};

function mapHttpError(status) {
  if (STATUS_MESSAGES[status]) {
    const [code, message] = STATUS_MESSAGES[status];
    return new AIProviderError(code, message, status);
  }
  if (status >= 500) {
    return new AIProviderError('unavailable', `Провайдер ИИ временно недоступен (HTTP ${status}). Попробуйте позже.`, status);
  }
  return new AIProviderError('unknown', `Провайдер ИИ вернул неожиданный ответ (HTTP ${status}).`, status);
}

function extractText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('');
  }
  return '';
}

// Тело ответа провайдера: обычный JSON или поток Server-Sent Events (строки data: {...}).
// Если это не JSON, выбрасываем понятную ошибку с кодом и типом ответа, без ключей и без полного тела.
function redactSecrets(text) {
  return String(text || '').replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-***').replace(/Bearer\s+\S+/gi, 'Bearer ***');
}

function parseProviderBody(raw, contentType, status, provider) {
  const text = String(raw || '').trim();
  if (!text) {
    throw new AIProviderError('invalid_response', `Провайдер вернул пустой ответ (HTTP ${status}). Проверьте Base URL и модель.`, status);
  }
  try {
    return JSON.parse(text);
  } catch {
    // Не JSON: пробуем потоковый формат SSE.
  }
  if (text.startsWith('data:') || text.includes('\ndata:')) {
    let content = '';
    let finishReason = null;
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const data = trimmed.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      try {
        const chunk = JSON.parse(data);
        const choice = chunk.choices?.[0] || {};
        content += choice.delta?.content || choice.message?.content || '';
        finishReason = choice.finish_reason || finishReason;
      } catch { /* пропускаем непарсящиеся строки */ }
    }
    return { choices: [{ message: { content }, finish_reason: finishReason }] };
  }
  const snippet = redactSecrets(text.slice(0, 160).replace(/\s+/g, ' '));
  console.error('AI non-JSON response:', JSON.stringify({ provider, status, contentType, snippet }));
  const hint = /html/i.test(contentType) || /^</.test(text)
    ? 'Сервер вернул веб-страницу вместо API-ответа. Проверьте Base URL: для OpenRouter он должен быть https://openrouter.ai/api/v1.'
    : 'Проверьте Base URL и модель в настройках ИИ.';
  throw new AIProviderError('invalid_response', `Провайдер вернул ответ не в формате JSON (HTTP ${status}, тип: ${contentType || 'не указан'}). ${hint}`, status);
}

async function requestOnce(config, body, { timeoutMs }) {
  const defaults = providerDefaults(config.provider);
  let response;
  try {
    response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
        ...(defaults.extraHeaders || {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const timeout = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    throw new AIProviderError(
      'unavailable',
      timeout
        ? 'Провайдер ИИ не ответил вовремя. Попробуйте ещё раз или выберите более быструю модель.'
        : 'Не удалось связаться с провайдером ИИ. Проверьте Base URL и доступ к сети.',
    );
  }

  if (!response.ok) {
    // Тело ответа намеренно не возвращается: оно может содержать служебные данные провайдера.
    throw mapHttpError(response.status);
  }

  const contentType = response.headers.get('content-type') || '';
  const raw = await response.text();
  const payload = parseProviderBody(raw, contentType, response.status, config.provider);

  // Некоторые провайдеры отвечают HTTP 200, но кладут ошибку в тело ответа.
  if (payload?.error) {
    const providerCode = Number(payload.error.code);
    if (STATUS_MESSAGES[providerCode] || providerCode >= 500) throw mapHttpError(providerCode);
    throw new AIProviderError('provider_error', 'Провайдер сообщил об ошибке при обработке запроса. Попробуйте позже или выберите другую модель.');
  }

  const choice = payload?.choices?.[0] || {};
  const message = choice.message || {};
  const content = extractText(message.content).trim();
  if (content) return content;

  // Диагностика без текста ответа: помогает понять причину пустого ответа в журнале сервера.
  console.warn('AI empty response:', JSON.stringify({
    provider: config.provider,
    model: config.model,
    finish_reason: choice.finish_reason || null,
    has_reasoning: Boolean(message.reasoning || message.reasoning_content),
    completion_tokens: payload?.usage?.completion_tokens ?? null,
  }));
  if (choice.finish_reason === 'length') {
    throw new AIProviderError('empty', 'Модель использовала весь лимит ответа на внутренние рассуждения и не вернула текст. Выберите другую модель или повторите попытку.');
  }
  throw new AIProviderError('empty', 'Модель вернула пустой ответ. Попробуйте ещё раз или выберите другую модель.');
}

// Отправляет запрос chat/completions. При пустом ответе делает одну повторную попытку,
// потому что бесплатные модели иногда возвращают пустой текст без ошибки.
export async function callChatCompletion(config, messages, { maxTokens = 1000, temperature = 0.2, timeoutMs = 30000, expectJson = true } = {}) {
  const defaults = providerDefaults(config.provider);
  const body = {
    model: config.model,
    messages,
    temperature,
    max_tokens: Math.max(maxTokens, defaults.minMaxTokens || 0),
    stream: false,
    ...(expectJson && defaults.jsonMode ? { response_format: { type: 'json_object' } } : {}),
    ...(defaults.extraBody || {}),
  };
  try {
    return await requestOnce(config, body, { timeoutMs });
  } catch (error) {
    if (error instanceof AIProviderError && error.code === 'empty' && !/лимит ответа/.test(error.userMessage)) {
      return requestOnce(config, body, { timeoutMs });
    }
    throw error;
  }
}

// Для OpenRouter повторяет запрос на следующей бесплатной модели лишь в случаях,
// когда текущая модель не смогла дать пригодный ответ. Ошибки ключа, оплаты,
// неверного запроса и общий rate limit не маскируются переключением моделей.
export async function callChatCompletionWithFallback(config, messages, options = {}) {
  const models = config.provider === 'openrouter'
    ? [...new Set([config.model, ...OPENROUTER_FREE_FALLBACK_MODELS])]
    : [config.model];
  let lastError;

  for (let index = 0; index < models.length; index += 1) {
    const model = models[index];
    try {
      const content = await callChatCompletion({ ...config, model }, messages, options);
      return { content, model, usedFallback: index > 0 };
    } catch (error) {
      lastError = error;
      const hasNext = index < models.length - 1;
      if (!hasNext || !(error instanceof AIProviderError) || !FALLBACK_ERROR_CODES.has(error.code)) throw error;
      console.warn('AI model fallback:', JSON.stringify({ provider: config.provider, from: model, reason: error.code, to: models[index + 1] }));
    }
  }
  throw lastError;
}

// Извлекает JSON-объект из ответа модели: допускает Markdown-обёртку и лишний текст вокруг JSON.
export function parseModelJson(raw) {
  const text = String(raw || '').trim();
  const fenced = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const start = fenced.indexOf('{');
  const end = fenced.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new AIProviderError('invalid_json', 'Модель ответила не в формате JSON. Попробуйте отправить сообщение ещё раз.');
  }
  try {
    return JSON.parse(fenced.slice(start, end + 1));
  } catch {
    throw new AIProviderError('invalid_json', 'Модель ответила не в формате JSON. Попробуйте отправить сообщение ещё раз.');
  }
}
