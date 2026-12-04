import { decryptAIKey } from './ai-secrets';
import { AIProviderError, callChatCompletionWithFallback, parseModelJson, providerDefaults } from './ai-provider';

export { AIProviderError };

const CATEGORIES = [
  'Техническая ошибка',
  'Контент',
  'Функциональность',
  'Доступность сайта',
  'Другое',
];
const PRIORITIES = ['Низкий', 'Средний', 'Высокий', 'Критический'];
const STRUCTURED_FIELDS_LIST = [
  'request_type', 'problem_or_goal', 'actual_result', 'expected_result',
  'affected_page', 'reproduction_steps', 'frequency', 'when_started',
  'business_impact', 'acceptance_criteria', 'environment', 'constraints',
  'project_description', 'functional_requirements', 'additional_wishes',
  'unknowns', 'improved_prompt',
];

const STRUCTURED_FIELD_LIMITS = {
  project_description: 3000,
  functional_requirements: 3000,
  additional_wishes: 2500,
  unknowns: 2500,
  improved_prompt: 6000,
};

function demoAnalysis(text) {
  const t = text.toLowerCase();
  let category = 'Другое';
  let priority = 'Средний';
  if (/не работает|ошибка|сломал|сбой|исчез|не отправ|500|404|bug/.test(t)) category = 'Техническая ошибка';
  if (/не открывается|недоступ|сайт лежит|сайт не груз|недоступен/.test(t)) {
    category = 'Доступность сайта'; priority = 'Критический';
  }
  if (/текст|изображ|фото|баннер|контент|описани/.test(t)) category = 'Контент';
  if (/добавить|доработ|форма|каталог|функци|личный кабинет|фильтр/.test(t)) category = 'Функциональность';
  if (/срочно|как можно быстрее|критич|все клиенты|потеря заказ/.test(t) && priority !== 'Критический') priority = 'Высокий';
  return {
    category,
    priority,
    summary: text.trim().slice(0, 240),
    missing_info: ['Уточните, когда впервые возникла проблема и воспроизводится ли она постоянно.'],
    suggested_reply: 'Спасибо за обращение. Мы зарегистрировали заявку. Специалист проверит описание проблемы и при необходимости запросит дополнительные сведения.',
    mode: 'demo',
    provider: 'Демонстрационный режим',
  };
}

function cleanBaseUrl(value) {
  // Частая ошибка: в Base URL вставляют полный адрес запроса. Убираем его, оставляя базовый адрес API.
  return String(value || '').trim().replace(/\/chat\/completions\/?$/i, '').replace(/\/+$/, '');
}

function validateAnalysis(value) {
  if (!value || typeof value !== 'object') throw new Error('ИИ вернул пустой результат.');
  const category = CATEGORIES.includes(value.category) ? value.category : 'Другое';
  const priority = PRIORITIES.includes(value.priority) ? value.priority : 'Средний';
  const missing_info = Array.isArray(value.missing_info)
    ? value.missing_info.filter((item) => typeof item === 'string').slice(0, 8).map((item) => item.slice(0, 300))
    : [];
  return {
    category,
    priority,
    summary: String(value.summary || '').trim().slice(0, 500),
    missing_info,
    suggested_reply: String(value.suggested_reply || '').trim().slice(0, 2000),
  };
}

