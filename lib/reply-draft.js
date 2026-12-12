// Черновик ответа клиенту по запросу сотрудника. Черновик никогда не отправляется сам:
// он попадает в поле ответа, и сотрудник решает, отправлять ли его.
export const DRAFT_TONES = ['brief', 'polite', 'detailed'];

const TONE_RULES = {
  brief: 'Коротко: 2–3 предложения, только по существу.',
  polite: 'Вежливо: 4–6 предложений, тёплый деловой тон, обращение на «вы».',
  detailed: 'Подробно: что уже понятно, что будет дальше и что нужно от клиента; 6–8 предложений.',
};

export function buildDraftMessages(ticket, tone = 'polite', clientThread = []) {
  const safeTone = DRAFT_TONES.includes(tone) ? tone : 'polite';
  const thread = clientThread.slice(-6).map((message) => `${message.sender === 'admin' ? 'Специалист' : 'Клиент'}: ${message.content}`);
  const facts = [
    `Тема: ${ticket.subject || 'не указана'}`,
    `Обращение клиента: ${ticket.message || 'не указано'}`,
    ticket.ai_summary ? `Суть по анализу ИИ: ${ticket.ai_summary}` : '',
    ticket.assigned_specialist?.display_name ? `Ответственный специалист: ${ticket.assigned_specialist.display_name}` : '',
    thread.length ? `Переписка после передачи заявки:\n${thread.join('\n')}` : '',
  ].filter(Boolean).join('\n');
  return [
    {
      role: 'system',
      content: [
        'Ты специалист технической поддержки веб-студии ООО «Студия КИТ». Напиши ответ клиенту на русском языке.',
        'Не выдумывай сроки, цены, причины проблемы и выполненные работы, если их нет в данных.',
        'Не проси пароли, токены и ключи доступа.',
        TONE_RULES[safeTone],
        'Верни только текст ответа, без заголовков, пояснений и кавычек.',
      ].join(' '),
    },
    { role: 'user', content: facts },
  ];
}
