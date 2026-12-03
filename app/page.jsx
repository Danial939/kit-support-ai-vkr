'use client';

import { useEffect, useRef, useState } from 'react';
import {
  motion,
  useMotionValue,
  useMotionValueEvent,
  useScroll,
  useSpring,
  useTransform,
} from 'framer-motion';
import { ThinkingOrb } from 'thinking-orbs';
import { Input } from '@/components/ui/input';

const initial = { client_name: '', email: '', website_url: '', subject: '', message: '', company_website: '' };
const ACTIVE_INTAKE_KEY = 'kit-support-active-intake';
const RECENT_TICKETS_KEY = 'kit-support-recent-tickets';

const processSteps = [
  {
<<<<<<< HEAD
    time: '01', tag: 'Клиент', title: 'Создание черновика',
    desc: 'Клиент оставляет контактные данные и описывает задачу. Система сохраняет черновик обращения.',
  },
  {
    time: '02', tag: 'ИИ-координатор', title: 'Короткое уточнение задачи',
    desc: 'ИИ определяет тип запроса, задаёт только необходимые вопросы и формирует понятную сводку. Уточнение ограничено тремя ответами клиента.',
  },
  {
    time: '03', tag: 'Подтверждение клиента', title: 'Передача специалисту',
    desc: 'Клиент проверяет итоговое описание и сам подтверждает отправку. Только после этого создаётся заявка во входящих.',
  },
  {
    time: '04', tag: 'Специалист', title: 'Обработка и обратная связь',
    desc: 'Сотрудник рассматривает заявку, меняет её статус и отвечает клиенту. Переписка доступна в блоке проверки заявки.',
=======
    time: '01', tag: 'Автоматически', title: 'Регистрация обращения',
    desc: 'Система создаёт карточку, присваивает номер и связывает обращение с данными клиента и его сайта.',
  },
  {
    time: '02', tag: 'Искусственный интеллект', title: 'Первичный анализ ИИ',
    desc: 'Модель выделяет суть проблемы, предлагает категорию и приоритет, а также подготавливает черновик ответа.',
  },
  {
    time: '03', tag: 'Контроль специалиста', title: 'Проверка и обработка',
    desc: 'Сотрудник проверяет предложение ИИ, уточняет детали, назначает дальнейшие действия и меняет статус заявки.',
  },
  {
    time: '04', tag: 'Обратная связь', title: 'Ответ клиенту',
    desc: 'После проверки специалист сохраняет ответ. Клиент может вернуться на сайт и проверить статус обращения.',
>>>>>>> ebb8066b5b6ee0071d268a8aacaa7a2d7dd35c54
  },
];

function AnalysisCard() {
  // Interaction borrowed from the portfolio contact card: pointer tilt + gentle horizontal drag.
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const dragX = useMotionValue(0);
  const tiltX = useSpring(pointerY, { stiffness: 140, damping: 18 });
  const tiltY = useSpring(pointerX, { stiffness: 140, damping: 18 });
  const rotateY = useTransform([tiltY, dragX], ([hoverX, drag]) => hoverX * 18 + drag * 0.035);
  const rotateX = useTransform(tiltX, (value) => -value * 13);
  const rotateZ = useTransform(dragX, [-100, 100], [-3, 3]);

  function onPointerMove(event) {
    if (event.pointerType === 'touch') return;
    const rect = event.currentTarget.getBoundingClientRect();
    pointerX.set((event.clientX - rect.left) / rect.width - 0.5);
    pointerY.set((event.clientY - rect.top) / rect.height - 0.5);
  }

  function onPointerLeave() {
    pointerX.set(0);
    pointerY.set(0);
  }

  return (
    <div className="hero-card" aria-label="Пример анализа обращения искусственным интеллектом">
      <div className="hero-card-glow hero-card-glow-one" />
      <div className="hero-card-glow hero-card-glow-two" />
      <motion.div
        className="mini-window"
        drag="x"
        dragConstraints={{ left: -42, right: 42 }}
        dragElastic={0.28}
        dragMomentum={false}
        dragSnapToOrigin
        whileTap={{ scale: 0.985 }}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
        style={{ x: dragX, rotateX, rotateY, rotateZ, transformPerspective: 1050 }}
      >
        <div className="window-top">
          <div className="window-dots"><i /><i /><i /></div>
          <span>AI · ПЕРВИЧНЫЙ АНАЛИЗ</span>
        </div>
        <div className="sample-message">
          <span className="sample-label">ПРИМЕР ОБРАЩЕНИЯ</span>
          <p>«После обновления сайта форма обратной связи перестала отправлять заявки»</p>
        </div>
        <div className="analysis-row">
          <div><small>Категория</small><strong>Техническая ошибка</strong></div>
          <div><small>Приоритет</small><strong className="priority">Высокий</strong></div>
        </div>
        <div className="ai-status">
          <span className="check-icon">✓</span>
          <span><b>Черновик подготовлен</b><small>Сотрудник проверит результат анализа</small></span>
        </div>
        <div className="card-drag-hint"><span>↔</span> Карточку можно перемещать</div>
      </motion.div>
      <div className="hero-caption"><span className="hero-caption-dot" /> ИИ помогает сотруднику, а не заменяет его решение</div>
    </div>
  );
}

