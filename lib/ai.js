import { decryptAIKey } from './ai-secrets';

const CATEGORIES = [
  'Техническая ошибка',
  'Контент',
  'Функциональность',
  'Доступность сайта',
  'Другое',
];
const PRIORITIES = ['Низкий', 'Средний', 'Высокий', 'Критический'];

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
  return String(value || '').trim().replace(/\/+$/, '');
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
  const baseUrl = cleanBaseUrl(databaseSettings?.base_url || process.env.AI_BASE_URL || (legacyOpenAI ? 'https://api.openai.com/v1' : 'https://api.deepseek.com'));
  const model = databaseSettings?.model || process.env.AI_MODEL || (legacyOpenAI ? (process.env.OPENAI_MODEL || 'gpt-4o-mini') : 'deepseek-flash');
  const instructions = String(databaseSettings?.instructions || '').trim().slice(0, 4000);
  const enabled = databaseSettings?.enabled ?? true;
  // Prefer the key configured through the admin UI; fall back to a server env key.
  const apiKey = storedApiKey || environmentKey;
  const keySource = storedApiKey ? 'database' : environmentKey ? 'environment' : 'missing';
  return {
    provider, baseUrl, model, instructions, enabled,
    configured: Boolean(apiKey), apiKey, keySource,
    hasStoredApiKey: Boolean(databaseSettings?.api_key_encrypted), keyError,
  };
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

  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: 'system', content: `${fullSystemPrompt} Формат ответа JSON: {"category":"...","priority":"...","summary":"...","missing_info":["..."],"suggested_reply":"..."}.` },
        { role: 'user', content: `Тема обращения: ${subject}\nОписание клиента: ${text}` },
      ],
      response_format: { type: 'json_object' },
      ...(config.provider === 'deepseek' ? { thinking: { type: 'disabled' } } : {}),
      temperature: 0.2,
      max_tokens: 1000,
      stream: false,
    }),
    signal: AbortSignal.timeout(25000),
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(`Ошибка API ИИ (${response.status}): ${message.slice(0, 350)}`);
  }
  const body = await response.json();
  const outputText = body.choices?.[0]?.message?.content;
  if (!outputText || !String(outputText).trim()) throw new Error('Модель не вернула JSON-ответ.');
  const parsed = JSON.parse(outputText);
  return { ...validateAnalysis(parsed), mode: 'ai', provider: config.provider, model: config.model };
}

const STRUCTURED_FIELDS = [
  'request_type', 'problem_or_goal', 'actual_result', 'expected_result',
  'affected_page', 'reproduction_steps', 'frequency', 'when_started',
  'business_impact', 'acceptance_criteria', 'environment', 'constraints',
];

function normalizeStructuredRequest(value = {}) {
  const result = {};
  for (const key of STRUCTURED_FIELDS) {
    result[key] = String(value?.[key] || '').trim().slice(0, 1200);
  }
  return result;
}

function parseJsonContent(raw) {
  const source = String(raw || '').trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  return JSON.parse(source);
}

function demoIntakeTurn(history, intake) {
  const clientMessages = history.filter((item) => item.role === 'user');
  const combined = clientMessages.map((item) => item.content).join('\n');
  const count = clientMessages.length;
  const structured = {
    request_type: /добавить|изменить|доработ|создать|разработ/i.test(combined) ? 'Доработка веб-ресурса' : 'Техническая поддержка',
    problem_or_goal: combined.slice(0, 1200),
    actual_result: '', expected_result: '', affected_page: intake.website_url || '',
    reproduction_steps: '', frequency: '', when_started: '', business_impact: '',
    acceptance_criteria: '', environment: '', constraints: '',
  };
  const isChange = /добавить|изменить|доработ|создать|разработ|сайт.*нужен|сделать/i.test(combined);
  const isIncident = /не работает|ошибка|сломал|не открыв|не отправ|сбой/i.test(combined);
  const hasPage = Boolean(intake.website_url) || /страниц|раздел|главн|каталог|форм[аеуы]/i.test(combined);
  const hasGoal = combined.replace(/\s+/g, ' ').trim().length >= 45;
  const hasExpected = /хочу|нужен|долж|ожида|должен|как .*долж/i.test(combined);
  const hasActual = /не работает|ошибка|вид|происход|получаю|открыва/i.test(combined);
  const questions = [];
  if (!hasGoal) questions.push('Какую задачу должен решить сайт для вас или ваших клиентов?');
  if (isChange && !hasExpected) questions.push('Опишите один основной сценарий: кто зайдёт на сайт, что сделает и какой результат получит?');
  if (isIncident && !hasActual) questions.push('Что происходит сейчас и что должно происходить вместо этого?');
  if (!hasPage && !isChange) questions.push('На какой странице или в каком разделе это происходит?');
  if (count > 1 && !/срок|бюджет|огранич|пример|референс|apple|бренд/i.test(combined)) questions.push('Есть ли пример, референс или ограничение, которое важно учесть?');
  const nextQuestion = questions[0] || (isIncident
    ? 'Опишите, пожалуйста, шаги: что вы нажимаете и что видите в результате?'
    : 'Каким будет признак того, что задача выполнена правильно?');

  if (count === 1) {
    return {
      assistant_message: `Понял. ${nextQuestion}`,
      ready_for_handoff: false, completeness_score: 38,
      category: isChange ? 'Функциональность' : isIncident ? 'Техническая ошибка' : 'Другое', priority: 'Средний', summary: combined.slice(0, 300),
      missing_questions: questions.length ? questions : [nextQuestion],
      structured_request: structured, suggested_reply: '',
    };
  }
  // A rule-based fallback must not pretend it understands the task. It can collect
  // useful context but never declares an arbitrary third message complete.
  const missing = questions.length ? questions : ['Уточните один проверяемый критерий результата или пример, на который можно ориентироваться.'];
  return {
    assistant_message: `Спасибо, это полезно. ${nextQuestion}`,
    ready_for_handoff: false, completeness_score: Math.min(74, 38 + count * 12),
    category: /контент|текст|фото|изображ/i.test(combined) ? 'Контент' : /добавить|доработ|форма|каталог|фильтр/i.test(combined) ? 'Функциональность' : /не работает|ошибка|сбой|не открыв/i.test(combined) ? 'Техническая ошибка' : 'Другое',
    priority: /сайт недоступен|не открывается|невозможно оформить|потеря заказ/i.test(combined) ? 'Высокий' : 'Средний',
    summary: combined.slice(0, 500), missing_questions: missing,
    structured_request: {
      ...structured,
      expected_result: clientMessages[1]?.content || '',
      actual_result: clientMessages[2]?.content || clientMessages[1]?.content || '',
      reproduction_steps: clientMessages[2]?.content || clientMessages.slice(1).map((item) => item.content).join('\n'),
    },
    suggested_reply: '',
  };
}

