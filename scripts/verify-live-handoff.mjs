// Real end-to-end verification against a running deployment (no mocks).
// TEST_BASE_URL=http://localhost:3000 TEST_EMAIL=qa@example.com npm run test:integration

const baseUrl = String(process.env.TEST_BASE_URL || '').replace(/\/$/, '');
const email = String(process.env.TEST_EMAIL || '').trim().toLowerCase();
if (!baseUrl || !email) {
  console.error('Set TEST_BASE_URL and TEST_EMAIL for the real test deployment.');
  process.exit(2);
}

async function post(path, body) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(`${path}: ${response.status} ${data.error || JSON.stringify(data)}`);
  return { response, data };
}

const originalMessages = [
  'Мне нужен сайт для продажи диванов.',
  'Диваны нужно раскладывать и показывать в разных положениях.',
  'Администратор должен добавлять товары в каталог.',
  'Покупатели должны оформлять заказы. Сайт рассчитан на розничных покупателей.',
];

const started = await post('/api/intakes', {
  client_name: 'Интеграционный тест', email, website_url: '',
  subject: `Проверка передачи ${new Date().toISOString()}`,
  message: originalMessages[0], company_website: '',
});
const intakeId = started.data.intake_id;
let current = started.data;
for (const message of originalMessages.slice(1)) {
  current = (await post(`/api/intakes/${intakeId}/messages`, { email, message })).data;
}

const clientMessages = (current.messages || []).filter((item) => item.sender === 'client').map((item) => item.content);
for (const message of originalMessages) {
  if (!clientMessages.includes(message)) throw new Error(`Original client message was changed or lost: ${message}`);
}
const analysis = current.analysis?.structured_request || {};
if (!String(analysis.project_description || '').trim()) throw new Error('AI project description is empty.');
if (!String(analysis.improved_prompt || '').trim()) throw new Error('Improved prompt is empty.');

const payload = { email, confirmed: current.state === 'ready', force: current.state !== 'ready' };
const first = await post(`/api/intakes/${intakeId}/submit`, payload);
const second = await post(`/api/intakes/${intakeId}/submit`, payload);
if (first.data.id !== second.data.id) throw new Error('Idempotency failed: duplicate ticket IDs returned.');
if (!second.data.already_submitted) throw new Error('Repeated transfer was not recognized.');
if (!first.data.specialist?.id) throw new Error('Ticket was not assigned to an active specialist.');

console.log(JSON.stringify({
  ok: true,
  intake_id: intakeId,
  ticket_id: first.data.id,
  specialist: first.data.specialist.name,
  original_messages: clientMessages.length,
  improved_prompt_length: analysis.improved_prompt.length,
}, null, 2));