export async function getAIConfig(supabase = null) {
  const legacyOpenAI = Boolean(process.env.OPENAI_API_KEY);
  const environmentKey = process.env.AI_API_KEY || process.env.OPENAI_API_KEY || '';
  let databaseSettings = null;
  let storedApiKey = '';
  let keyError = '';
  if (supabase) {
    try {
      const { data, error } = await supabase.from('ai_agent_settings')
        .select('enabled, provider, base_url, model, instructions, api_key_encrypted, api_key_iv, api_key_auth_tag')
        .eq('id', 1).maybeSingle();
      if (!error) {
        databaseSettings = data;
        if (data?.api_key_encrypted) {
          try {
            storedApiKey = decryptAIKey(data.api_key_encrypted, data.api_key_iv, data.api_key_auth_tag);
          } catch (decryptError) {
            keyError = 'Не удалось расшифровать сохранённый API-ключ. Проверьте, не менялся ли SESSION_SECRET, и сохраните ключ повторно.';
            console.error('Stored AI key cannot be decrypted:', decryptError.message);
          }
        }
      } else {
        console.warn('AI settings could not be loaded; environment defaults will be used:', error.message);
      }
    } catch (error) {
      console.warn('AI settings lookup failed; environment defaults will be used:', error.message);
    }
  }
  const provider = databaseSettings?.provider || process.env.AI_PROVIDER || (legacyOpenAI ? 'openai-compatible' : 'deepseek');
  const defaults = providerDefaults(provider);
  const baseUrl = cleanBaseUrl(databaseSettings?.base_url || process.env.AI_BASE_URL || (legacyOpenAI ? 'https://api.openai.com/v1' : defaults.baseUrl));
  const model = databaseSettings?.model || process.env.AI_MODEL || (legacyOpenAI ? (process.env.OPENAI_MODEL || 'gpt-4o-mini') : defaults.model);
  const instructions = String(databaseSettings?.instructions || '').trim().slice(0, 4000);
  const enabled = databaseSettings?.enabled ?? true;
  // Ключ из админки имеет приоритет над переменной окружения. Ключ никогда не уходит в браузер.
  const apiKey = storedApiKey || environmentKey;
  const keySource = storedApiKey ? 'database' : environmentKey ? 'environment' : 'missing';
  return {
    provider, baseUrl, model, instructions, enabled,
    configured: Boolean(apiKey), apiKey, keySource,
    hasStoredApiKey: Boolean(databaseSettings?.api_key_encrypted), keyError,
  };
}

// Проверка подключения из админки. Возвращает текст ответа модели или выбрасывает AIProviderError.
export async function testAIConnection(config) {
  if (config.keyError) throw new AIProviderError('key_decrypt', config.keyError);
  const { content: answer } = await callChatCompletionWithFallback(config, [
    { role: 'system', content: 'Ты проверяешь соединение. Ответь коротко на русском языке.' },
    { role: 'user', content: 'Напиши: «Подключение ИИ успешно».' },
  ], { maxTokens: 60, temperature: 0, timeoutMs: 25000, expectJson: false });
  return answer.trim().slice(0, 200);
}

export async function analyzeTicket(text, subject = '', supabase = null) {
  const config = await getAIConfig(supabase);
  if (!config.configured || !config.enabled) {
    const demo = demoAnalysis(`${subject}\n${text}`.trim());
    return { ...demo, provider: config.enabled ? 'Демо: нет API-ключа' : 'ИИ-агент отключён' };
  }
  const systemPrompt = [
    'Ты — ИИ-ассистент первой линии технической поддержки веб-студии.',
    'Твоя задача — помочь сотруднику быстро и аккуратно разобрать обращение.',
    'Не выдумывай технические факты, результаты диагностики, сроки и стоимость работ.',
    'Приоритет оценивай по реальному описанному влиянию на работу сайта и пользователей, а не только по словам «срочно».',
    'Подготовь вежливый первичный ответ: подтверди получение обращения, скажи, что информация передана специалисту; не утверждай, что проблема уже устранена.',
    'Если информации не хватает, перечисли конкретные вопросы для уточнения.',
    'Верни только валидный JSON с полями category, priority, summary, missing_info, suggested_reply.',
    'category должна быть одним из значений: Техническая ошибка, Контент, Функциональность, Доступность сайта, Другое.',
    'priority должна быть одним из значений: Низкий, Средний, Высокий, Критический.',
  ].join(' ');
  const fullSystemPrompt = config.instructions
    ? `${systemPrompt} Дополнительные инструкции владельца системы: ${config.instructions}`
    : systemPrompt;
  const { content, model } = await callChatCompletionWithFallback(config, [
    { role: 'system', content: `${fullSystemPrompt} Формат ответа JSON: {"category":"...","priority":"...","summary":"...","missing_info":["..."],"suggested_reply":"..."}.` },
    { role: 'user', content: `Тема обращения: ${subject}\nОписание клиента: ${text}` },
  ], { maxTokens: 1000, temperature: 0.2 });
  const parsed = parseModelJson(content);
  return { ...validateAnalysis(parsed), mode: 'ai', provider: config.provider, model };
}

