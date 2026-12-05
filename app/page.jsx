'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { MotionConfig, motion } from 'framer-motion';
import { BorderBeam } from '@/components/ui/border-beam';
import { BotAvatar } from 'bot-avatars';
import Lenis from 'lenis';
import { Input } from '@/components/ui/input';
import { InfiniteSlider } from '@/components/ui/infinite-slider';
import AITextLoading from '@/components/ui/ai-text-loading';

const initial = { email: '', website_url: '', message: '', company_website: '' };
const ACTIVE_INTAKE_KEY = 'kit-support-active-intake';
const RECENT_TICKETS_KEY = 'kit-support-recent-tickets';

async function fetchJsonWithRetry(url, options, retries = 1) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(url, { ...options, signal: controller.signal });
      const text = await response.text();
      let data = {};
      try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text || 'Сервер вернул некорректный ответ.' }; }
      if (response.status < 500 || attempt === retries) return { response, data };
      lastError = new Error(data.error || 'Сервер временно недоступен.');
    } catch (error) {
      lastError = error;
      if (attempt === retries) break;
    } finally {
      window.clearTimeout(timeout);
    }
  }
  if (lastError?.name === 'AbortError') throw new Error('Сервер не ответил вовремя. Повторите передачу — дубликат не создастся.');
  throw new Error('Не удалось связаться с сервером. Проверьте подключение и повторите передачу — дубликат не создастся.');
}

function useTypingPlaceholder(phrase, startDelay = 350) {
  const [typed, setTyped] = useState('');
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setTyped(phrase);
      return undefined;
    }
    let index = 0;
    let timer;
    const typeNext = () => {
      index += 1;
      setTyped(phrase.slice(0, index));
      if (index < phrase.length) timer = window.setTimeout(typeNext, /[?,.]/.test(phrase[index - 1]) ? 190 : 58);
    };
    setTyped('');
    timer = window.setTimeout(typeNext, startDelay);
    return () => window.clearTimeout(timer);
  }, [phrase, startDelay]);
  return typed;
}

function TypingInput({ value, placeholder, className = '', ...props }) {
  const typed = useTypingPlaceholder(placeholder, 260);
  return <div className={`typing-field ${className}`}>
    {!value && <span className="typing-field-placeholder" aria-hidden="true">{typed}<i className="typing-cursor" /></span>}
    <Input {...props} value={value} placeholder="" aria-label={placeholder} />
  </div>;
}

