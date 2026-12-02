import { runIntakeTurn } from './ai';

export function redactSensitiveText(value) {
  return String(value || '')
    .replace(/\b(password|passcode|пароль|токен|token|api[_ -]?key|ключ доступа)\b\s*[:=]\s*[^\s,;]+/gi, '$1: [скрыто]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+\/-]{16,}/gi, 'Bearer [скрыто]')
    .replace(/\b(sk-[A-Za-z0-9_-]{20,})\b/g, '[секретный ключ скрыт]')
    .slice(0, 5000);
}

export function validateContactAndRequest(data) {
  const client_name = String(data.client_name || '').trim();
  const email = String(data.email || '').trim().toLowerCase();
  const website_url = String(data.website_url || '').trim();
  const subject = String(data.subject || '').trim();
  const originalMessage = String(data.message || '').trim();
  if (originalMessage.length < 12 || originalMessage.length > 5000) throw new Error('Описание должно содержать от 12 до 5000 символов.');
  const message = redactSensitiveText(originalMessage);

  if (client_name.length < 2 || client_name.length > 100) throw new Error('Укажите имя длиной от 2 до 100 символов.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new Error('Проверьте адрес электронной почты.');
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

export async function buildAndSaveAssistantTurn(supabase, intake, history) {
  let turn;
  try {
    turn = await runIntakeTurn(history, {
      subject: intake.subject,
      website_url: intake.client_websites?.url || '',
      client_name: intake.clients?.full_name || '',
    }, supabase);
  } catch (error) {
    console.error('Intake AI turn failed; safe fallback is used:', error.message);
    turn = {
      assistant_message: 'Сейчас ИИ временно не может обработать ответ. Ваше сообщение сохранено. Пожалуйста, добавьте только те детали, которые считаете важными; после восстановления анализа мы продолжим уточнение.',
      ready_for_handoff: false, completeness_score: 40,
      category: 'Другое', priority: 'Средний',
      summary: history.filter((item) => item.role === 'user').map((item) => item.content).join('\n').slice(0, 900),
      missing_questions: ['Требуется повторная проверка полноты заявки после восстановления ИИ.'],
      structured_request: {}, suggested_reply: '', mode: 'fallback', provider: 'ИИ временно недоступен', model: null,
    };
  }

  const clientMessageCount = history.filter((item) => item.role === 'user').length;
  const structured = { ...(turn.structured_request || {}) };
  if (!structured.problem_or_goal) structured.problem_or_goal = intake.initial_message || '';
  const hasMeaningfulSummary = String(turn.summary || '').trim().length >= 20;
  const serverQuestions = [];
  if (!String(structured.problem_or_goal || '').trim() || String(structured.problem_or_goal).trim().length < 12) {
    serverQuestions.push('Сформулируйте, какую проблему нужно решить или какого результата вы хотите достичь.');
  }
  if (!String(structured.expected_result || '').trim() || String(structured.expected_result).trim().length < 8) {
    serverQuestions.push('Уточните, какой результат вы ожидаете увидеть после выполнения задачи.');
  }
  if (['Техническая ошибка', 'Доступность сайта'].includes(turn.category)) {
    if (!String(structured.actual_result || '').trim()) serverQuestions.push('Опишите, что происходит сейчас при попытке воспользоваться сайтом.');
    if (!String(structured.reproduction_steps || structured.when_started || '').trim()) serverQuestions.push('Уточните, как воспроизвести проблему или когда она впервые появилась.');
  }
  const missingQuestions = [...new Set([...(turn.missing_questions || []), ...serverQuestions])].slice(0, 5);
  const readyRequested = Boolean(turn.ready_for_handoff && turn.completeness_score >= 80);
  const canHandoff = Boolean(readyRequested && missingQuestions.length === 0 && hasMeaningfulSummary);
  const updatedTurn = { ...turn, structured_request: structured, missing_questions: missingQuestions, ready_for_handoff: canHandoff };
  const assistantMessage = canHandoff
    ? `Отлично, основные детали собраны. Я подготовил сводку для специалиста:\n\n${turn.summary || 'Описание задачи собрано в структурированных полях.'}\n\nПроверьте сводку ниже. Если всё верно, нажмите «Подтвердить и передать специалисту». Если нужно что-то исправить, напишите дополнение — я обновлю заявку.`
    : readyRequested && missingQuestions.length > 0
      ? `Перед передачей специалисту осталось уточнить несколько важных деталей:\n\n${missingQuestions.map((question) => `• ${question}`).join('\n')}\n\nОтветьте на них, пожалуйста, чтобы разработчик получил пригодное для работы описание.`
      : turn.assistant_message;

  const { error: messageError } = await supabase.from('ticket_intake_messages').insert({
    intake_id: intake.id,
    sender: 'assistant',
    content: assistantMessage,
  });
  if (messageError) throw new Error(`Не удалось сохранить ответ ИИ: ${messageError.message}`);

  const { error: updateError } = await supabase.from('ticket_intakes').update({
    state: canHandoff ? 'ready' : 'collecting',
    ai_category: turn.category,
    ai_priority: turn.priority,
    ai_summary: turn.summary,
    ai_missing_questions: updatedTurn.missing_questions,
    ai_structured_request: updatedTurn.structured_request,
    ai_completeness_score: turn.completeness_score,
    ai_suggested_reply: turn.suggested_reply,
    ai_mode: turn.mode,
    ai_provider: turn.provider || null,
    ai_model: turn.model || null,
    updated_at: new Date().toISOString(),
  }).eq('id', intake.id);
  if (updateError) throw new Error(`Не удалось обновить состояние уточнения: ${updateError.message}`);

  return { ...updatedTurn, ready_for_handoff: canHandoff, assistant_message: assistantMessage, client_message_count: clientMessageCount };
}

export function createHandoffSummary(intake, turn) {
  const fields = turn.structured_request || {};
  const lines = [
    `Тема: ${intake.subject}`,
    `Тип: ${turn.category}`,
    `Приоритет (предварительно): ${turn.priority}`,
    `Краткая суть: ${turn.summary}`,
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
