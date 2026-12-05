import { runIntakeTurn, AIProviderError } from './ai';
import { isWellFormedEmail } from './email';
import { assessIntake, detectTaskType, isMeaningfulText, REQUIREMENTS, TASK_TYPE_LABELS } from './intake-quality';

export function redactSensitiveText(value) {
  return String(value || '')
    .replace(/\b(password|passcode|пароль|токен|token|api[_ -]?key|ключ доступа)\b\s*[:=]\s*[^\s,;]+/gi, '$1: [скрыто]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+\/-]{16,}/gi, 'Bearer [скрыто]')
    .replace(/\b(sk-[A-Za-z0-9_-]{20,})\b/g, '[секретный ключ скрыт]')
    .slice(0, 5000);
}

function deriveClientName(email) {
  const local = email.split('@')[0].replace(/[._-]+/g, ' ').trim().slice(0, 100);
  return local.length >= 2 ? local : 'Клиент';
}

function deriveSubject(message) {
  const firstSentence = message.split(/[.!?\n]/)[0].trim();
  const subject = (firstSentence || message).slice(0, 80).trim();
  return subject.length >= 3 ? subject : 'Новое обращение';
}

export function validateContactAndRequest(data) {
  const email = String(data.email || '').trim().toLowerCase();
  const website_url = String(data.website_url || '').trim();
  const originalMessage = String(data.message || '').trim();
  if (originalMessage.length < 12 || originalMessage.length > 5000) throw new Error('Описание должно содержать от 12 до 5000 символов.');
  const message = redactSensitiveText(originalMessage);

  // Имя и тема больше не запрашиваются у клиента: берём их из email и описания.
  const client_name = String(data.client_name || '').trim() || deriveClientName(email);
  const subject = String(data.subject || '').trim() || deriveSubject(message);
  if (client_name.length < 2 || client_name.length > 100) throw new Error('Укажите имя длиной от 2 до 100 символов.');
  if (!isWellFormedEmail(email)) throw new Error('Проверьте адрес электронной почты: например, name@company.ru.');
  if (subject.length < 3 || subject.length > 180) throw new Error('Тема должна содержать от 3 до 180 символов.');
  if (message.length < 12 || message.length > 5000) throw new Error('Описание должно содержать от 12 до 5000 символов.');
  if (website_url && (website_url.length > 300 || !/^https?:\/\//i.test(website_url))) throw new Error('Адрес сайта должен начинаться с http:// или https://.');
  return { client_name, email, website_url, subject, message, secretsRedacted: message !== originalMessage };
}

export async function getIntakeForClient(supabase, intakeId, email) {
  if (!/^[0-9a-f-]{36}$/i.test(String(intakeId || ''))) return null;
  const { data, error } = await supabase.from('ticket_intakes')
    .select('*, clients!inner(full_name,email), client_websites(url)')
    .eq('id', intakeId).eq('clients.email', String(email || '').trim().toLowerCase())
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

function buildSummary(clientName, structured, taskType) {
  const parts = [
    `Клиент: ${clientName || 'не указан'}.`,
    `Тип задачи: ${TASK_TYPE_LABELS[taskType] || 'Другой запрос'}.`,
    isMeaningfulText(structured.problem_or_goal) ? `Цель / проблема: ${structured.problem_or_goal}` : '',
    isMeaningfulText(structured.expected_result) ? `Ожидается: ${structured.expected_result}` : '',
    isMeaningfulText(structured.actual_result) ? `Сейчас: ${structured.actual_result}` : '',
  ];
  return parts.filter(Boolean).join(' ').slice(0, 700);
}

const CATEGORY_BY_TASK = {
  create_site: 'Функциональность',
  change_design: 'Функциональность',
  content: 'Контент',
  fix_bug: 'Техническая ошибка',
  other: 'Другое',
};

// Для каждого вопроса сервера, на который клиент ответил содержательно, записывает ответ в поле,
// которое этот вопрос запрашивал. Существующие значения, извлечённые моделью, не перезаписываются.
function harvestClientAnswers(history, taskType, structured) {
  const requirements = REQUIREMENTS[taskType] || [];
  let asked = null;
  for (const item of history) {
    if (item.role === 'assistant') {
      asked = requirements.find((requirement) => String(item.content || '').includes(requirement.question)) || null;
      continue;
    }
    const answer = String(item.content || '').trim();
    if (asked && isMeaningfulText(answer) && !isMeaningfulText(structured[asked.field])) {
      structured[asked.field] = answer.slice(0, 1200);
    }
    asked = null;
  }
}

const VALID_TASK_TYPES = ['create_site', 'fix_bug', 'change_design', 'content', 'other'];

// Объединяет поля модели с уже сохранёнными: пустой ответ модели не стирает известные сведения.
function mergeStructured(stored, fresh) {
  const result = { ...stored };
  for (const [key, value] of Object.entries(fresh || {})) {
    const text = String(value || '').trim();
    if (text) result[key] = text;
  }
  return result;
}

function bulletList(value) {
  return String(value || '').split(/\n+/).map((item) => item.trim()).filter(Boolean)
    .map((item) => item.startsWith('-') ? item : `- ${item}`).join('\n');
}

// Гарантирует, что административный результат остаётся полезным даже если модель
// заполнила только базовые поля. Источник истины — вся переписка и сохранённая структура.
function completeAdminAnalysis(structured, summary, clientMessages, missing) {
  const result = { ...structured };
  if (!isMeaningfulText(result.project_description)) {
    result.project_description = clientMessages.join('\n').slice(0, 3000);
  }
  if (!isMeaningfulText(result.functional_requirements)) {
    result.functional_requirements = bulletList([
      result.expected_result,
      result.acceptance_criteria,
    ].filter(isMeaningfulText).join('\n'));
  }
  result.additional_wishes = bulletList(result.additional_wishes);
  if (!isMeaningfulText(result.unknowns) && missing.length) {
    result.unknowns = bulletList(missing.map((item) => item.question).join('\n'));
  }
  if (!isMeaningfulText(result.improved_prompt)) {
    const sections = [
      `Задача: ${summary}`,
      result.project_description ? `Описание проекта:\n${result.project_description}` : '',
      result.functional_requirements ? `Функциональные требования:\n${result.functional_requirements}` : '',
      result.additional_wishes ? `Дополнительные пожелания:\n${result.additional_wishes}` : '',
      result.constraints ? `Ограничения:\n${result.constraints}` : '',
      result.unknowns ? `Требуется уточнить:\n${result.unknowns}` : '',
      'Не добавлять требования, которых клиент не подтверждал.',
    ];
    result.improved_prompt = sections.filter(Boolean).join('\n\n').slice(0, 6000);
  }
  return result;
}

export async function buildAndSaveAssistantTurn(supabase, intake, history) {
  const clientMessages = history.filter((item) => item.role === 'user')
    .map((item) => String(item.content || '').trim()).filter(Boolean);
  const clientName = intake.clients?.full_name || '';
  const websiteUrl = intake.client_websites?.url || '';
  const conversationText = clientMessages.join('\n');
  const storedStructured = intake.ai_structured_request && typeof intake.ai_structured_request === 'object'
    ? intake.ai_structured_request : {};
  const storedTaskType = detectTaskType(conversationText, storedStructured.request_type || '');
  const storedAssessment = assessIntake(storedStructured, storedTaskType);

  const modelInfo = { subject: intake.subject, website_url: websiteUrl, client_name: clientName };
  const callModel = (extra = {}) => runIntakeTurn(history, modelInfo, supabase, {
    stored_structured: storedStructured,
    missing_labels: storedAssessment.missing.map((item) => item.label),
    ...extra,
  });

  let turn;
  try {
    turn = await callModel();
  } catch (error) {
    // Ошибка API не подменяется демо-ответом. Клиент видит понятное сообщение,
    // заявка не передаётся, состояние не меняется.
    const reason = error instanceof AIProviderError
      ? error.userMessage
      : 'Внутренняя ошибка при обращении к ИИ. Попробуйте позже.';
    console.error('Intake AI turn failed:', error?.code || 'unknown', error?.message || '');
    const message = `ИИ-координатор сейчас не может ответить. ${reason} Ваше сообщение сохранено, заявка пока не передана специалисту. Отправьте сообщение ещё раз, когда ИИ будет доступен.`;
    const { error: messageError } = await supabase.from('ticket_intake_messages').insert({
      intake_id: intake.id, sender: 'assistant', content: message,
    });
    if (messageError) throw new Error(`Не удалось сохранить сообщение об ошибке ИИ: ${messageError.message}`);
    const { error: updateError } = await supabase.from('ticket_intakes').update({
      state: 'collecting', ai_mode: 'error', ai_provider: null, ai_model: null, updated_at: new Date().toISOString(),
    }).eq('id', intake.id);
    if (updateError) throw new Error(`Не удалось обновить состояние заявки: ${updateError.message}`);
    return {
      ready_for_handoff: false, assistant_message: message, mode: 'error',
      completeness_score: Number(intake.ai_completeness_score) || 0,
      missing_questions: intake.ai_missing_questions || [], client_message_count: clientMessages.length,
      summary: intake.ai_summary || '', structured_request: storedStructured,
      category: intake.ai_category, priority: intake.ai_priority, suggested_reply: '',
    };
  }

  const analyze = (current) => {
    const isAi = current.mode === 'ai';
    const taskType = VALID_TASK_TYPES.includes(current.task_type) ? current.task_type : detectTaskType(conversationText, current.structured_request?.request_type || '');
    let structured;
    if (isAi && !current.unstructured) {
      structured = mergeStructured(storedStructured, current.structured_request);
    } else if (isAi) {
      structured = { ...storedStructured };
    } else {
      // Демо-режим: ответы клиента сопоставляются с вопросами демо-сценария.
      structured = mergeStructured(storedStructured, current.structured_request);
      harvestClientAnswers(history, taskType, structured);
    }
    structured.request_type = TASK_TYPE_LABELS[taskType];
    if (!isMeaningfulText(structured.problem_or_goal)) {
      const meaningful = clientMessages.filter(isMeaningfulText);
      if (meaningful.length) structured.problem_or_goal = meaningful.join('\n').slice(0, 1200);
    }
    if (!structured.affected_page && websiteUrl && taskType !== 'create_site') {
      structured.affected_page = websiteUrl.slice(0, 1200);
    }
    // Полнота и допуск к передаче считает сервер по содержанию полей, а не модель.
    const assessment = assessIntake(structured, taskType);
    const canHandoff = assessment.allRequiredMet && assessment.score >= 80;
    return { isAi, taskType, structured, assessment, canHandoff };
  };

  let analysis = analyze(turn);
  // Если заявка не готова, а модель не задала вопрос, один раз просим её задать вопрос.
  // Текст вопроса по-прежнему пишет модель.
  if (analysis.isAi && !analysis.canHandoff && analysis.assessment.missing.length && !String(turn.assistant_message).includes('?')) {
    try {
      const retry = await callModel({ require_question: analysis.assessment.missing[0].label });
      if (retry.mode === 'ai' && String(retry.assistant_message).includes('?')) {
        turn = retry;
        analysis = analyze(turn);
      }
    } catch (error) {
      console.error('Intake retry skipped:', error?.code || 'unknown');
    }
  }

  const { isAi, taskType, assessment, canHandoff } = analysis;
  const category = isAi && turn.category ? turn.category : (CATEGORY_BY_TASK[taskType] || 'Другое');
  const priority = turn.priority || 'Средний';
  const summary = isMeaningfulText(turn.summary) ? turn.summary : buildSummary(clientName, analysis.structured, taskType);
  const analysisBase = { ...analysis.structured };
  // Не оставляем старый итог после нового сообщения: если модель не обновила
  // динамические разделы, сервер пересобирает их из актуальной полной истории.
  if (!isMeaningfulText(turn.structured_request?.project_description)) analysisBase.project_description = '';
  if (!isMeaningfulText(turn.structured_request?.unknowns)) analysisBase.unknowns = '';
  if (!isMeaningfulText(turn.structured_request?.improved_prompt)) analysisBase.improved_prompt = '';
  const structured = completeAdminAnalysis(analysisBase, summary, clientMessages, assessment.missing);

  let assistantMessage;
  if (isAi) {
    // Ответ пишет модель по переписке. Сервер его не заменяет.
    assistantMessage = turn.assistant_message;
  } else if (canHandoff) {
    assistantMessage = `Информации достаточно для передачи специалисту. Сводка:\n\n${summary}\n\nПроверьте описание и нажмите «Подтвердить и передать специалисту».`;
  } else {
    const prefix = clientMessages.length > 1 && !isMeaningfulText(clientMessages[clientMessages.length - 1])
      ? 'Ответ пока не содержит сведений, нужных для заявки. ' : '';
    assistantMessage = `${prefix}${assessment.missing[0]?.question || 'Уточните, пожалуйста, детали задачи.'}`;
  }

  const { error: messageError } = await supabase.from('ticket_intake_messages').insert({
    intake_id: intake.id,
    sender: 'assistant',
    content: assistantMessage,
  });
  if (messageError) throw new Error(`Не удалось сохранить ответ ИИ: ${messageError.message}`);

  const missingQuestions = canHandoff ? [] : assessment.missing.map((item) => item.question);
  const { error: updateError } = await supabase.from('ticket_intakes').update({
    state: canHandoff ? 'ready' : 'collecting',
    ai_category: category,
    ai_priority: priority,
    ai_summary: summary,
    ai_missing_questions: missingQuestions,
    ai_structured_request: structured,
    ai_completeness_score: assessment.score,
    ai_suggested_reply: turn.suggested_reply || '',
    ai_mode: turn.mode,
    ai_provider: turn.provider || null,
    ai_model: turn.model || null,
    updated_at: new Date().toISOString(),
  }).eq('id', intake.id);
  if (updateError) throw new Error(`Не удалось обновить состояние уточнения: ${updateError.message}`);

  return {
    ready_for_handoff: canHandoff,
    assistant_message: assistantMessage,
    completeness_score: assessment.score,
    missing_questions: missingQuestions,
    structured_request: structured,
    summary,
    category,
    priority,
    suggested_reply: turn.suggested_reply || '',
    mode: turn.mode,
    provider: turn.provider,
    model: turn.model,
    client_message_count: clientMessages.length,
  };
}

export function createHandoffSummary(intake, turn) {
  const fields = turn.structured_request || {};
  const lines = [
    `Тема: ${intake.subject}`,
    `Тип: ${turn.category}`,
    `Приоритет (предварительно): ${turn.priority}`,
    `Краткая суть: ${turn.summary}`,
    fields.project_description ? `\nПОДРОБНОЕ ОПИСАНИЕ ПРОЕКТА:\n${fields.project_description}` : '',
    fields.functional_requirements ? `\nФУНКЦИОНАЛЬНЫЕ ТРЕБОВАНИЯ:\n${fields.functional_requirements}` : '',
    fields.additional_wishes ? `\nДОПОЛНИТЕЛЬНЫЕ ПОЖЕЛАНИЯ:\n${fields.additional_wishes}` : '',
    fields.unknowns ? `\nНЕУТОЧНЁННЫЕ МОМЕНТЫ:\n${fields.unknowns}` : '',
    fields.improved_prompt ? `\nГОТОВЫЙ УЛУЧШЕННЫЙ ПРОМТ:\n${fields.improved_prompt}` : '',
    ...[
      ['Цель / проблема', fields.problem_or_goal], ['Фактическое поведение', fields.actual_result],
      ['Ожидаемое поведение', fields.expected_result], ['Страница / раздел', fields.affected_page],
      ['Шаги воспроизведения', fields.reproduction_steps], ['Частота', fields.frequency],
      ['Когда началось', fields.when_started], ['Влияние на бизнес', fields.business_impact],
      ['Критерии приёмки', fields.acceptance_criteria], ['Среда', fields.environment], ['Ограничения', fields.constraints],
    ].filter(([, value]) => String(value || '').trim()).map(([label, value]) => `${label}: ${value}`),
  ];
  return lines.filter(Boolean).join('\n').slice(0, 7000);
}