function ProcessTimeline() {
  const timelineRef = useRef(null);
  const { scrollYProgress } = useScroll({ target: timelineRef, offset: ['start 55%', 'end 55%'] });
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 30, restDelta: 0.001 });
  const [active, setActive] = useState(0);
  const [percent, setPercent] = useState(0);

  useMotionValueEvent(progress, 'change', (value) => {
    const safeProgress = Math.min(1, Math.max(0, value));
    setActive(Math.min(processSteps.length - 1, Math.floor(safeProgress * processSteps.length)));
    setPercent(Math.round(safeProgress * 100));
  });

  return (
    <section className="process-section" aria-labelledby="process-title">
      <div className="process-heading">
        <div>
          <div className="section-kicker">ПОСЛЕ ОТПРАВКИ</div>
          <h2 id="process-title">Что происходит после отправки?</h2>
        </div>
        <p className="muted">Четыре понятных этапа — от регистрации обращения до ответа специалиста. Прокручивайте страницу, чтобы увидеть ход процесса.</p>
      </div>

      <div className="process-layout">
        <aside className="process-aside">
          <div className="process-status">
            <span className="process-status-label">Путь обращения</span>
            <strong className="process-pct">{percent}<small>%</small></strong>
            <div className="progress-track"><motion.span className="progress-fill" style={{ scaleX: progress }} /></div>
            <ol className="process-dots" aria-hidden="true">
              {processSteps.map((step, index) => <li key={step.time} className={index <= active ? 'is-reached' : ''} />)}
            </ol>
            <div className="process-stage">
              <span>Этап {processSteps[active].time} / 04</span>
              <b>{processSteps[active].title}</b>
            </div>
            <p className="process-aside-note">Итоговый ответ клиенту отправляет и подтверждает специалист.</p>
          </div>
        </aside>

        <div className="process-timeline" ref={timelineRef}>
          <div className="process-line" aria-hidden="true"><motion.span className="process-line-fill" style={{ scaleY: progress }} /></div>
          {processSteps.map((step, index) => (
            <motion.article
              key={step.time}
              className={`process-step ${index === active ? 'is-active' : ''} ${index <= active ? 'is-passed' : ''}`}
              initial={{ opacity: 0, y: 28 }}
              whileInView={{ opacity: index <= active ? 1 : 0.56, y: 0 }}
              viewport={{ once: true, amount: 0.18 }}
              transition={{ duration: 0.7, delay: index * 0.06, ease: [0.22, 0.7, 0.2, 1] }}
            >
              <div className="step-marker"><span>{step.time}</span></div>
              <div className="step-card">
                <div className="step-meta"><span>{step.tag}</span><span>Этап {step.time} / 04</span></div>
                <h3>{step.title}</h3>
                <p>{step.desc}</p>
              </div>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function HomePage() {
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [intake, setIntake] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [intakeState, setIntakeState] = useState('collecting');
  const [intakeAnalysis, setIntakeAnalysis] = useState(null);
  const [lookup, setLookup] = useState({ id: '', email: '' });
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupResult, setLookupResult] = useState(null);
  const [lookupChoices, setLookupChoices] = useState([]);
  const [lookupError, setLookupError] = useState('');
  const [recentTickets, setRecentTickets] = useState([]);
  const [ticketMessage, setTicketMessage] = useState('');
  const [ticketMessageBusy, setTicketMessageBusy] = useState(false);
<<<<<<< HEAD
  const chatMessagesRef = useRef(null);
=======
>>>>>>> ebb8066b5b6ee0071d268a8aacaa7a2d7dd35c54

  useEffect(() => {
    try { setRecentTickets(JSON.parse(window.localStorage.getItem(RECENT_TICKETS_KEY) || '[]')); } catch { /* Ignore invalid local browser data. */ }
    const saved = window.localStorage.getItem(ACTIVE_INTAKE_KEY);
    if (!saved) return;
    try {
      const stored = JSON.parse(saved);
      if (!stored?.id || !stored?.email) return;
      fetch(`/api/intakes/${stored.id}?email=${encodeURIComponent(stored.email)}`, { cache: 'no-store' })
        .then(async (response) => ({ response, data: await response.json() }))
        .then(({ response, data }) => {
          if (response.ok && !data.submitted) {
            setIntake({ id: data.intake.id, email: data.intake.email });
            setChatMessages(data.messages || []);
            setIntakeState(data.intake.state || 'collecting');
            setIntakeAnalysis(data.analysis || null);
          } else if (data.ticket?.id) {
            setLookup({ id: data.ticket.id, email: stored.email });
            window.localStorage.removeItem(ACTIVE_INTAKE_KEY);
          } else {
            window.localStorage.removeItem(ACTIVE_INTAKE_KEY);
          }
        })
        .catch(() => { /* The form still works if restoring is temporarily unavailable. */ });
    } catch { window.localStorage.removeItem(ACTIVE_INTAKE_KEY); }
  }, []);

<<<<<<< HEAD
  useEffect(() => {
    const container = chatMessagesRef.current;
    if (!container) return;
    container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
  }, [chatMessages, chatBusy]);

=======
>>>>>>> ebb8066b5b6ee0071d268a8aacaa7a2d7dd35c54
  const change = (key) => (event) => setForm((old) => ({ ...old, [key]: event.target.value }));

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const response = await fetch('/api/intakes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось начать обращение.');
      const activeIntake = { id: data.intake_id, email: form.email };
      setIntake(activeIntake);
      window.localStorage.setItem(ACTIVE_INTAKE_KEY, JSON.stringify(activeIntake));
      setChatMessages(data.messages || []);
      setIntakeState(data.state || 'collecting');
      setIntakeAnalysis(data.analysis || null);
      setChatInput('');
    } catch (submitError) {
      setError(submitError.message || 'Ошибка отправки.');
    } finally {
      setBusy(false);
    }
  }

  async function sendChatMessage(event) {
    event.preventDefault();
    const message = chatInput.trim();
    if (!message || !intake || chatBusy) return;
    setChatBusy(true);
    setError('');
    setChatInput('');
    const optimisticId = `local-${Date.now()}`;
    setChatMessages((old) => [...old, { id: optimisticId, sender: 'client', content: message, created_at: new Date().toISOString() }]);
    try {
      const response = await fetch(`/api/intakes/${intake.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: intake.email, message }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось отправить сообщение.');
      setChatMessages(data.messages || []);
      setIntakeState(data.state || 'collecting');
      setIntakeAnalysis(data.analysis || null);
    } catch (sendError) {
      setChatMessages((old) => old.filter((item) => item.id !== optimisticId));
      setChatInput(message);
      setError(sendError.message || 'Ошибка отправки сообщения.');
    } finally {
      setChatBusy(false);
    }
  }

  async function confirmHandoff() {
    if (!intake || intakeState !== 'ready' || busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/intakes/${intake.id}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: intake.email, confirmed: true }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось передать заявку.');
      setResult(data);
      setLookup({ id: data.id, email: intake.email });
      window.localStorage.removeItem(ACTIVE_INTAKE_KEY);
      const previous = JSON.parse(window.localStorage.getItem(RECENT_TICKETS_KEY) || '[]').filter((item) => item.id !== data.id);
      const savedTickets = [{ id: data.id, email: intake.email, created_at: data.created_at }, ...previous].slice(0, 8);
      window.localStorage.setItem(RECENT_TICKETS_KEY, JSON.stringify(savedTickets));
      setRecentTickets(savedTickets);
      setIntake(null);
      setChatMessages([]);
      setIntakeAnalysis(null);
      setIntakeState('collecting');
      setForm(initial);
    } catch (confirmError) {
      setError(confirmError.message || 'Не удалось подтвердить заявку.');
    } finally {
      setBusy(false);
    }
  }

  async function lookupTicket(ticketId, email) {
    setLookupBusy(true);
    setLookupError('');
    setLookupResult(null);
    setLookupChoices([]);
    try {
      const response = await fetch('/api/tickets/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: ticketId, email }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось найти заявку.');
      if (data.tickets) setLookupChoices(data.tickets);
      else setLookupResult(data.ticket);
    } catch (lookupErrorValue) {
      setLookupError(lookupErrorValue.message || 'Ошибка поиска.');
    } finally {
      setLookupBusy(false);
    }
  }

  async function checkReply(event) {
    event.preventDefault();
    await lookupTicket(lookup.id, lookup.email);
  }

  async function sendTicketMessage(event) {
    event.preventDefault();
    if (!lookupResult || !ticketMessage.trim() || ticketMessageBusy) return;
    setTicketMessageBusy(true);
    setLookupError('');
    try {
      const response = await fetch(`/api/tickets/${lookupResult.id}/messages`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: lookup.email, message: ticketMessage }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось отправить сообщение.');
      setTicketMessage('');
      await lookupTicket(lookupResult.id, lookup.email);
    } catch (messageError) {
      setLookupError(messageError.message || 'Не удалось отправить сообщение.');
    } finally { setTicketMessageBusy(false); }
  }

  function startOver() {
    window.localStorage.removeItem(ACTIVE_INTAKE_KEY);
    setIntake(null);
    setChatMessages([]);
    setIntakeAnalysis(null);
    setIntakeState('collecting');
    setChatInput('');
    setError('');
  }

  return (
    <main className="page-shell">
      <nav className="topbar">
        <a className="brand" href="/">
          <span className="brand-mark">K</span><span>КИТ <b>Support AI</b></span>
        </a>
        <div className="topbar-actions">
          <a href="#check" className="nav-link">Проверить ответ</a>
          <a href="/admin" className="nav-admin">Кабинет сотрудника <span>↗</span></a>
        </div>
      </nav>

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><span className="pulse" /> ИНТЕЛЛЕКТУАЛЬНАЯ ОБРАБОТКА ЗАЯВОК</div>
          <h1>Поддержка сайта.<br /><span>Понятно. Быстро. В одном месте.</span></h1>
          <p className="hero-text">Опишите задачу один раз. ИИ уточнит важные детали, соберёт понятное техническое описание и передаст его специалисту только после вашего подтверждения.</p>
          <div className="hero-points">
            <div><span>01</span> Диалог вместо повторных звонков</div>
            <div><span>02</span> Структурированная заявка для команды</div>
            <div><span>03</span> Контроль статуса и ответ специалиста</div>
          </div>
        </div>
        <AnalysisCard />
      </section>

      <div className="demo-notice"><span>Учебный прототип</span><p>Демонстрационная информационная система для ВКР, не официальный канал поддержки ООО «Студия КИТ». Не отправляйте реальные пароли, ключи доступа или конфиденциальные сведения.</p></div>

      <section className="form-section" id="request">
        <div className="section-heading">
          <div className="section-kicker">НОВОЕ ОБРАЩЕНИЕ</div>
          <h2>{intake ? 'Уточним детали вместе' : 'Расскажите, что произошло'}</h2>
<<<<<<< HEAD
          <p className="muted">{intake ? 'ИИ задаёт только важные вопросы. Уточнение занимает не более трёх ответов клиента; оставшиеся детали можно согласовать со специалистом.' : 'Оставьте контактные данные и коротко опишите проблему или нужную доработку. Дальше ИИ поможет собрать описание — не более трёх уточняющих ответов.'}</p>
=======
          <p className="muted">{intake ? 'ИИ задаёт уточняющие вопросы, чтобы передать специалисту задачу без повторного сбора базовой информации.' : 'Оставьте контактные данные и коротко опишите проблему или нужную доработку. Дальше ИИ поможет собрать полное описание.'}</p>
>>>>>>> ebb8066b5b6ee0071d268a8aacaa7a2d7dd35c54
        </div>

        <div className="form-panel">
          {!intake && !result && (
            <form onSubmit={submit} className="ticket-form">
              <div className="field-row">
                <label>Ваше имя <em>*</em><Input required maxLength={100} value={form.client_name} onChange={change('client_name')} placeholder="Как к вам обращаться?" autoComplete="name" /></label>
                <label>Email для ответа <em>*</em><Input required type="email" maxLength={254} value={form.email} onChange={change('email')} placeholder="name@example.com" autoComplete="email" /></label>
              </div>
              <label>Адрес сайта <span className="optional-label">необязательно</span><Input type="url" maxLength={300} value={form.website_url} onChange={change('website_url')} placeholder="https://example.ru" /></label>
              <label>Тема обращения <em>*</em><Input required maxLength={180} value={form.subject} onChange={change('subject')} placeholder="Например, не отправляется форма заказа" /></label>
              <label>Опишите проблему или пожелание <em>*</em><textarea required minLength={12} maxLength={5000} rows={5} value={form.message} onChange={change('message')} placeholder="Что не работает или что хотите изменить? Опишите своими словами — детали ИИ уточнит в диалоге." /></label>
              <label className="honeypot" aria-hidden="true">Не заполняйте это поле<input tabIndex={-1} autoComplete="off" value={form.company_website} onChange={change('company_website')} /></label>
              {error && <div className="error-box" role="alert">{error}</div>}
              <div className="submit-row">
                <button className="primary-button submit-button" type="submit" disabled={busy}>
                  <span>{busy ? 'Подключаем ИИ…' : 'Начать уточнение'}</span>
                  <span className="submit-orb"><ThinkingOrb state={busy ? 'working' : 'listening'} size={20} theme="light" aria-label={busy ? 'ИИ подключается' : 'ИИ готов уточнить задачу'} /></span>
                  <span className="button-arrow">↗</span>
                </button>
                <p className="form-footnote">Заявка пока не отправляется специалисту. Сначала ИИ поможет собрать необходимые детали.</p>
              </div>
            </form>
          )}

          {intake && (
            <div className="intake-chat">
              <div className="intake-chat-head">
                <div className="intake-agent-mark"><ThinkingOrb state={chatBusy ? 'working' : 'breathing'} size={20} theme="light" /></div>
<<<<<<< HEAD
                <div><b>ИИ-координатор</b><span>{intakeState === 'ready' ? 'Детали собраны · ожидает вашего подтверждения' : 'Не более трёх уточнений · затем можно передать специалисту'}</span>{intakeAnalysis?.mode && <small className={`ai-mode-note ai-mode-${intakeAnalysis.mode}`}>{intakeAnalysis.mode === 'ai' ? 'Подключена языковая модель' : intakeAnalysis.mode === 'fallback' ? 'Временный резервный режим' : 'Демонстрационный режим · настройте API в админке'}</small>}</div>
                <span className={`intake-state-pill ${intakeState === 'ready' ? 'is-ready' : ''}`}>{intakeState === 'ready' ? 'Готово' : 'Диалог'}</span>
              </div>
              <div className="intake-chat-messages" ref={chatMessagesRef} aria-live="polite">
=======
                <div><b>ИИ-координатор</b><span>{intakeState === 'ready' ? 'Детали собраны · ожидает вашего подтверждения' : 'Уточняет задачу перед передачей специалисту'}</span>{intakeAnalysis?.mode && <small className={`ai-mode-note ai-mode-${intakeAnalysis.mode}`}>{intakeAnalysis.mode === 'ai' ? 'Подключена языковая модель' : intakeAnalysis.mode === 'fallback' ? 'Временный резервный режим' : 'Демонстрационный режим · настройте API в админке'}</small>}</div>
                <span className={`intake-state-pill ${intakeState === 'ready' ? 'is-ready' : ''}`}>{intakeState === 'ready' ? 'Готово' : 'Диалог'}</span>
              </div>
              <div className="intake-chat-messages" aria-live="polite">
>>>>>>> ebb8066b5b6ee0071d268a8aacaa7a2d7dd35c54
                {chatMessages.map((message) => (
                  <div className={`chat-message ${message.sender === 'client' ? 'from-client' : 'from-agent'}`} key={message.id}>
                   {message.sender !== 'client' && (
  <span className="chat-avatar">
    <span className="chat-avatar-dot">✳</span>
  </span>
)}
                    <div className="chat-bubble"><p>{message.content}</p><small>{message.sender === 'client' ? 'Вы' : 'ИИ-координатор'}</small></div>
                  </div>
                ))}
                {chatBusy && <div className="chat-typing"><span /><span /><span /> ИИ формирует уточняющий вопрос…</div>}
              </div>

              {intakeState === 'ready' && intakeAnalysis && (
                <div className="handoff-preview">
                  <div className="handoff-preview-top"><div><span className="section-kicker">СВОДКА ДЛЯ СПЕЦИАЛИСТА</span><h3>Проверьте итоговое описание</h3></div><b>{intakeAnalysis.completeness_score}%</b></div>
                  <p className="handoff-summary-text">{intakeAnalysis.summary}</p>
                  <div className="handoff-tags"><span>{intakeAnalysis.category}</span><span>Приоритет: {intakeAnalysis.priority}</span></div>
                  <details className="handoff-details"><summary>Посмотреть структурированные требования</summary>
                    <dl>{Object.entries(intakeAnalysis.structured_request || {}).filter(([, value]) => String(value || '').trim()).map(([key, value]) => (
                      <div key={key}><dt>{({ request_type: 'Тип задачи', problem_or_goal: 'Цель / проблема', actual_result: 'Фактическое поведение', expected_result: 'Ожидаемое поведение', affected_page: 'Страница / раздел', reproduction_steps: 'Шаги воспроизведения', frequency: 'Частота', when_started: 'Когда началось', business_impact: 'Влияние на бизнес', acceptance_criteria: 'Критерии приёмки', environment: 'Среда', constraints: 'Ограничения' })[key] || key}</dt><dd>{value}</dd></div>
                    ))}</dl>
                  </details>
                  <div className="handoff-actions"><button className="primary-button" onClick={confirmHandoff} disabled={busy}>{busy ? 'Передаём…' : 'Подтвердить и передать специалисту ↗'}</button><span>После подтверждения заявка появится в рабочей панели.</span></div>
                </div>
              )}

              {intakeState !== 'ready' && (
                <form className="intake-chat-compose" onSubmit={sendChatMessage}>
                  <textarea rows={2} maxLength={2500} value={chatInput} onChange={(event) => setChatInput(event.target.value)} placeholder="Ответьте на вопрос ИИ или добавьте важную деталь…" disabled={chatBusy} />
                  <button className="primary-button" disabled={chatBusy || chatInput.trim().length < 2}>{chatBusy ? 'Отправляем…' : 'Ответить ↗'}</button>
                </form>
              )}
              {intakeState === 'ready' && (
                <form className="intake-chat-compose revise-compose" onSubmit={sendChatMessage}>
                  <textarea rows={2} maxLength={2500} value={chatInput} onChange={(event) => setChatInput(event.target.value)} placeholder="Нужно что-то исправить или добавить? Напишите здесь…" disabled={chatBusy} />
                  <button className="secondary-button" disabled={chatBusy || chatInput.trim().length < 2}>Добавить</button>
                </form>
              )}
              {error && <div className="error-box" role="alert">{error}</div>}
              <div className="intake-chat-foot"><span>Диалог привязан к {intake.email}</span><button type="button" className="text-button" onClick={startOver}>Начать заново</button></div>
            </div>
          )}

          {result && (
            <div className="success-card" role="status">
              <div className="success-heading"><span className="success-icon">✓</span><div><b>Заявка передана специалисту</b><p>Номер заявки: <strong>{result.id}</strong></p></div></div>
              <p>ИИ собрал уточнения, а вы подтвердили итоговую сводку. Теперь обращение появилось во входящих у команды.</p>
              {result.category && <div className="result-grid"><div><small>Категория</small><b>{result.category}</b></div><div><small>Приоритет</small><b>{result.priority}</b></div></div>}
              <p className="small-note">Сохраните номер заявки и email. Проверить статус и ответ специалиста можно в блоке ниже.</p>
              <button type="button" className="secondary-button" onClick={() => setResult(null)}>Создать ещё одно обращение</button>
            </div>
          )}
        </div>
      </section>

      <ProcessTimeline />

      <section className="lookup-section" id="check">
        <div>
          <div className="section-kicker">ОБРАТНАЯ СВЯЗЬ</div>
          <h2>Проверить ответ по заявке</h2>
<<<<<<< HEAD
          <p className="muted">Введите номер заявки и email, указанный при её создании. Оба поля обязательны.</p>
          {recentTickets.length > 0 && <div className="recent-tickets"><b>Ваши заявки на этом устройстве</b>{recentTickets.map((ticket) => <button type="button" key={ticket.id} onClick={() => { setLookup({ id: ticket.id, email: ticket.email }); setLookupResult(null); setLookupError(''); }}>№ {ticket.id.slice(0, 8)} · {ticket.email}</button>)}</div>}
        </div>
        <form className="lookup-form" onSubmit={checkReply}>
          <label>Номер заявки <em>*</em><Input required value={lookup.id} onChange={(event) => setLookup((old) => ({ ...old, id: event.target.value }))} placeholder="Введите номер заявки" /></label>
=======
          <p className="muted">Введите email. Номер заявки можно указать сразу или выбрать из найденных обращений.</p>
          {recentTickets.length > 0 && <div className="recent-tickets"><b>Ваши заявки на этом устройстве</b>{recentTickets.map((ticket) => <button type="button" key={ticket.id} onClick={() => { setLookup({ id: ticket.id, email: ticket.email }); setLookupResult(null); setLookupError(''); }}>№ {ticket.id.slice(0, 8)} · {ticket.email}</button>)}</div>}
        </div>
        <form className="lookup-form" onSubmit={checkReply}>
          <label>Номер заявки <span className="optional-label">необязательно</span><Input value={lookup.id} onChange={(event) => setLookup((old) => ({ ...old, id: event.target.value }))} placeholder="Можно оставить пустым" /></label>
>>>>>>> ebb8066b5b6ee0071d268a8aacaa7a2d7dd35c54
          <label>Email<Input required type="email" value={lookup.email} onChange={(event) => setLookup((old) => ({ ...old, email: event.target.value }))} placeholder="name@example.com" /></label>
          <button className="secondary-button" disabled={lookupBusy}>{lookupBusy ? 'Проверяем…' : 'Проверить статус'} <span>↗</span></button>
          {lookupError && <div className="error-box" role="alert">{lookupError}</div>}
          {lookupChoices.length > 0 && <div className="lookup-choices"><b>Найдены ваши заявки</b>{lookupChoices.map((ticket) => <button type="button" key={ticket.id} onClick={() => { setLookup((old) => ({ ...old, id: ticket.id })); lookupTicket(ticket.id, lookup.email); }}><span>{ticket.subject}</span><small>{statusLabel(ticket.status)} · {new Date(ticket.created_at).toLocaleDateString('ru-RU')}</small></button>)}</div>}
          {lookupResult && <div className="lookup-result"><b>Статус: {statusLabel(lookupResult.status)}</b><p>{lookupResult.admin_reply || 'Специалист ещё не ответил. Когда появится ответ, он будет виден здесь.'}</p>
            <div className="ticket-thread" aria-label="Переписка по заявке">
              {(lookupResult.messages || []).length > 0 && (lookupResult.messages || []).map((message) => <div className={`ticket-thread-message ${message.sender}`} key={message.id}><b>{message.sender === 'admin' ? 'Специалист' : 'Вы'}</b><p>{message.content}</p><small>{new Date(message.created_at).toLocaleString('ru-RU')}</small></div>)}
            </div>
            {!['resolved', 'closed'].includes(lookupResult.status) && <form className="ticket-message-form" onSubmit={sendTicketMessage}><textarea rows={3} maxLength={4000} value={ticketMessage} onChange={(event) => setTicketMessage(event.target.value)} placeholder="Ответьте специалисту или добавьте важную деталь…" /><button className="secondary-button" disabled={ticketMessageBusy || ticketMessage.trim().length < 2}>{ticketMessageBusy ? 'Отправляем…' : 'Отправить сообщение'}</button></form>}
          </div>}
        </form>
      </section>

      <footer><span>КИТ Support AI · Демонстрационный прототип ВКР</span><div><a href="/admin">Вход для сотрудника ↗</a><a href="#request">Наверх ↑</a></div></footer>
    </main>
  );
}

function statusLabel(status) {
  return ({ new: 'Новая', accepted: 'Принята', in_progress: 'В работе', waiting_client: 'Ожидает клиента', resolved: 'Решена', closed: 'Закрыта' })[status] || status;
}