function AutoGrowTextarea({ value, onChange, placeholder, className = '', minHeight = 68, submitOnEnter = false, ...props }) {
  const ref = useRef(null);
  const typed = useTypingPlaceholder(placeholder, 320);
  const resize = () => {
    const node = ref.current;
    if (!node) return;
    node.style.height = '0px';
    node.style.height = `${Math.max(minHeight, node.scrollHeight)}px`;
  };
  useLayoutEffect(resize, [value, minHeight]);

  return (
    <div className={`typing-textarea-wrap ${className}`}>
      {!value && <span className="typing-placeholder" aria-hidden="true">{typed}<i className="typing-cursor" /></span>}
      <textarea
        {...props}
        ref={ref}
        value={value}
        onChange={(event) => { resize(); onChange?.(event); }}
        onKeyDown={(event) => {
          props.onKeyDown?.(event);
          if (submitOnEnter && event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        placeholder=""
        aria-label={placeholder}
      />
    </div>
  );
}

function FallbackOrb({ size }) {
  return <span className="orb-fallback" style={{ width: size, height: size }} aria-hidden="true"><span /></span>;
}

// Индикатор «ИИ думает»: светящаяся сфера с вращающимся кольцом и мягкой пульсацией.
function ThinkingOrb({ state = 'working', size = 56 }) {
  return (
    <span className={`thinking-orb is-${state}`} style={{ width: size, height: size }} aria-hidden="true">
      <span className="thinking-orb-glow" />
      <span className="thinking-orb-core" />
      <span className="thinking-orb-ring" />
    </span>
  );
}

const EASE = [0.22, 0.7, 0.2, 1];

function SvgIcon({ children, size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

const icons = {
  chat: <path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 3v-3H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />,
  doc: <><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5" /><path d="M10 13h5M10 17h5" /></>,
  target: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3.5" /></>,
  layers: <><path d="M12 3l9 5-9 5-9-5 9-5z" /><path d="M3 13l9 5 9-5" /></>,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .9-1 1.5v.5" /><path d="M12 17h.01" /></>,
  send: <><path d="M4 12h15" /><path d="M13 6l6 6-6 6" /></>,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  check: <path d="M5 12.5l4.2 4.2L19 7" />,
  chevron: <path d="M9 6l6 6-6 6" />,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  spark: <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6" />,
  monitor: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /></>,
  chart: <><path d="M5 20v-6M12 20V6M19 20v-10" /><path d="M3 20h18" /></>,
};

const demoMessages = [
  { id: 'c1', role: 'client', time: '10:24', text: 'Нужен сайт для продажи диванов.' },
  { id: 'c2', role: 'client', time: '10:25', text: 'Важно показывать диван в сложенном и разложенном виде.' },
  { id: 'c3', role: 'client', time: '10:26', text: 'Нужны каталог, добавление товаров и оформление заказа.' },
  { id: 'a1', role: 'agent', time: '10:26', text: 'Собрал основное. Уточню аудиторию и способы оплаты — затем подготовлю бриф.' },
];

function BriefRow({ icon, title, text, done = false, active = false, locked = false }) {
  return (
    <li className={`kit-row${done ? ' is-done' : ''}${active ? ' is-active' : ''}${locked ? ' is-locked' : ''}`}>
      <span className="kit-row-icon"><SvgIcon size={22}>{icon}</SvgIcon></span>
      <div className="kit-row-body">
        <b>{title}</b>
        {typeof text === 'string' ? <p>{text}</p> : text}
      </div>
      <span className="kit-check" aria-hidden="true">
        {done && <SvgIcon size={14}>{icons.check}</SvgIcon>}
        {locked && <SvgIcon size={16}>{icons.lock}</SvgIcon>}
      </span>
    </li>
  );
}

function LiveProductDemo() {
  const [shown, setShown] = useState(0);
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(demoMessages.length);
      return undefined;
    }
    let timer;
    let count = 0;
    const advance = () => {
      if (count >= demoMessages.length) {
        timer = window.setTimeout(() => { count = 0; setShown(0); advance(); }, 4200);
        return;
      }
      if (demoMessages[count].role === 'agent') {
        setTyping(true);
        timer = window.setTimeout(() => {
          setTyping(false);
          count += 1;
          setShown(count);
          timer = window.setTimeout(advance, 1600);
        }, 1500);
      } else {
        timer = window.setTimeout(() => {
          count += 1;
          setShown(count);
          timer = window.setTimeout(advance, 900);
        }, 800);
      }
    };
    timer = window.setTimeout(advance, 700);
    return () => window.clearTimeout(timer);
  }, []);

  const reached = (step) => shown >= step;
  const filling = shown < demoMessages.length;

  return (
    <div className="kit-demo" aria-label="Пример диалога с ИИ-координатором">
        <div className="kit-chat">
          {demoMessages.slice(0, shown).map((message) => (
            <motion.div
              key={message.id}
              className={`kit-msg is-${message.role}`}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: EASE }}
            >
              {message.role === 'agent' && <BotAvatar type="ghost" size={64} color="#8fa77f" shading="plastic" state="default" interactive turn={1.4} jumpEvery={6} />}
              <div className="kit-bubble">
                {message.role === 'client' && <span className="kit-msg-icon"><SvgIcon size={18}>{icons.chat}</SvgIcon></span>}
                <p>{message.text}</p>
                <time>{message.time}</time>
              </div>
            </motion.div>
          ))}
          {typing && (
            <div className="kit-msg is-agent">
              <BotAvatar type="ghost" size={44} color="#8fa77f" shading="plastic" state="working" interactive turn={1.3} jumpEvery={9} />
              <div className="kit-typing-text" role="status" aria-label="ИИ печатает ответ">
                <AITextLoading texts={['ИИ печатает ответ…', 'Подбираю формулировку…', 'Уточняю детали…']} interval={1800} className="text-base font-semibold" containerClassName="p-0" />
              </div>
            </div>
          )}
        </div>

        <div className="kit-brief">
          <div className="kit-brief-head">
            <SvgIcon size={22}>{icons.doc}</SvgIcon>
            <b>Бриф</b>
            <small>(формируется)</small>
            <em>{filling ? 'Заполняется…' : 'Готов'}</em>
          </div>
          <ul className="kit-brief-rows">
            <BriefRow done={reached(1)} icon={icons.target} title="Цель" text={reached(1) ? 'Создать интернет-магазин диванов.' : '—'} />
            <BriefRow done={reached(3)} icon={icons.layers} title="Функции" text={reached(3) ? 'Каталог, карточка товара, оформление заказа.' : '—'} />
            <BriefRow
              active={reached(4)}
              icon={icons.help}
              title="Уточнить"
              text={reached(4) ? (
                <ul className="kit-questions">
                  <li>Кто основная аудитория?</li>
                  <li>Какие способы оплаты нужны?</li>
                  <li>Нужна ли доставка и её расчёт?</li>
                </ul>
              ) : 'Формируется…'}
            />
            <BriefRow locked icon={icons.send} title="Передача" text="После уточнения — передаём задачу команде разработки Студии КИТ." />
          </ul>
        </div>
      </div>
  );
}