function validateIntakeTurn(value, clientMessageCount, intake = {}) {
  if (!value || typeof value !== 'object') throw new Error('ИИ вернул пустой результат уточнения.');
  const modelQuestions = Array.isArray(value.missing_questions)
    ? value.missing_questions.filter((item) => typeof item === 'string').map((item) => item.trim()).filter(Boolean).slice(0, 5)
    : [];
  const completeness = Math.max(0, Math.min(100, Number(value.completeness_score) || 0));
  const summary = String(value.summary || '').trim().slice(0, 1000);
  const structured = normalizeStructuredRequest(value.structured_request);
  if (!structured.problem_or_goal && summary.length >= 20) structured.problem_or_goal = summary.slice(0, 1200);
  if (!structured.affected_page && intake.website_url) structured.affected_page = intake.website_url.slice(0, 1200);

  // Model judgment is not the only handoff gate: the server checks that the
  // handoff record contains a concrete task/problem and at least one actionable detail.
  const qualityQuestions = [];
  if (structured.problem_or_goal.length < 20) {
    qualityQuestions.push('Сформулируйте конкретную цель или проблему: что требуется исправить либо получить в результате?');
  }
  const hasActionableDetail = [
    structured.actual_result, structured.expected_result, structured.reproduction_steps,
    structured.acceptance_criteria, structured.business_impact,
  ].some((field) => field.length >= 8);
  if (!hasActionableDetail) {
    qualityQuestions.push('Добавьте один проверяемый пример: что происходит сейчас, что должно происходить или какие шаги приводят к проблеме?');
  }
  const missing_questions = [...new Set([...modelQuestions, ...qualityQuestions])].slice(0, 5);
  const ready = value.ready_for_handoff === true && missing_questions.length === 0 && completeness >= 80;
  const assistantMessage = ready
    ? (String(value.assistant_message || '').trim() || 'Информации достаточно. Проверьте сводку и подтвердите передачу специалисту.')
    : qualityQuestions.length
      ? `Чтобы специалист смог принять задачу в работу без повторного базового опроса, уточните, пожалуйста:\n\n${qualityQuestions.map((question) => `• ${question}`).join('\n')}`
      : (String(value.assistant_message || '').trim() || 'Помогите уточнить детали задачи. Что ещё важно знать специалисту?');

  return {
    assistant_message: assistantMessage.slice(0, 2500),
    ready_for_handoff: ready,
    completeness_score: ready ? completeness : Math.min(completeness, 79),
    category: CATEGORIES.includes(value.category) ? value.category : 'Другое',
    priority: PRIORITIES.includes(value.priority) ? value.priority : 'Средний',
    summary,
    missing_questions,
    structured_request: structured,
    suggested_reply: String(value.suggested_reply || '').trim().slice(0, 2000),
    client_message_count: clientMessageCount,
  };
}