function normalizeStructuredRequest(value = {}) {
  const result = {};
  for (const key of STRUCTURED_FIELDS_LIST) {
    result[key] = String(value?.[key] || '').trim().slice(0, STRUCTURED_FIELD_LIMITS[key] || 1200);
  }
  return result;
}

// Ровно один вопрос за ход: правило владельца и требование к демо-сценарию.
const MAX_QUESTIONS_PER_TURN = 1;
const NO_ANSWER_PATTERN = /^(не знаю|нет|не уверен[а-я]*|не помню|затрудняюсь|пока не знаю|не могу сказать)\.?$/i;

// Оставляет в тексте только первый вопрос, чтобы ИИ не задавал несколько вопросов сразу.
function keepOneQuestion(text) {
  const value = String(text || '').trim();
  const count = (value.match(/\?/g) || []).length;
  if (count <= MAX_QUESTIONS_PER_TURN) return value;
  return value.slice(0, value.indexOf('?') + 1);
}

// Шаги демо-сценария. Ответ клиента сопоставляется с вопросом, на который он отвечает,
// а не с порядковым номером сообщения.
const DEMO_STEPS = [
  { field: 'problem_or_goal', text: 'Какую задачу должен решить сайт или какой результат вам нужен?', applies: () => true },
  { field: 'affected_page', text: 'На какой странице или в каком разделе сайта это происходит?', applies: () => true },
  { field: 'actual_result', text: 'Что происходит сейчас? Опишите, что вы видите на экране.', applies: (ctx) => ctx.isIncident },
  { field: 'expected_result', text: 'Как должно работать правильно или какой результат вы ожидаете?', applies: () => true },
  { field: 'reproduction_steps', text: 'Какие шаги нужно выполнить, чтобы увидеть проблему?', applies: (ctx) => ctx.isIncident },
  { field: 'business_impact', text: 'Как это влияет на клиентов или заказы?', applies: () => true },
];

function demoIntakeTurn(history, intake) {
  const clientMessages = history.filter((item) => item.role === 'user');
  const combined = clientMessages.map((item) => item.content).join('\n');
  const ctx = {
    isIncident: /не работает|ошибка|сломал|не открыв|не отправ|сбой|не доступ|недоступ|нет кнопки|не загруж/i.test(combined),
    isChange: /добавить|изменить|доработ|создать|разработ|сделать/i.test(combined),
  };

  // Собираем ответы: каждый ответ клиента относится к последнему заданному вопросу.
  const answers = {};
  const askedTexts = new Set();
  let lastAssistant = '';
  for (const item of history) {
    if (item.role === 'assistant') {
      lastAssistant = item.content;
      continue;
    }
    const step = DEMO_STEPS.find((candidate) => lastAssistant.includes(candidate.text));
    if (step && !answers[step.field]) {
      const raw = item.content.trim();
      answers[step.field] = NO_ANSWER_PATTERN.test(raw) ? 'Клиент не знает' : raw.slice(0, 1200);
    }
  }
  for (const item of history) {
    if (item.role !== 'assistant') continue;
    DEMO_STEPS.forEach((step) => { if (item.content.includes(step.text)) askedTexts.add(step.field); });
  }

  const pending = DEMO_STEPS.find((step) => step.applies(ctx) && !answers[step.field] && !askedTexts.has(step.field));
  const answeredCount = Object.keys(answers).length;
  const ready = !pending;

  const structured = {
    request_type: ctx.isChange ? 'Доработка веб-ресурса' : 'Техническая поддержка',
    problem_or_goal: answers.problem_or_goal && answers.problem_or_goal !== 'Клиент не знает' ? answers.problem_or_goal : (clientMessages[0]?.content || ''),
    actual_result: answers.actual_result || '',
    expected_result: answers.expected_result || '',
    affected_page: answers.affected_page || intake.website_url || '',
    reproduction_steps: answers.reproduction_steps || '',
    frequency: '', when_started: '',
    business_impact: answers.business_impact || '',
    acceptance_criteria: '', environment: '', constraints: '',
  };
  const summary = [
    `Клиент: ${intake.client_name || 'не указан'}.`,
    structured.problem_or_goal ? `Цель / проблема: ${structured.problem_or_goal}` : '',
    structured.actual_result ? `Сейчас: ${structured.actual_result}` : '',
    structured.expected_result ? `Ожидается: ${structured.expected_result}` : '',
  ].filter(Boolean).join(' ').slice(0, 500);

  return {
    assistant_message: pending ? `${answeredCount ? 'Понял. ' : ''}${pending.text}` : 'Понял, основные сведения собраны.',
    ready_for_handoff: ready,
    completeness_score: ready ? 85 : Math.min(74, 30 + answeredCount * 10),
    category: /контент|текст|фото|изображ/i.test(combined) ? 'Контент' : ctx.isChange ? 'Функциональность' : ctx.isIncident ? 'Техническая ошибка' : 'Другое',
    priority: /не открывается|невозможно оформить|потеря заказ|недоступен/i.test(combined) ? 'Высокий' : 'Средний',
    summary,
    missing_questions: pending ? [pending.text] : [],
    structured_request: structured,
    suggested_reply: '',
  };
}