function Reveal({ children, delay = 0, className = '' }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.8, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

function GooeyLoader({ size = 40 }) {
  const id = useId().replace(/:/g, '');
  const filterId = `goo-${id}`;
  return (
    <span className="gooey-loader" role="status" aria-label="Загрузка" style={{ width: size, height: size }}>
      <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: 'absolute' }}>
        <defs>
          <filter id={filterId}>
            <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="blur" />
            <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -9" result="goo" />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </defs>
      </svg>
      <span className="gooey-blobs" style={{ filter: `url(#${filterId})` }}>
        <span className="gooey-blob b1" />
        <span className="gooey-blob b2" />
        <span className="gooey-blob b3" />
      </span>
    </span>
  );
}

const arrowIcon = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14" />
    <path d="M13 6l6 6-6 6" />
  </svg>
);

function ArrowButton({ as: Tag = 'button', variant = 'primary', className = '', type = 'button', loading = false, children, ...props }) {
  return (
    <Tag
      className={`arrow-button ${variant === 'secondary' ? 'secondary-button' : 'primary-button'} ${className}`.trim()}
      {...(Tag === 'button' ? { type } : {})}
      aria-busy={loading || undefined}
      {...props}
    >
      <span className="arrow-button-label">{children}</span>
      {loading ? <GooeyLoader size={24} /> : (
        <span className="arrow-button-icon" aria-hidden="true">
          <span>{arrowIcon}</span>
          <span>{arrowIcon}</span>
        </span>
      )}
    </Tag>
  );
}

const STATUS_STEPS = ['Принято', 'В работе', 'Решено'];

function StatusPreview() {
  const [step, setStep] = useState(1);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const id = window.setInterval(() => setStep((current) => (current + 1) % STATUS_STEPS.length), 2200);
    return () => window.clearInterval(id);
  }, []);
  const columnCenter = (index) => 16.667 + index * 33.333;
  return (
    <>
      <div className="status-head">
        <SvgIcon size={22}>{icons.user}</SvgIcon>
        <b>Задача №7428</b>
        <em className="status-badge">{STATUS_STEPS[step]}</em>
      </div>
      <a className="status-owner" href="#check">
        <span className="specialist-avatar" aria-hidden="true">СР</span>
        <p><b>Специалист команды разработки</b><small>Назначен по профилю задачи</small></p>
        <SvgIcon size={20}>{icons.chevron}</SvgIcon>
      </a>
      <div className="status-stepper">
        <div className="status-line" aria-hidden="true">
          <motion.span className="status-line-fill" animate={{ width: `${step * 50}%` }} transition={{ duration: 0.9, ease: EASE }} />
        </div>
        {STATUS_STEPS.map((label, index) => (
          <span key={label} className={`status-dot${index <= step ? ' is-reached' : ''}`} style={{ left: `${columnCenter(index)}%` }} aria-hidden="true" />
        ))}
        <motion.span className="status-pill" aria-hidden="true" animate={{ left: `${columnCenter(step)}%` }} transition={{ duration: 0.9, ease: EASE }} />
        <ol className="status-labels">
          {STATUS_STEPS.map((label, index) => <li key={label} className={index === step ? 'is-active' : ''}>{label}</li>)}
        </ol>
      </div>
    </>
  );
}

const capabilities = [
  ['01', 'Разработка сайтов', 'Лендинги, корпоративные сайты, интернет-магазины.', icons.monitor],
  ['02', 'Поддержка и развитие', 'Техническая поддержка и доработка сайтов.', icons.gear],
  ['03', 'Продвижение', 'SEO, контекстная реклама, картографические сервисы.', icons.chart],
  ['04', 'Веб-приложения и системы', 'Личные кабинеты, инфоматы, отраслевые решения.', icons.layers],
];