export async function runIntakeTurn(history, intake, supabase = null) {
  const config = await getAIConfig(supabase);
  if (!config.configured || !config.enabled) {
    const demo = demoIntakeTurn(history, intake);
    return {
      ...validateIntakeTurn(demo, history.filter((item) => item.role === 'user').length, intake),
      mode: 'demo', provider: config.enabled ? 'Демо-режим: API-ключ не настроен' : 'ИИ-агент отключён', model: null,
    };
  }

  const systemPrompt = [
    'Ты — ИИ-координатор первой линии веб-студии. Ты разговариваешь с клиентом ДО передачи заявки менеджеру и разработчику.',
    'Твоя цель — собрать минимально достаточное, точное и проверяемое описание, чтобы специалисту не пришлось повторно связываться с клиентом для выяснения базовых требований.',
<<<<<<< HEAD
    'Веди живой диалог, а не анкету. За один ответ задавай ровно ОДИН самый полезный вопрос. Не повторяй вопрос другими словами, если клиент уже дал ответ.',
    'Сначала определи тип задачи по всему диалогу: создание нового сайта, интернет-магазин, доработка существующего сайта, контент или техническая неисправность. Не путай создание нового сайта с ошибкой на существующей странице.',
    'Если клиент просит создать сайт, НЕ спрашивай «на какой странице ошибка», «что происходит сейчас» и «как воспроизвести». Вместо этого уточняй бизнес-цель, целевую аудиторию, основной сценарий (например каталог и заказ или форма заявки), важные функции и примеры сайтов.',
    'Если клиент отвечает коротко или разговорно, интерпретируй ответ в контексте предыдущих сообщений. Например «продавать бельё» после «сделайте сайт» означает интернет-магазин/сайт для продажи белья, а не отдельную техническую ошибку.',
    'Собери минимально достаточную информацию за исходное описание и максимум три уточняющих ответа клиента. Не блокируй передачу из-за второстепенных деталей: бюджет, точные сроки, все страницы, дизайн-система и техническая среда могут быть уточнены специалистом позже.',
    
=======
    'Не спеши объявлять заявку готовой. Задавай только релевантные вопросы, не спрашивай повторно то, что уже есть в истории. За один ход задавай максимум 1–3 коротких связанных вопроса.',
    'Для технической неисправности выясни: затронутую страницу/функцию, фактическое и ожидаемое поведение, шаги воспроизведения, частоту, когда началось, влияние на пользователей/заказы, среду/браузер если это важно.',
>>>>>>> ebb8066b5b6ee0071d268a8aacaa7a2d7dd35c54
    'Для доработки выясни: бизнес-цель, кто и как будет пользоваться функцией, желаемое поведение и данные, границы задачи, критерии приемки, необходимые интеграции или ограничения.',
    'Не требуй ответа на не относящиеся к задаче поля. Не перегружай клиента техническими терминами.',
    'Никогда не проси пароль, токен, ключ API, доступ к панели, платёжные данные или иные секреты. Если клиент их отправил, предупреди не передавать секреты и не включай их в итоговую сводку.',
    'Не выдумывай диагностику, сроки, стоимость, причины или уже выполненные работы. Не обещай исправление.',
<<<<<<< HEAD
    'Считай заявку готовой к первичному рассмотрению, когда понятны цель или проблема и основной ожидаемый результат/сценарий. Не требуй полного технического задания до регистрации обращения.'
   
    
=======
   
    `Контактные данные заявки: имя клиента ${intake.client_name}; сайт ${intake.website_url || 'не указан'}; тема ${intake.subject}.`,
    config.instructions ? `Дополнительные инструкции владельца: ${config.instructions}` : '',
  ].filter(Boolean).join('\n');

  try {
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: `${systemPrompt}\nJSON schema example: {"assistant_message":"...","ready_for_handoff":false,"completeness_score":50,"category":"Другое","priority":"Средний","summary":"...","missing_questions":["..."],"structured_request":{"request_type":"...","problem_or_goal":"...","actual_result":"","expected_result":"","affected_page":"","reproduction_steps":"","frequency":"","when_started":"","business_impact":"","acceptance_criteria":"","environment":"","constraints":""},"suggested_reply":"..."}` },
          ...history.map((item) => ({ role: item.role, content: item.content })),
        ],
        response_format: { type: 'json_object' },
        ...(config.provider === 'deepseek' ? { thinking: { type: 'disabled' } } : {}),
        temperature: 0.2,
        max_tokens: 1400,
        stream: false,
      }),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) {
      const message = await response.text();
      throw new Error(`Ошибка API ИИ (${response.status}): ${message.slice(0, 300)}`);
    }
    const body = await response.json();
    const content = body.choices?.[0]?.message?.content;
    const parsed = parseJsonContent(content);
    return {
      ...validateIntakeTurn(parsed, history.filter((item) => item.role === 'user').length, intake),
      mode: 'ai', provider: config.provider, model: config.model,
    };
  } catch (error) {
    console.error('AI conversation fallback:', error.message);
    const demo = demoIntakeTurn(history, intake);
    return {
      ...validateIntakeTurn(demo, history.filter((item) => item.role === 'user').length, intake),
      mode: 'fallback', provider: 'Резервный режим: API ИИ недоступен', model: null,
    };
  }
}