function validateIntakeTurn(value, clientMessageCount, intake = {}) {
  if (!value || typeof value !== 'object') throw new AIProviderError('invalid_json', 'ИИ вернул пустой результат уточнения. Попробуйте отправить сообщение ещё раз.');
  const modelQuestions = Array.isArray(value.missing_questions)
    ? value.missing_questions.filter((item) => typeof item === 'string').map((item) => item.trim()).filter(Boolean).slice(0, 5)
    : [];
  const summary = String(value.summary || '').trim().slice(0, 1000);
  const structured = normalizeStructuredRequest(value.structured_request);
  if (!structured.affected_page && intake.website_url) structured.affected_page = intake.website_url.slice(0, 1200);
  return {
    assistant_message: keepOneQuestion(String(value.assistant_message || '').trim()).slice(0, 2500),
    // Итоговое решение о готовности принимает workflow по содержанию полей, а не модель.
    ready_for_handoff: value.ready_for_handoff === true,
    completeness_score: Math.max(0, Math.min(100, Number(value.completeness_score) || 0)),
    category: CATEGORIES.includes(value.category) ? value.category : 'Другое',
    priority: PRIORITIES.includes(value.priority) ? value.priority : 'Средний',
    summary,
    missing_questions: modelQuestions,
    structured_request: structured,
    suggested_reply: String(value.suggested_reply || '').trim().slice(0, 2000),
    task_type: typeof value.task_type === 'string' ? value.task_type : '',
    client_message_count: clientMessageCount,
  };
}