const partners = [
  ['Ростсельмаш-лига','https://stdkit.ru/storage/uploads/Partner/1756895403_yTjko.png'], ['Команда Кравченко','https://stdkit.ru/storage/uploads/Partner/1756895436_GUjJR.png'],
  ['Новая Кубань','https://stdkit.ru/storage/uploads/Partner/1756895443_uMF4V.png'], ['Стройхлам','https://stdkit.ru/storage/uploads/Partner/1756895458_p4Nuu.png'],
  ['Флора Норильск','https://stdkit.ru/storage/uploads/Partner/1756895470_fi9xn.png'], ['Горячеключевской','https://stdkit.ru/storage/uploads/Partner/1756895517_B86RI.png'],
  ['Кубанский казачий хор','https://stdkit.ru/storage/uploads/Partner/1756895528_an4WA.png'], ['КубГАУ','https://stdkit.ru/storage/uploads/Partner/1756895575_7UpLN.png'],
  ['Предгорье Кавказа','https://stdkit.ru/storage/uploads/Partner/1756895587_ZTa2Z.png'], ['Мацеста Чай','https://stdkit.ru/storage/uploads/Partner/1756895599_sVVYu.png'],
  ['НЭСК','https://stdkit.ru/storage/uploads/Partner/1756895606_zaOps.png'], ['Японский сад','https://stdkit.ru/storage/uploads/Partner/1756895613_kLXIY.png'],
];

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
  const [ownerEmail, setOwnerEmail] = useState('');
  const [emailStep, setEmailStep] = useState('idle');
  const [emailCode, setEmailCode] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailError, setEmailError] = useState('');
  const emailVerified = emailStep === 'verified';

  async function requestEmailCode() {
    setEmailBusy(true);
    setEmailError('');
    try {
      const response = await fetch('/api/email-codes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.email }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось отправить код.');
      setEmailStep('sent');
      setEmailCode('');
    } catch (requestError) {
      setEmailError(requestError.message || 'Не удалось отправить код.');
    } finally {
      setEmailBusy(false);
    }
  }

  async function confirmEmailCode() {
    setEmailBusy(true);
    setEmailError('');
    try {
      const response = await fetch('/api/email-codes/verify', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.email, code: emailCode }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Неверный код.');
      setEmailStep('verified');
    } catch (verifyError) {
      setEmailError(verifyError.message || 'Не удалось проверить код.');
    } finally {
      setEmailBusy(false);
    }
  }
  const [recentTickets, setRecentTickets] = useState([]);
  const [ticketMessage, setTicketMessage] = useState('');
  const [ticketMessageBusy, setTicketMessageBusy] = useState(false);

  const chatMessagesRef = useRef(null);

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


  useEffect(() => {
    const container = chatMessagesRef.current;
    if (!container) return;
    container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
  }, [chatMessages, chatBusy]);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || window.matchMedia('(pointer: coarse)').matches) return undefined;
    const lenis = new Lenis({ duration: 1.1, smoothWheel: true, wheelMultiplier: 0.9, anchors: true });
    let frame;
    const raf = (time) => { lenis.raf(time); frame = requestAnimationFrame(raf); };
    frame = requestAnimationFrame(raf);
    return () => { cancelAnimationFrame(frame); lenis.destroy(); };
  }, []);

  const change = (key) => (event) => setForm((old) => ({ ...old, [key]: event.target.value }));

  async function submit(event) {
    event.preventDefault();
    if (!emailVerified) {
      setError('Сначала подтвердите почту: запросите код и введите его из письма.');
      return;
    }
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

  async function submitHandoff(force = false) {
    if (!intake || busy || chatBusy || (!force && intakeState !== 'ready')) return;
    if (force && !window.confirm('Передать заявку специалисту сейчас? Незаполненные детали останутся в диалоге, и специалист сможет уточнить их позже.')) return;
    setBusy(true);
    setError('');
    try {
      const { response, data } = await fetchJsonWithRetry(`/api/intakes/${intake.id}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: intake.email, confirmed: !force, force }),
      }, 1);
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

  function confirmHandoff() {
    return submitHandoff(false);
  }

  function forceHandoff() {
    return submitHandoff(true);
  }

  async function lookupTicket(ticketId, email, code = '') {
    setLookupBusy(true);
    setLookupError('');
    setLookupResult(null);
    setLookupChoices([]);
    try {
      const response = await fetch('/api/tickets/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: ticketId, email, code }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось найти заявку.');
      setOwnerEmail(email);
      if (data.tickets) {
        setLookupChoices(data.tickets);
        if (!data.tickets.length) setLookupError('По этому email заявок не найдено.');
      } else setLookupResult(data.ticket);
    } catch (lookupErrorValue) {
      setLookupError(lookupErrorValue.message || 'Ошибка поиска.');
    } finally {
      setLookupBusy(false);
    }
  }

  async function checkReply(event) {
    event.preventDefault();
    const query = lookup.id.trim();
    if (query.includes('@')) await lookupTicket('', query, '');
    else await lookupTicket('', lookup.email, query);
  }

  async function sendTicketMessage(event) {
    event.preventDefault();
    if (!lookupResult || !ticketMessage.trim() || ticketMessageBusy) return;
    setTicketMessageBusy(true);
    setLookupError('');
    try {
      const response = await fetch(`/api/tickets/${lookupResult.id}/messages`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: ownerEmail || lookup.email, message: ticketMessage }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось отправить сообщение.');
      setTicketMessage('');
      await lookupTicket(lookupResult.id, ownerEmail || lookup.email);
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
    <MotionConfig reducedMotion="user">
      <main className="studio-site">
        <nav className="studio-nav site-container">
          <a className="studio-brand" href="#top"><span>КИТ</span><b>КИТ Поддержка</b></a>
          <div className="studio-links">
            <a href="#possibilities">Возможности</a>
            <a href="#services">Услуги студии</a>
            <a href="#workflow">Как это работает</a>
            <a href="#partners">Проекты</a>
          </div>
          <a href="#check" className="studio-nav-button">Проверить заявку</a>
        </nav>

        <section className="studio-hero site-container" id="top">
          <Reveal><span className="studio-kicker">ИИ-ПОДДЕРЖКА ОТ СТУДИИ КИТ</span></Reveal>
          <Reveal delay={0.08}><h1>Обращение, которое<br />понимает вас.</h1></Reveal>
          <Reveal delay={0.16}><p>ИИ собирает контекст вашего запроса и передаёт понятную задачу в Студию КИТ.</p></Reveal>
          <Reveal delay={0.24}><div className="hero-actions"><ArrowButton as="a" href="#request">Создать обращение</ArrowButton><a className="secondary-button hero-secondary" href="#check">Проверить статус</a></div></Reveal>
        </section>

        <section className="site-container product-stage" id="possibilities">
          <LiveProductDemo />
          <div className="demo-cta"><ArrowButton as="a" href="#request" variant="secondary">Описать свою задачу</ArrowButton></div>
        </section>

        <section className="story-section" id="workflow">
          <div className="site-container story-grid">
            <Reveal className="story-copy">
              <h2>ИИ уточнит<br />только важное.</h2>
              <p>Разберёт суть обращения и задаст несколько точных вопросов, не заставляя повторять уже сказанное.</p>
            </Reveal>
            <Reveal delay={0.1} className="story-ui story-question">
              <BotAvatar type="ghost" size={72} color="#8fa77f" shading="plastic" state="default" interactive turn={1.5} jumpEvery={6} />
              <div className="story-question-body">
                <div className="story-bubble">
                  <p>Уточню несколько деталей.<br />Кто ваша основная аудитория<br />и какие способы оплаты планируете?</p>
                  <time>10:27</time>
                </div>
                <div className="story-answer">
                  <span>Основная аудитория — частные покупатели<i className="live-caret" /></span>
                  <span className="story-send" aria-hidden="true">→</span>
                </div>
              </div>
            </Reveal>
          </div>

          <div className="site-container story-grid">
            <Reveal className="story-copy">
              <h2>Из переписки —<br />в готовое ТЗ.</h2>
              <p>ИИ объединяет всю историю в цель, требования, пожелания и открытые вопросы для специалиста.</p>
            </Reveal>
            <Reveal delay={0.1} className="story-ui brief-preview">
              <div className="brief-doc">
                <div className="brief-doc-head"><SvgIcon size={22}>{icons.doc}</SvgIcon><span>Техническое задание</span></div>
                <ul>
                  <li className="is-done">Цель и контекст проекта</li>
                  <li className="is-done">Функции и ключевые разделы</li>
                  <li className="is-done">Требования и пожелания</li>
                  <li className="is-open">Открытые вопросы</li>
                </ul>
              </div>
              <div className="brief-ready">
                <span className="brief-ready-icon"><GooeyLoader size={56} /></span>
                <b>Готово к передаче</b>
                <p>Задача структурирована и готова для команды Студии КИТ.</p>
                <ArrowButton as="a" href="#check" className="brief-send">Передать специалисту</ArrowButton>
              </div>
            </Reveal>
          </div>

          <div className="site-container story-grid">
            <Reveal className="story-copy">
              <h2>Передано нужному<br />специалисту.</h2>
              <p>Заявка назначается профильному сотруднику, а вы видите её статус и продолжаете общение.</p>
            </Reveal>
            <Reveal delay={0.1} className="story-ui status-preview">
              <StatusPreview />
            </Reveal>
          </div>
        </section>

        <section className="conversion-section site-container" id="request">
          <Reveal className="conversion-heading">
            <h2>{intake ? 'Уточним детали вместе' : 'Начните с пары предложений'}</h2>
            <p>{intake ? 'ИИ уже собирает контекст. Ответьте на один короткий вопрос.' : 'Опишите задачу — ИИ уточнит детали и передаст её нужной команде.'}</p>
          </Reveal>
          <BorderBeam borderRadius={26} active={!result}>
            <div className="conversion-card">
            {!intake && !result && <form onSubmit={submit} className="ticket-form studio-ticket-form">
              <div className="field-row"><div className="email-verify">
                <span className="field-label">Email для ответа <em>*</em></span>
                <div className="email-verify-row">
                  <TypingInput required type="email" maxLength={254} value={form.email} disabled={emailVerified} onChange={(event) => { change('email')(event); setEmailStep('idle'); setEmailCode(''); setEmailError(''); }} placeholder="name@company.ru" autoComplete="email" />
                  <button type="button" className="secondary-button email-verify-button" onClick={requestEmailCode} disabled={emailBusy || emailVerified || !form.email.includes('@')}>
                    {emailStep === 'sent' ? 'Отправить снова' : 'Получить код'}
                  </button>
                </div>
                {emailStep === 'sent' && (
                  <div className="email-code-row">
                    <TypingInput value={emailCode} inputMode="numeric" maxLength={6} autoComplete="one-time-code" onChange={(event) => setEmailCode(event.target.value.replace(/\D/g, ''))} placeholder="Код из письма" />
                    <button type="button" className="primary-button email-confirm-button" onClick={confirmEmailCode} disabled={emailBusy || emailCode.length !== 6}>Подтвердить</button>
                  </div>
                )}
                {emailVerified && <span className="email-verified">Почта подтверждена</span>}
                {emailError && <span className="email-error" role="alert">{emailError}</span>}
              </div><label>Адрес сайта <span className="optional-label">необязательно</span><TypingInput type="url" maxLength={300} value={form.website_url} onChange={change('website_url')} placeholder="https://ваш-сайт.ru" /></label></div>
              <label>Опишите задачу <em>*</em><AutoGrowTextarea submitOnEnter required minLength={12} maxLength={5000} minHeight={104} value={form.message} onChange={change('message')} placeholder="Расскажите, что нужно сделать. Можно кратко — детали ИИ уточнит в диалоге." /></label>
              <label className="honeypot" aria-hidden="true">Не заполняйте<input tabIndex={-1} autoComplete="off" value={form.company_website} onChange={change('company_website')} /></label>
              {error && <div className="error-box" role="alert">{error}</div>}
              <div className="conversion-submit"><ArrowButton type="submit" disabled={busy} loading={busy}>{busy ? 'Подключаем ИИ…' : 'Создать обращение'}</ArrowButton><div className="form-bot"><BotAvatar type="ghost" size={58} color="#8fa77f" shading="plastic" state={busy ? 'working' : 'default'} interactive turn={1.5} jumpEvery={7} /><p>ИИ уточнит детали<br />и подготовит бриф</p></div></div>
            </form>}

            {intake && <div className="intake-chat studio-intake"><div className="intake-chat-head"><BotAvatar type="ghost" size={62} color="#8fa77f" shading="plastic" state={chatBusy ? 'working' : 'default'} interactive turn={1.5} jumpEvery={5} /><div><b>ИИ-координатор</b><span>{intakeState === 'ready' ? 'Бриф готов к подтверждению' : 'Собирает контекст по всей переписке'}</span></div><span className={`intake-state-pill ${intakeState === 'ready' ? 'is-ready' : ''}`}>{intakeState === 'ready' ? 'Готово' : 'Онлайн'}</span></div>
              <div className="intake-chat-messages" ref={chatMessagesRef} aria-live="polite">{chatMessages.map((message) => <div className={`chat-message ${message.sender === 'client' ? 'from-client' : 'from-agent'}`} key={message.id}>{message.sender !== 'client' && <BotAvatar type="ghost" size={34} color="#8fa77f" shading="plastic" state="default" interactive turn={1.3} jumpEvery={9} />}<div className="chat-bubble"><p>{message.content}</p><small>{message.sender === 'client' ? 'Вы' : 'ИИ-координатор'}</small></div></div>)}{chatBusy && <div className="chat-typing"><BotAvatar type="ghost" size={34} color="#8fa77f" shading="plastic" state="working" interactive turn={1.3} jumpEvery={9} /><AITextLoading texts={['ИИ печатает ответ…', 'Подбираю формулировку…', 'Уточняю детали…']} interval={1800} className="text-base font-semibold" containerClassName="p-0" /></div>}</div>
              {intakeState === 'ready' && intakeAnalysis && <div className="handoff-preview"><div className="handoff-preview-top"><div><span className="section-kicker">ГОТОВЫЙ БРИФ</span><h3>Проверьте итоговое описание</h3></div><b>{intakeAnalysis.completeness_score}%</b></div><p className="handoff-summary-text">{intakeAnalysis.summary}</p><div className="handoff-tags"><span>{intakeAnalysis.category}</span><span>Приоритет: {intakeAnalysis.priority}</span></div><div className="handoff-actions"><ArrowButton onClick={confirmHandoff} disabled={busy} loading={busy}>{busy ? 'Передаём…' : 'Подтвердить и передать'}</ArrowButton></div></div>}
              <form className="intake-chat-compose" onSubmit={sendChatMessage}><AutoGrowTextarea submitOnEnter maxLength={2500} minHeight={62} value={chatInput} onChange={(event) => setChatInput(event.target.value)} placeholder={intakeState === 'ready' ? 'Нужно что-то исправить или добавить?' : 'Ответьте на вопрос ИИ или добавьте важную деталь…'} disabled={chatBusy} /><button className={intakeState === 'ready' ? 'secondary-button' : 'primary-button'} disabled={chatBusy || chatInput.trim().length < 2}>{chatBusy ? <><GooeyLoader size={20} /> Отправляем…</> : 'Отправить'}</button></form>
              {error && <div className="error-box" role="alert">{error}</div>}<div className="intake-chat-foot"><span>Диалог привязан к {intake.email}</span><div><button type="button" className="text-button" onClick={forceHandoff} disabled={busy || chatBusy}>Передать сейчас</button><button type="button" className="text-button" onClick={startOver}>Начать заново</button></div></div>
            </div>}

            {result && <div className="success-card" role="status"><div className="success-heading"><span className="success-icon">✓</span><div><b>Заявка передана специалисту</b><p>Номер: <strong>{result.id}</strong></p></div></div>{result.specialist?.name && <p>Назначенный специалист: <b>{result.specialist.name}</b></p>}<button type="button" className="secondary-button" onClick={() => setResult(null)}>Создать ещё одно обращение</button></div>}
          </div>
          </BorderBeam>
        </section>

        <section className="services-section site-container" id="services">
          <span className="studio-kicker">ВОЗМОЖНОСТИ СТУДИИ КИТ</span>
          <h2>От идеи до работающего<br />цифрового продукта.</h2>
          <div className="capability-list">
            {capabilities.map(([number, title, description, icon], index) => (
              <motion.article
                key={number}
                className={index % 2 ? 'is-reverse' : ''}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.4 }}
                transition={{ duration: 0.6, delay: index * 0.05, ease: EASE }}
              >
                <strong>{number}</strong>
                <span className="cap-divider" aria-hidden="true" />
                <span className="cap-icon" aria-hidden="true"><SvgIcon size={44}>{icon}</SvgIcon></span>
                <h3>{title}</h3>
                <div className="cap-text"><p>{description}</p></div>
              </motion.article>
            ))}
          </div>
        </section>

        <section className="partners-section" id="partners">
          <div className="site-container">
            <h2>Нам доверяют сложные задачи</h2>
          </div>
          <div className="partners-slider">
            <span className="partners-arrow is-left" aria-hidden="true">‹</span>
            <InfiniteSlider gap={56} speed={36} speedOnHover={10}>
              {partners.map(([name, src]) => (
                <div className="partner-logo" key={name}>
                  <img src={src} alt={name} loading="lazy" />
                  <span>{name}</span>
                </div>
              ))}
            </InfiniteSlider>
            <span className="partners-arrow is-right" aria-hidden="true">›</span>
          </div>
        </section>

        <section className="studio-lookup site-container" id="check">
          <div className="lookup-card">
            <div className="lookup-intro">
              <h2>Проверить статус</h2>
              <p className="muted">Введите email, чтобы увидеть все свои заявки, или номер заявки и email, с которым она создана.</p>
              <a className="lookup-new-link" href="#request">Нет заявки? Создать обращение →</a>
          {recentTickets.length > 0 && <div className="recent-tickets"><b>Ваши заявки на этом устройстве</b>{recentTickets.map((ticket) => <button type="button" key={ticket.id} onClick={() => lookupTicket(ticket.id, ticket.email)}><span className="recent-number">Заявка № {ticket.id.slice(0, 8).toUpperCase()}</span><span className="recent-email">{ticket.email}</span></button>)}</div>}
            </div>
        <form className={`lookup-form${lookup.id.trim() && !lookup.id.includes('@') ? ' has-owner' : ''}`} onSubmit={checkReply}>
          <label className="lookup-query">Email или номер заявки<TypingInput required value={lookup.id} onChange={(event) => setLookup((old) => ({ ...old, id: event.target.value }))} placeholder="name@company.ru или ac1aa503" /></label>
          {lookup.id.trim() && !lookup.id.includes('@') && (
            <label className="lookup-owner-email">Email, с которым создана заявка<TypingInput required type="email" value={lookup.email} onChange={(event) => setLookup((old) => ({ ...old, email: event.target.value }))} placeholder="name@company.ru" /></label>
          )}
          <ArrowButton variant="secondary" type="submit" disabled={lookupBusy} loading={lookupBusy}>{lookupBusy ? 'Проверяем…' : 'Проверить статус'}</ArrowButton>
          {lookupError && <div className="error-box" role="alert">{lookupError}</div>}
        </form>
        {lookupChoices.length > 0 && <div className="lookup-choices"><b>Найдены ваши заявки</b>{lookupChoices.map((ticket) => <button type="button" key={ticket.id} onClick={() => lookupTicket(ticket.id, ownerEmail)}><span>{ticket.subject}</span><small>Заявка № {ticket.id.slice(0, 8).toUpperCase()} · {statusLabel(ticket.status)} · {new Date(ticket.created_at).toLocaleDateString('ru-RU')}</small></button>)}</div>}
        {lookupResult && <div className="lookup-result"><b>Статус: {statusLabel(lookupResult.status)}</b><p>{lookupResult.admin_reply || 'Специалист ещё не ответил. Когда появится ответ, он будет виден здесь.'}</p>
          <div className="ticket-thread" aria-label="Переписка по заявке">
            {(lookupResult.messages || []).length > 0 && (lookupResult.messages || []).map((message) => <div className={`ticket-thread-message ${message.sender}`} key={message.id}><b>{message.sender === 'admin' ? 'Специалист' : 'Вы'}</b><p>{message.content}</p><small>{new Date(message.created_at).toLocaleString('ru-RU')}</small></div>)}
          </div>
          {!['resolved', 'closed'].includes(lookupResult.status) && <form className="ticket-message-form" onSubmit={sendTicketMessage}><AutoGrowTextarea submitOnEnter maxLength={4000} minHeight={74} value={ticketMessage} onChange={(event) => setTicketMessage(event.target.value)} placeholder="Ответьте специалисту или добавьте важную деталь…" /><button className="secondary-button" disabled={ticketMessageBusy || ticketMessage.trim().length < 2}>{ticketMessageBusy ? <><GooeyLoader size={20} /> Отправляем…</> : 'Отправить сообщение'}</button></form>}
        </div>}
          </div>
        </section>

        <footer className="studio-footer site-container">
          <a className="studio-brand" href="#top"><span>КИТ</span><b>КИТ Поддержка</b></a>
          <p>Сложное становится простым.</p>
          <nav className="footer-links" aria-label="Разделы сайта">
            <a href="#possibilities">Возможности</a>
            <a href="#services">Услуги студии</a>
            <a href="#workflow">Как это работает</a>
            <a href="#partners">Проекты</a>
            <a href="/admin">Кабинет сотрудника ↗</a>
          </nav>
          <small>© ООО «Студия КИТ», {new Date().getFullYear()}</small>
        </footer>
      </main>
    </MotionConfig>
  );
}

function statusLabel(status) {
  return ({ new: 'Новая', accepted: 'Принята', in_progress: 'В работе', waiting_client: 'Ожидает клиента', resolved: 'Решена', closed: 'Закрыта' })[status] || status;
}