// Ход диалога. Ответ клиенту пишет модель по всей переписке. Сервер не подставляет свои вопросы:
// он только проверяет результат (полноту и правила) в workflow.
// Если ИИ настроен, но недоступен, выбрасывает AIProviderError. Демо-режим не подменяет ответ модели.
export async function runIntakeTurn(history, intake, supabase = null, context = {}) {
  const config = await getAIConfig(supabase);
  const clientCount = history.filter((item) => item.role === 'user').length;
  if (config.keyError) throw new AIProviderError('key_decrypt', config.keyError);
  if (!config.configured || !config.enabled) {
    const demo = demoIntakeTurn(history, intake);
    return {
      ...validateIntakeTurn(demo, clientCount, intake),
      mode: 'demo', provider: config.enabled ? 'Демо-режим: API-ключ не настроен' : 'ИИ-агент отключён', model: null,
    };
  }

  const missing = Array.isArray(context.missing_labels) ? context.missing_labels : [];
  const stored = context.stored_structured && typeof context.stored_structured === 'object' ? context.stored_structured : {};
  const systemPrompt = [
    config.instructions ? `ПРАВИЛА ВЛАДЕЛЬЦА СИСТЕМЫ (главные, соблюдай строго):\n${config.instructions}` : '',
    'Ты — ИИ-координатор веб-студии. Ты ведёшь живой диалог с клиентом в чате и отвечаешь как внимательный консультант-менеджер.',
    'Прочитай ВСЮ переписку. Отвечай на то, что клиент написал именно сейчас, своими словами. Не возвращайся к уже обсуждённому и не задавай вопросы, на которые клиент уже ответил.',
    'Если клиент просит то, что ты не можешь выполнить сам (например, создать бота, написать код или сделать дизайн), честно скажи, что передашь заявку специалисту, и уточни только то, что нужно специалисту.',
    'Не используй шаблонные фразы: не начинай с «Понял», «Спасибо за ответ», «Чтобы специалист смог…». Пиши по-русски, 1–4 коротких предложения.',
    'Задавай не больше одного вопроса, и только если без него нельзя продолжить. Не повторяй предыдущий вопрос.',
    `Чего ещё не хватает для передачи специалисту: ${missing.length ? missing.join('; ') : 'ничего, все обязательные сведения есть'}.`,
    'Когда все нужные сведения есть, поставь ready_for_handoff=true, а в assistant_message кратко перескажи задачу своими словами и попроси клиента подтвердить передачу специалисту кнопкой.',
    'Не выдумывай сроки, цены, причины проблем и выполненные работы. Не проси пароли, токены, ключи API и платёжные данные.',
    `Контакты клиента: имя ${intake.client_name || 'не указано'}; сайт ${intake.website_url || 'не указан'}; тема ${intake.subject}.`,
    `Уже известные сведения (сохранённая структура заявки): ${JSON.stringify(stored).slice(0, 2000)}`,
    context.require_question ? `Обязательно: в этом ответе задай один вопрос клиенту о том, что нужно выяснить: ${context.require_question}. Ответ должен содержать вопросительный знак.` : '',
    'Верни ТОЛЬКО JSON-объект без пояснений: {"assistant_message":"ответ клиенту","task_type":"create_site|fix_bug|change_design|content|other","ready_for_handoff":false,"category":"Техническая ошибка|Контент|Функциональность|Доступность сайта|Другое","priority":"Низкий|Средний|Высокий|Критический","summary":"суть задачи в 1–3 предложениях","suggested_reply":"","structured_request":{"request_type":"","problem_or_goal":"","actual_result":"","expected_result":"","affected_page":"","reproduction_steps":"","frequency":"","when_started":"","business_impact":"","acceptance_criteria":"","environment":"","constraints":"","project_description":"полное связное описание проекта","functional_requirements":"список функций, по одному пункту с новой строки","additional_wishes":"дополнительные пожелания, по одному пункту с новой строки","unknowns":"неуточнённые моменты, по одному вопросу с новой строки","improved_prompt":"готовое подробное техническое задание для специалиста"}}',
    'В structured_request заполняй поля по ВСЕЙ переписке, последовательно объединяя сообщения клиента в одну картину. Не теряй ранее названные требования при появлении новых.',
    'Не выдумывай требования. В project_description включай только подтверждённые сведения; functional_requirements и additional_wishes оформляй строками с маркером «-».',
    'В unknowns перечисляй только действительно отсутствующие сведения в форме конкретных вопросов. Если всё известно, оставь пустую строку.',
    'improved_prompt — самостоятельное, структурированное ТЗ для исполнителя: цель, контекст, функции, ограничения, критерии результата и список вопросов. Явно помечай неизвестное, не подменяй его догадками.',
  ].filter(Boolean).join('\n');

  const { content, model } = await callChatCompletionWithFallback(config, [
    { role: 'system', content: systemPrompt },
    ...history.map((item) => ({ role: item.role, content: item.content })),
  ], { maxTokens: 1400, temperature: 0.4, timeoutMs: 30000, expectJson: true });

  let parsed;
  try {
    parsed = parseModelJson(content);
  } catch {
    // Модель ответила естественным текстом без JSON: это всё равно её ответ клиенту.
    // Структуру в этом случае не меняем, а вопросы сервера не подставляем.
    parsed = { assistant_message: String(content).trim(), ready_for_handoff: false, unstructured: true };
  }
  const message = String(parsed.assistant_message || '').trim();
  if (!message) throw new AIProviderError('empty', 'Модель вернула ответ без текста. Попробуйте отправить сообщение ещё раз.');
  return {
    ...validateIntakeTurn(parsed, clientCount, intake),
    unstructured: parsed.unstructured === true,
    mode: 'ai', provider: config.provider, model,
  };
}
