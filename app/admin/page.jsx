'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ThinkingOrb } from 'thinking-orbs';
import { Input } from '@/components/ui/input';

const STATUS = [
  ['new', 'Новая'], ['accepted', 'Принята'], ['in_progress', 'В работе'],
  ['waiting_client', 'Ожидает клиента'], ['resolved', 'Решена'], ['closed', 'Закрыта'],
];
const ROLE_LABELS = { owner: 'Владелец', admin: 'Администратор', agent: 'Специалист' };

const AI_PROVIDER_PRESETS = {
  deepseek: { base_url: 'https://api.deepseek.com', model: 'deepseek-v4-flash' },
  openrouter: { base_url: 'https://openrouter.ai/api/v1', model: 'baidu/ernie-5.5-flash-preview:free' },
  'free-deepseek-api': { base_url: 'https://ВАШ-ДОМЕН/v1', model: 'deepseek-chat' },
  'openai-compatible': { base_url: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
};

export default function AdminPage() {
  const [authMode, setAuthMode] = useState('checking');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginNotice, setLoginNotice] = useState('');
  const [setupForm, setSetupForm] = useState({ username: 'owner', display_name: '', password: '', confirm: '', setup_token: '' });
  const [setupTokenRequired, setSetupTokenRequired] = useState(false);
  const [setupAllowed, setSetupAllowed] = useState(true);
  const [currentUser, setCurrentUser] = useState(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [tickets, setTickets] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState({});
  const [filter, setFilter] = useState('all');
  const [aiStatus, setAiStatus] = useState(null);
  const [aiSettings, setAiSettings] = useState({ enabled: true, provider: 'openrouter', base_url: 'https://openrouter.ai/api/v1', model: 'baidu/ernie-5.5-flash-preview:free', instructions: '', api_key: '', clear_api_key: false });
  const [savingAI, setSavingAI] = useState(false);
  const [testingAI, setTestingAI] = useState(false);
  const [toast, setToast] = useState('');
  const [notificationPermission, setNotificationPermission] = useState('default');
  const [passwordForm, setPasswordForm] = useState({ current_password: '', new_password: '', confirm: '' });
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [newUser, setNewUser] = useState({ username: '', display_name: '', password: '', role: 'agent' });
  const [adminUsers, setAdminUsers] = useState([]);
  const [specialists, setSpecialists] = useState([]);
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [distributing, setDistributing] = useState(false);
  const [analytics, setAnalytics] = useState(null);
  const [analyticsError, setAnalyticsError] = useState('');
  const [analyticsRange, setAnalyticsRange] = useState(() => {
    const to = new Date();
    const from = new Date(to.getTime() - 29 * 24 * 3600 * 1000);
    const iso = (date) => date.toISOString().slice(0, 10);
    return { from: iso(from), to: iso(to) };
  });
  const [userSaving, setUserSaving] = useState(false);
  const [userError, setUserError] = useState('');
  const [resetTarget, setResetTarget] = useState(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetPasswordConfirm, setResetPasswordConfirm] = useState('');
  const [resetSaving, setResetSaving] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState('');
  const knownTicketIds = useRef(null);
  const pendingSaves = useRef(0);
  const [selectedId, setSelectedId] = useState(null);
  const [draftTones, setDraftTones] = useState({});
  const [drafting, setDrafting] = useState({});
  const [savingTickets, setSavingTickets] = useState({});

  const loadAIStatus = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/ai-status', { cache: 'no-store' });
      if (response.ok) {
        const data = await response.json();
        setAiStatus(data);
        setAiSettings({ enabled: data.enabled, provider: data.provider, base_url: data.baseUrl, model: data.model, instructions: data.instructions || '', api_key: '', clear_api_key: false });
      }
    } catch { /* inbox remains available */ }
  }, []);

  const loadTickets = useCallback(async (notifyAboutNew = false) => {
    const response = await fetch('/api/admin/tickets', { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Не удалось загрузить заявки.');
    const nextTickets = data.tickets || [];
    if (knownTicketIds.current && notifyAboutNew) {
      const fresh = nextTickets.filter((ticket) => !knownTicketIds.current.has(ticket.id));
      if (fresh.length > 0) {
        const notice = fresh.length === 1 ? `Новая подтверждённая заявка: ${fresh[0].subject}` : `Новых заявок: ${fresh.length}`;
        setToast(notice);
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
          new Notification('КИТ Support AI', { body: notice, tag: `kit-ticket-${fresh[0].id}` });
        }
      }
    }
    knownTicketIds.current = new Set(nextTickets.map((ticket) => ticket.id));
    setTickets(nextTickets);
    setDrafts((old) => {
      const next = { ...old };
      for (const ticket of nextTickets) if (!(ticket.id in next)) next[ticket.id] = ticket.admin_reply || '';
      return next;
    });
  }, []);

  const loadUsers = useCallback(async () => {
    const response = await fetch('/api/admin/users', { cache: 'no-store' });
    if (!response.ok) return;
    const data = await response.json();
    setAdminUsers(data.users || []);
  }, []);

  const enterWorkspace = useCallback(async (user) => {
    setCurrentUser(user);
    await loadTickets(false);
    setIsLoggedIn(true);
    setAuthMode('ready');
    await loadAIStatus();
    await loadSpecialists();
    await loadAnalytics().catch(() => {});
    if (user?.role === 'owner') await loadUsers();
  }, [loadTickets, loadAIStatus, loadUsers]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const meResponse = await fetch('/api/admin/me', { cache: 'no-store' });
        if (meResponse.ok) {
          const me = await meResponse.json();
          if (active) await enterWorkspace(me.user);
          return;
        }
        const setupResponse = await fetch('/api/admin/setup-status', { cache: 'no-store' });
        const setupData = await setupResponse.json();
        if (!setupResponse.ok) throw new Error(setupData.error || 'Не удалось проверить состояние админки.');
        if (active) {
          setSetupTokenRequired(Boolean(setupData.setupTokenRequired));
          setSetupAllowed(setupData.setupAllowed !== false);
          setAuthMode(setupData.setupRequired ? 'setup' : 'login');
        }
      } catch (initError) {
        if (active) { setError(initError.message); setAuthMode('blocked'); }
      }
    }
    initialize();
    if (typeof window !== 'undefined' && 'Notification' in window) setNotificationPermission(Notification.permission);
    return () => { active = false; };
  }, [enterWorkspace]);

  useEffect(() => {
    if (!isLoggedIn) return undefined;
    const timer = window.setInterval(() => {
      if (pendingSaves.current > 0) return;
      loadTickets(true).catch((err) => setError(err.message));
      loadSpecialists().catch(() => {});
    }, 10000);
    return () => window.clearInterval(timer);
  }, [isLoggedIn, loadTickets]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(''), 6500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function login(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Ошибка входа.');
      setPassword('');
      await enterWorkspace(data.user);
    } catch (loginError) { setError(loginError.message || 'Не удалось войти.'); }
    finally { setBusy(false); }
  }

  async function setupOwner(event) {
    event.preventDefault(); setBusy(true); setError('');
    if (setupForm.password !== setupForm.confirm) { setError('Пароли не совпадают.'); setBusy(false); return; }
    try {
      const response = await fetch('/api/admin/setup', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: setupForm.username, display_name: setupForm.display_name, password: setupForm.password, setup_token: setupForm.setup_token }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось создать владельца.');
      setSetupForm({ username: 'owner', display_name: '', password: '', confirm: '', setup_token: '' });
      await enterWorkspace(data.user);
      setToast('Владелец панели создан. Теперь можно приглашать сотрудников.');
    } catch (setupError) { setError(setupError.message || 'Ошибка первоначальной настройки.'); }
    finally { setBusy(false); }
  }

  async function updateTicket(id, changes) {
    setError('');
    pendingSaves.current += 1;
    setSavingTickets((old) => ({ ...old, [id]: true }));
    // Изменение видно сразу; если сервер вернёт ошибку, список перечитывается и значение откатывается.
    const optimistic = {};
    if ('status' in changes) optimistic.status = changes.status;
    if ('assigned_to' in changes) {
      optimistic.assigned_to = changes.assigned_to || null;
      const person = specialists.find((item) => item.id === changes.assigned_to);
      optimistic.assigned_specialist = person ? { id: person.id, display_name: person.display_name, role: person.role } : null;
    }
    setTickets((old) => old.map((ticket) => (ticket.id === id ? { ...ticket, ...optimistic } : ticket)));
    try {
      const response = await fetch(`/api/admin/tickets/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(changes),
        signal: AbortSignal.timeout(20000),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось сохранить изменения.');
      setToast('Изменения по заявке сохранены.');
    } catch (updateError) {
      setError(updateError.message || 'Ошибка сохранения. Значение возвращено.');
    } finally {
      pendingSaves.current -= 1;
      setSavingTickets((old) => ({ ...old, [id]: false }));
      if (pendingSaves.current === 0) await loadTickets(false).catch(() => {});
    }
  }

  async function loadSpecialists() {
    const response = await fetch('/api/admin/staff', { cache: 'no-store' });
    if (!response.ok) return;
    const data = await response.json();
    setSpecialists(data.staff || []);
  }

  async function loadAnalytics(range = analyticsRange) {
    setAnalyticsError('');
    const response = await fetch(`/api/admin/analytics?from=${range.from}&to=${range.to}`, { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) { setAnalyticsError(data.error || 'Не удалось загрузить аналитику.'); return; }
    setAnalytics(data);
  }

  async function distributeTickets() {
    setDistributing(true); setError('');
    try {
      const response = await fetch('/api/admin/tickets/distribute', { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось распределить заявки.');
      await loadTickets(false);
      setToast(data.assigned ? `Распределено заявок: ${data.assigned}.` : 'Нераспределённых заявок нет.');
    } catch (distributeError) { setError(distributeError.message || 'Ошибка распределения.'); }
    finally { setDistributing(false); }
  }

  async function generateDraft(ticket) {
    const id = ticket.id;
    const tone = draftTones[id] || 'polite';
    setDrafting((old) => ({ ...old, [id]: true })); setError('');
    try {
      const response = await fetch(`/api/admin/tickets/${id}/draft`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tone }),
        signal: AbortSignal.timeout(40000),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось сформировать ответ.');
      setDrafts((old) => ({ ...old, [id]: data.text }));
      setToast('Черновик ответа готов. Проверьте текст и отправьте.');
    } catch (draftError) {
      setError(draftError.message || 'Не удалось сформировать ответ.');
    } finally {
      setDrafting((old) => ({ ...old, [id]: false }));
    }
  }

  async function sendClientMessage(id) {
    const message = String(drafts[id] || '').trim();
    if (!message) return;
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/admin/tickets/${id}/messages`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось отправить сообщение.');
      setDrafts((old) => ({ ...old, [id]: '' }));
      await loadTickets(false);
      setToast('Сообщение сохранено и доступно клиенту в просмотре заявки.');
    } catch (sendError) { setError(sendError.message || 'Ошибка отправки сообщения.'); }
    finally { setBusy(false); }
  }

  async function copyPrompt(ticket) {
    const prompt = String(ticket.ai_structured_request?.improved_prompt || ticket.handoff_summary || '').trim();
    if (!prompt) return;
    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedPrompt(ticket.id);
      window.setTimeout(() => setCopiedPrompt((current) => current === ticket.id ? '' : current), 2000);
    } catch {
      setError('Не удалось скопировать промт. Разрешите браузеру доступ к буферу обмена.');
    }
  }

  async function saveAISettings(event) {
    event.preventDefault(); setSavingAI(true); setError('');
    try {
      const response = await fetch('/api/admin/ai-status', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(aiSettings),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось сохранить настройки ИИ.');
      await loadAIStatus(); setAiSettings((old) => ({ ...old, api_key: '', clear_api_key: false })); setToast(data.keySaved ? 'Настройки и новый API-ключ сохранены.' : data.keyCleared ? 'API-ключ удалён.' : 'Настройки ИИ-агента сохранены.');
    } catch (saveError) { setError(saveError.message || 'Ошибка сохранения настроек ИИ.'); }
    finally { setSavingAI(false); }
  }

  async function testAIConnection() {
    setTestingAI(true); setError('');
    try {
      const response = await fetch('/api/admin/ai-test', { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось проверить подключение ИИ.');
      setToast(data.message || `Подключение работает: ${data.provider} · ${data.model}`);
    } catch (testError) {
      setError(testError.message || 'Ошибка проверки подключения ИИ.');
    } finally {
      setTestingAI(false);
    }
  }

  async function changeOwnPassword(event) {
    event.preventDefault(); setPasswordSaving(true); setUserError('');
    if (passwordForm.new_password !== passwordForm.confirm) { setUserError('Новый пароль и подтверждение не совпадают.'); setPasswordSaving(false); return; }
    try {
      const response = await fetch('/api/admin/account/password', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ current_password: passwordForm.current_password, new_password: passwordForm.new_password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось изменить пароль.');
      setPasswordForm({ current_password: '', new_password: '', confirm: '' });
      await fetch('/api/admin/logout', { method: 'POST' });
      setIsLoggedIn(false); setCurrentUser(null); setTickets([]); setAuthMode('login');
      setUsername(currentUser?.username || '');
      setLoginNotice('Пароль успешно изменён. Войдите повторно с новым паролем.');
    } catch (changeError) { setUserError(changeError.message); }
    finally { setPasswordSaving(false); }
  }

  async function createStaffAccount(event) {
    event.preventDefault(); setUserSaving(true); setUserError('');
    try {
      const response = await fetch('/api/admin/users', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(newUser),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось создать учётную запись.');
      setNewUser({ username: '', display_name: '', password: '', role: 'agent' });
      await loadUsers(); setToast(`Учётная запись ${data.user.username} создана.`);
    } catch (createError) { setUserError(createError.message); }
    finally { setUserSaving(false); }
  }

  async function toggleStaff(user) {
    setUserError('');
    try {
      const response = await fetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_active', is_active: !user.is_active }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось изменить доступ.');
      await loadUsers(); setToast(user.is_active ? 'Доступ сотрудника отключён.' : 'Доступ сотрудника восстановлен.');
    } catch (toggleError) { setUserError(toggleError.message); }
  }

  async function resetStaffPassword(event, userId) {
    event.preventDefault();
    setUserError('');
    if (resetPassword !== resetPasswordConfirm) { setUserError('Новый пароль и подтверждение не совпадают.'); return; }
    setResetSaving(true);
    try {
      const response = await fetch(`/api/admin/users/${userId}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_password', new_password: resetPassword }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось изменить пароль сотрудника.');
      setResetTarget(null); setResetPassword(''); setResetPasswordConfirm('');
      setToast('Пароль сотрудника обновлён. Его текущие сессии завершены. Передайте новый пароль безопасным способом.');
      await loadUsers();
    } catch (resetError) { setUserError(resetError.message); }
    finally { setResetSaving(false); }
  }

  async function enableNotifications() {
    if (!('Notification' in window)) { setToast('Системные уведомления не поддерживаются. Новые заявки всё равно появятся внутри панели.'); return; }
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
    setToast(permission === 'granted' ? 'Уведомления браузера включены.' : 'Разрешение не выдано. Уведомления останутся внутри панели.');
  }

  async function logout() {
    try { await fetch('/api/admin/logout', { method: 'POST' }); } catch { /* cookie expires */ }
    knownTicketIds.current = null; setIsLoggedIn(false); setCurrentUser(null); setTickets([]); setAiStatus(null); setAuthMode('login');
  }

  if (authMode === 'checking') {
    return <main className="admin-shell login-shell"><section className="login-card"><div className="brand-mark">K</div><h1>Проверяем доступ…</h1><p className="muted">Подключаем защищённую рабочую панель.</p></section></main>;
  }

  if (!isLoggedIn) {
    return (
      <main className="admin-shell login-shell">
        <a className="back-link" href="/">← Вернуться на сайт</a>
        <section className="login-card">
          <div className="brand-mark">K</div>
          <div className="section-kicker">ЗАЩИЩЁННАЯ ЗОНА СОТРУДНИКОВ</div>
          {authMode === 'setup' ? (
            <>
              <h1>Создайте владельца панели</h1>
              <p className="muted">Это первоначальная настройка. Вы станете владельцем и сможете создавать учётные записи другим сотрудникам прямо на сайте.</p>
              {!setupAllowed && <div className="error-box" role="alert">Для безопасной первоначальной настройки на опубликованном сайте владелец должен задать INITIAL_OWNER_SETUP_TOKEN в серверных переменных окружения и перезагрузить приложение.</div>}
              <form onSubmit={setupOwner} className="ticket-form">
                {setupTokenRequired && <label>Одноразовый код первоначальной настройки<Input required type="password" autoComplete="off" value={setupForm.setup_token} onChange={(e) => setSetupForm((old) => ({ ...old, setup_token: e.target.value }))} placeholder="Код, заданный владельцем сайта" /></label>}
                <label>Имя владельца<Input required minLength={2} maxLength={100} value={setupForm.display_name} onChange={(e) => setSetupForm((old) => ({ ...old, display_name: e.target.value }))} placeholder="Например, Александр" /></label>
                <label>Логин<Input required minLength={3} maxLength={40} value={setupForm.username} onChange={(e) => setSetupForm((old) => ({ ...old, username: e.target.value.toLowerCase() }))} placeholder="owner" autoComplete="username" /></label>
                <label>Пароль<Input required type="password" minLength={12} value={setupForm.password} onChange={(e) => setSetupForm((old) => ({ ...old, password: e.target.value }))} placeholder="Не менее 12 символов, буквы и цифры" autoComplete="new-password" /></label>
                <label>Повторите пароль<Input required type="password" value={setupForm.confirm} onChange={(e) => setSetupForm((old) => ({ ...old, confirm: e.target.value }))} placeholder="Повторите пароль" autoComplete="new-password" /></label>
                {error && <div className="error-box" role="alert">{error}</div>}
                <button className="primary-button" disabled={busy || !setupAllowed}>{busy ? 'Создаём панель…' : 'Создать владельца и открыть админку ↗'}</button>
              </form>
              <p className="small-note">Пароль будет храниться в базе в виде криптографического хеша. Повторно посмотреть его нельзя, но владелец сможет изменить его в настройках.</p>
            </>
          ) : authMode === 'blocked' ? (
            <><h1>Панель не настроена</h1><p className="muted">{error}</p><p className="small-note">Сначала выполните SQL-файл <b>supabase/migrate_v3_workflow.sql</b> в Supabase, затем обновите эту страницу.</p><button className="secondary-button" onClick={() => window.location.reload()}>Проверить ещё раз ↻</button></>
          ) : (
            <>
              <h1>Панель обработки заявок</h1>
              <p className="muted">Войдите под своей учётной записью, чтобы просматривать обращения, контролировать диалоги ИИ и отвечать клиентам.</p>
              {loginNotice && <div className="success-inline" role="status">{loginNotice}</div>}
              <form onSubmit={login} className="ticket-form">
                <label>Логин<Input required autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Ваш логин" /></label>
                <label>Пароль<Input required autoComplete="current-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Ваш пароль" /></label>
                {error && <div className="error-box" role="alert">{error}</div>}
                <button className="primary-button" disabled={busy}>{busy ? 'Проверяем…' : 'Войти в рабочую панель ↗'}</button>
              </form>
              <p className="small-note">Нет доступа? Попросите владельца создать для вас учётную запись.</p>
            </>
          )}
        </section>
      </main>
    );
  }

  const isOverdueTicket = (ticket, nowMs = Date.now()) => Boolean(ticket.due_at)
    && ['new', 'accepted', 'in_progress', 'waiting_client'].includes(ticket.status)
    && new Date(ticket.due_at).getTime() < nowMs;
  const dueLabel = (iso) => new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const nowMs = Date.now();
  const visible = tickets.filter((ticket) => (filter === 'all' || ticket.status === filter)
    && (assigneeFilter === 'all' || (assigneeFilter === 'unassigned' ? !ticket.assigned_to : ticket.assigned_to === assigneeFilter))
    && (!overdueOnly || isOverdueTicket(ticket, nowMs)));
  const overdueCount = tickets.filter((ticket) => isOverdueTicket(ticket, nowMs)).length;
  const activeTicket = visible.find((ticket) => ticket.id === selectedId) || null;
  const fieldRows = (text) => Math.min(12, Math.max(4, String(text || '').split('\n').length + Math.ceil(String(text || '').length / 85)));
  const STATUS_LABEL = (value) => STATUS.find(([key]) => key === value)?.[1] || value;

  // Подробная карточка одной выбранной заявки. Анализ ИИ и переписка свёрнуты, чтобы не загромождать страницу.
  const renderTicketDetail = (ticket) => {
    const clientName = ticket.clients?.full_name || 'Клиент';
    const clientEmail = ticket.clients?.email || 'Email не указан';
    const siteUrl = ticket.client_websites?.url || '';
    const intake = Array.isArray(ticket.ticket_intakes) ? ticket.ticket_intakes[0] : ticket.ticket_intakes;
    const conversation = intake?.ticket_intake_messages || [];
    const clientThread = [...(ticket.ticket_messages || [])].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    const replyText = drafts[ticket.id] ?? '';
    return (
      <article className="ticket-detail">
        <header className="ticket-detail-head">
          <div>
            <span className="ticket-id">#{ticket.id.slice(0, 8)}</span>
            <h3>{ticket.subject}</h3>
            <p className="muted">{clientName} · {clientEmail}{siteUrl ? ` · ${siteUrl}` : ''}</p>
          </div>
          <div className="ticket-detail-meta">
            <span className={`status-pill status-${ticket.status}`}>{STATUS_LABEL(ticket.status)}</span>
            {ticket.due_at && <span className={`due-badge${isOverdueTicket(ticket, nowMs) ? ' overdue' : ''}`}>{isOverdueTicket(ticket, nowMs) ? 'Просрочено · ' : 'Срок до '}{dueLabel(ticket.due_at)}</span>}
          </div>
        </header>

        <div className="detail-facts">
          <div><small>Категория</small><b>{ticket.ai_category || '—'}</b></div>
          <div><small>Приоритет</small><b>{ticket.ai_priority || '—'}</b></div>
          <div><small>Исполнитель</small><b>{ticket.assigned_specialist?.display_name || 'Не назначен'}</b></div>
          <div><small>Создана</small><b>{new Date(ticket.created_at).toLocaleString('ru-RU')}</b></div>
        </div>

        <section className="detail-section">
          <h4>Обращение клиента</h4>
          <p className="detail-text">{ticket.message || '—'}</p>
        </section>

        <div className="detail-controls">
          <label>Исполнитель<select value={ticket.assigned_to || ''} onChange={(e) => updateTicket(ticket.id, { assigned_to: e.target.value || null })}><option value="">Не назначен</option>{specialists.map((person) => <option key={person.id} value={person.id}>{person.display_name}</option>)}</select></label>
          <label>Статус<select value={ticket.status} onChange={(e) => updateTicket(ticket.id, { status: e.target.value })}>{STATUS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        </div>

        <section className="reply-block">
          <div className="reply-head">
            <label htmlFor={`reply-${ticket.id}`}>Ответ клиенту</label>
            <span className="char-count">{replyText.length} / 4000</span>
          </div>
          <textarea id={`reply-${ticket.id}`} className="reply-textarea" rows={fieldRows(replyText)} maxLength={4000}
            value={replyText} onChange={(e) => setDrafts((old) => ({ ...old, [ticket.id]: e.target.value }))}
            placeholder="Напишите ответ или сформируйте черновик." />
          <div className="reply-tools">
            <select value={draftTones[ticket.id] || 'polite'} onChange={(e) => setDraftTones((old) => ({ ...old, [ticket.id]: e.target.value }))} aria-label="Тон ответа">
              <option value="brief">Коротко</option>
              <option value="polite">Вежливо</option>
              <option value="detailed">Подробно</option>
            </select>
            <button type="button" className="secondary-button" disabled={drafting[ticket.id]} onClick={() => generateDraft(ticket)}>{drafting[ticket.id] ? 'Формируем…' : 'Сформировать ответ'}</button>
            <button type="button" className="primary-button" disabled={savingTickets[ticket.id] || !replyText.trim()} onClick={() => sendClientMessage(ticket.id)}>Отправить клиенту</button>
          </div>
          <p className="muted reply-note">Ответ появится на публичной странице в блоке «Проверить ответ по заявке». Email в прототипе не отправляется.</p>
        </section>

        {clientThread.length > 0 && (
          <details className="detail-fold">
            <summary>Переписка после передачи · {clientThread.length} сообщ.</summary>
            <div className="ticket-thread admin-thread">{clientThread.map((message) => <div className={`ticket-thread-message ${message.sender}`} key={message.id}><b>{message.sender === 'admin' ? 'Специалист' : 'Клиент'}</b><p>{message.content}</p><small>{new Date(message.created_at).toLocaleString('ru-RU')}</small></div>)}</div>
          </details>
        )}

        {conversation.length > 0 && (
          <details className="detail-fold">
            <summary>Диалог с ИИ-координатором · {conversation.length} сообщ.</summary>
            <div className="conversation-history-list">{conversation.map((message) => <div className={`history-message ${message.sender}`} key={message.id}><b>{message.sender === 'client' ? 'Клиент' : 'ИИ-координатор'}</b><p>{message.content}</p><small>{new Date(message.created_at).toLocaleString('ru-RU')}</small></div>)}</div>
          </details>
        )}

        <details className="detail-fold">
          <summary>Анализ переписки ИИ · полнота {ticket.ai_completeness_score || 0}%</summary>
          <div className="ai-box ai-analysis-box">
            <section><h4>1. Суть задачи</h4><p>{ticket.ai_summary || 'Суть задачи пока не сформирована.'}</p></section>
            <section><h4>2. Подробное описание проекта</h4><p>{ticket.ai_structured_request?.project_description || ticket.ai_structured_request?.problem_or_goal || 'Описание пока не сформировано.'}</p></section>
            <section><h4>3. Функциональные требования</h4><pre>{ticket.ai_structured_request?.functional_requirements || 'Не указаны.'}</pre></section>
            <section><h4>4. Дополнительные пожелания</h4><pre>{ticket.ai_structured_request?.additional_wishes || 'Не указаны.'}</pre></section>
            <section><h4>5. Неуточнённые моменты</h4><pre>{ticket.ai_structured_request?.unknowns || 'Существенных неуточнённых моментов нет.'}</pre></section>
            <section className="improved-prompt"><div className="prompt-heading"><h4>6. Улучшенный промт</h4><button type="button" className="secondary-button copy-prompt-button" onClick={() => copyPrompt(ticket)}>{copiedPrompt === ticket.id ? 'Скопировано ✓' : 'Копировать промт'}</button></div><pre>{ticket.ai_structured_request?.improved_prompt || ticket.handoff_summary || 'Промт пока не сформирован.'}</pre></section>
          </div>
        </details>
      </article>
    );
  };

  const unassignedCount = tickets.filter((ticket) => !ticket.assigned_to && !['resolved', 'closed'].includes(ticket.status)).length;
  const newCount = tickets.filter((ticket) => ticket.status === 'new').length;
  const openCount = tickets.filter((ticket) => !['resolved', 'closed'].includes(ticket.status)).length;
  const aiEnabled = Boolean(aiStatus?.configured && aiStatus?.enabled);

  return (
    <main className="admin-shell">
      <nav className="topbar">
        <a className="brand" href="/"><span className="brand-mark">K</span><span>КИТ <b>Support AI</b></span></a>
        <div className="topbar-actions"><a href="/" className="nav-link">Открыть публичную форму ↗</a><a href="#account-settings" className="nav-link">Настройки доступа</a><button className="text-button" onClick={logout}>Выйти</button></div>
      </nav>

      {toast && <div className="admin-toast" role="status"><span className="toast-dot" />{toast}<button onClick={() => setToast('')} aria-label="Закрыть уведомление">×</button></div>}

      <section className="admin-header">
        <div><div className="section-kicker">РАБОЧЕЕ ПРОСТРАНСТВО · {ROLE_LABELS[currentUser?.role] || 'Сотрудник'}</div><h1>Обработка заявок</h1><p className="muted">Здравствуйте, {currentUser?.display_name || currentUser?.username}. Новая заявка появляется здесь после того, как клиент ответил на уточнения ИИ и подтвердил сводку.</p></div>
        <div className="admin-header-actions"><button className="secondary-button" onClick={() => loadTickets(false).catch((err) => setError(err.message))}>Обновить ↻</button><button className="secondary-button" onClick={enableNotifications}>Уведомления {notificationPermission === 'granted' ? 'включены ✓' : 'включить'}</button></div>
      </section>

      <section className="agent-status-card">
        <div className="agent-status-orb"><ThinkingOrb state={aiEnabled ? 'breathing' : 'listening'} size={20} theme="light" /></div>
        <div className="agent-status-copy"><b>ИИ-координатор</b><span>{aiEnabled ? `Подключён · ${aiStatus.provider} · ${aiStatus.model}` : aiStatus?.enabled === false ? 'ИИ-агент отключён в настройках' : 'Демо-режим · требуется API-ключ'}</span></div>
        <span className={`agent-status-pill ${aiEnabled ? 'is-ready' : 'is-demo'}`}>{aiEnabled ? 'Активен' : 'Демо-режим'}</span>
      </section>

      <section className="agent-settings-card">
        <div className="agent-settings-heading"><div><div className="section-kicker">КОНФИГУРАЦИЯ АГЕНТА</div><h2>Настройки ИИ</h2><p className="muted">Настройте провайдера, модель, API-ключ и правила диалога прямо здесь. Для FreeDeepseekAPI укажите адрес отдельно размещённого прокси. Ключ шифруется на сервере перед сохранением в базе.</p></div><span className="settings-lock">Ключ API не отображается</span></div>
        <form className="agent-settings-form" onSubmit={saveAISettings}>
          <div className="field-row">
            <label>Провайдер<select disabled={currentUser?.role === 'agent'} value={aiSettings.provider} onChange={(e) => setAiSettings((old) => ({ ...old, ...AI_PROVIDER_PRESETS[e.target.value], provider: e.target.value }))}><option value="deepseek">DeepSeek API</option><option value="openrouter">OpenRouter</option><option value="free-deepseek-api">FreeDeepseekAPI (веб-прокси)</option><option value="openai-compatible">OpenAI-совместимый API</option></select></label>
            <label>Модель<Input readOnly={currentUser?.role === 'agent'} value={aiSettings.model} onChange={(e) => setAiSettings((old) => ({ ...old, model: e.target.value }))} placeholder="deepseek-v4-flash" maxLength={120} required /></label>
          </div>
          <label>API Base URL<Input readOnly={currentUser?.role === 'agent'} type="url" value={aiSettings.base_url} onChange={(e) => setAiSettings((old) => ({ ...old, base_url: e.target.value }))} placeholder="https://api.deepseek.com или https://ваш-прокси/v1" required /></label>
          <label>API-ключ провайдера<Input readOnly={currentUser?.role === 'agent'} type="password" autoComplete="new-password" value={aiSettings.api_key} onChange={(e) => setAiSettings((old) => ({ ...old, api_key: e.target.value, clear_api_key: false }))} placeholder={aiStatus?.hasStoredApiKey ? 'Ключ сохранён — оставьте пустым, чтобы не менять' : 'Вставьте API-ключ DeepSeek'} /></label>
          {aiStatus?.keyError && <div className="error-box" role="alert">{aiStatus.keyError}</div>}
          {aiStatus?.hasStoredApiKey && aiStatus?.keySource !== 'environment' && currentUser?.role !== 'agent' && <label className="agent-toggle"><input type="checkbox" checked={Boolean(aiSettings.clear_api_key)} onChange={(e) => setAiSettings((old) => ({ ...old, clear_api_key: e.target.checked, api_key: '' }))} /><span><b>Удалить сохранённый API-ключ</b><small>После удаления агент перейдёт в деморежим, если ключ не задан в переменных сервера.</small></span></label>}
          <p className="small-note">Ключ шифруется на сервере перед записью в базу и никогда не возвращается в браузер. Для шифрования используется SESSION_SECRET. Ключ, сохранённый через админку, имеет приоритет над резервным ключом из серверных переменных.</p>
          <label>Инструкции ИИ-координатору<textarea rows={4} maxLength={4000} readOnly={currentUser?.role === 'agent'} value={aiSettings.instructions} onChange={(e) => setAiSettings((old) => ({ ...old, instructions: e.target.value }))} placeholder="Например: задавай максимум два вопроса за раз, пиши простым языком, не запрашивай пароли и токены…" /></label>
          <label className="agent-toggle"><input type="checkbox" disabled={currentUser?.role === 'agent'} checked={aiSettings.enabled} onChange={(e) => setAiSettings((old) => ({ ...old, enabled: e.target.checked }))} /><span><b>Использовать ИИ-координатора</b><small>Если выключить, ИИ работает в демонстрационном режиме. Если ИИ включён, но API недоступен, клиент получает сообщение об ошибке, а не демо-ответ.</small></span></label>
          <div className="agent-settings-footer"><span className="small-note">{aiStatus?.keySource === 'environment' ? 'API-ключ задан в серверных переменных.' : aiStatus?.keySource === 'database' ? 'API-ключ сохранён в зашифрованном виде.' : 'API-ключ не настроен. Вставьте его в поле выше.'}</span><div className="agent-settings-actions"><button className="secondary-button" type="button" onClick={testAIConnection} disabled={testingAI || savingAI || currentUser?.role === 'agent'}>{testingAI ? 'Проверяем…' : 'Проверить подключение'}</button><button className="primary-button" disabled={savingAI || testingAI || currentUser?.role === 'agent'}>{savingAI ? 'Сохраняем…' : 'Сохранить настройки'} ↗</button></div></div>
        </form>
      </section>

      <section className="account-settings-card" id="account-settings">
        <div className="agent-settings-heading"><div><div className="section-kicker">УЧЁТНАЯ ЗАПИСЬ</div><h2>Настройки доступа</h2><p className="muted">Пароль и доступ к админке теперь управляются через этот интерфейс — без редактирования .env.local.</p></div><span className="settings-lock">{currentUser?.username}</span></div>
        <form className="agent-settings-form account-password-form" onSubmit={changeOwnPassword}>
          <h3>Изменить мой пароль</h3>
          <div className="field-row">
            <label>Текущий пароль<Input type="password" autoComplete="current-password" required value={passwordForm.current_password} onChange={(e) => setPasswordForm((old) => ({ ...old, current_password: e.target.value }))} /></label>
            <label>Новый пароль<Input type="password" autoComplete="new-password" minLength={12} required value={passwordForm.new_password} onChange={(e) => setPasswordForm((old) => ({ ...old, new_password: e.target.value }))} placeholder="Не менее 12 символов" /></label>
          </div>
          <label>Повторите новый пароль<Input type="password" autoComplete="new-password" minLength={12} required value={passwordForm.confirm} onChange={(e) => setPasswordForm((old) => ({ ...old, confirm: e.target.value }))} /></label>
          <div className="agent-settings-footer"><span className="small-note">Пароль хранится в виде хеша, восстановить его нельзя — только сменить.</span><button className="secondary-button" disabled={passwordSaving}>{passwordSaving ? 'Сохраняем…' : 'Изменить пароль'}</button></div>
        </form>

        {currentUser?.role === 'owner' && (
          <div className="staff-management">
            <div className="staff-management-heading"><div><h3>Доступ сотрудникам</h3><p className="muted">Создавайте отдельные логины и пароли для коллег. Доступ можно отключить в любой момент.</p></div><span>{adminUsers.length} учётных записей</span></div>
            <form className="agent-settings-form staff-create-form" onSubmit={createStaffAccount}>
              <div className="field-row">
                <label>Имя сотрудника<Input required minLength={2} maxLength={100} value={newUser.display_name} onChange={(e) => setNewUser((old) => ({ ...old, display_name: e.target.value }))} placeholder="Имя и фамилия" /></label>
                <label>Логин<Input required minLength={3} maxLength={40} value={newUser.username} onChange={(e) => setNewUser((old) => ({ ...old, username: e.target.value.toLowerCase() }))} placeholder="ivan.petrov" /></label>
              </div>
              <div className="field-row">
                <label>Временный пароль<Input required type="password" minLength={12} value={newUser.password} onChange={(e) => setNewUser((old) => ({ ...old, password: e.target.value }))} placeholder="Не менее 12 символов" /></label>
                <label>Роль<select value={newUser.role} onChange={(e) => setNewUser((old) => ({ ...old, role: e.target.value }))}><option value="agent">Специалист — работа с заявками</option><option value="admin">Администратор — заявки и настройки ИИ</option></select></label>
              </div>
              <div className="staff-create-footer"><span className="small-note">Владелец — это ты. Новым сотрудникам выдаются роли с ограниченными правами.</span><button className="primary-button" disabled={userSaving}>{userSaving ? 'Создаём…' : 'Создать доступ ↗'}</button></div>
            </form>
            <div className="staff-list">
              {adminUsers.map((user) => (
                <div className="staff-row" key={user.id}>
                  <div className="staff-avatar">{(user.display_name || user.username).slice(0, 1).toUpperCase()}</div>
                  <div className="staff-identity"><b>{user.display_name}</b><span>@{user.username} · {ROLE_LABELS[user.role]}</span></div>
                  <span className={`staff-state ${user.is_active ? 'active' : 'inactive'}`}>{user.is_active ? 'Активен' : 'Доступ закрыт'}</span>
                  {user.role !== 'owner' && <>
                    <button className="text-button" type="button" onClick={() => { setResetTarget(resetTarget === user.id ? null : user.id); setResetPassword(''); setResetPasswordConfirm(''); setUserError(''); }}>{resetTarget === user.id ? 'Отмена' : 'Сменить пароль'}</button>
                    <button className="text-button" type="button" onClick={() => toggleStaff(user)}>{user.is_active ? 'Отключить' : 'Включить'}</button>
                  </>}
                  {resetTarget === user.id && <form className="staff-reset-form" onSubmit={(event) => resetStaffPassword(event, user.id)}>
                    <label>Новый пароль<Input type="password" required minLength={12} value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} placeholder="Не менее 12 символов" /></label>
                    <label>Повторите пароль<Input type="password" required minLength={12} value={resetPasswordConfirm} onChange={(e) => setResetPasswordConfirm(e.target.value)} /></label>
                    <button className="secondary-button" disabled={resetSaving}>{resetSaving ? 'Сохраняем…' : 'Обновить пароль'}</button>
                  </form>}
                </div>
              ))}
            </div>
          </div>
        )}
        {userError && <div className="error-box" role="alert">{userError}</div>}
      </section>

      <div className="stats-grid">
        <div className="stat-card"><span>Всего заявок</span><b>{tickets.length}</b></div>
        <div className="stat-card"><span>Новые</span><b>{newCount}</b></div>
        <div className="stat-card"><span>Открытые</span><b>{openCount}</b></div>
        <div className="stat-card"><span>Просрочено</span><b>{overdueCount}</b></div>
        <div className="stat-card"><span>Без исполнителя</span><b>{unassignedCount}</b></div>
        <div className="stat-card"><span>Решённые</span><b>{tickets.filter((ticket) => ['resolved', 'closed'].includes(ticket.status)).length}</b></div>
      </div>

      {error && <div className="error-box" role="alert">{error}</div>}
      <div className="filter-row"><h2>Входящие обращения <span className="inbox-count">{visible.length}</span></h2><select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">Все статусы</option>{STATUS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>

      <div className="assignee-toolbar">
        <label>Исполнитель<select value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)}>
          <option value="all">Все исполнители</option>
          <option value="unassigned">Без исполнителя</option>
          {specialists.map((person) => <option key={person.id} value={person.id}>{person.display_name}</option>)}
        </select></label>
        <label className="overdue-toggle"><input type="checkbox" checked={overdueOnly} onChange={(e) => setOverdueOnly(e.target.checked)} /> Только просроченные</label>
        <button className="secondary-button" disabled={busy || distributing} onClick={distributeTickets}>{distributing ? 'Распределяем…' : 'Распределить автоматически'}</button>
      </div>

      <div className="ticket-table" role="table" aria-label="Список обращений">
        <div className="ticket-table-head" role="row">
          <span>Обращение</span><span>Клиент</span><span>Категория</span><span>Приоритет</span><span>Статус</span><span>Исполнитель</span><span>Срок</span>
        </div>
        {visible.length === 0 && <div className="empty-state">Подтверждённых заявок пока нет. Отправьте тестовое обращение и завершите диалог с ИИ на публичной странице.</div>}
        {visible.map((ticket) => {
          const active = activeTicket?.id === ticket.id;
          const overdue = isOverdueTicket(ticket, nowMs);
          return (
            <button key={ticket.id} type="button" role="row" className={`ticket-table-row${active ? ' is-active' : ''}`}
              aria-expanded={active} onClick={() => setSelectedId(active ? null : ticket.id)}>
              <span className="cell-main"><b>{ticket.subject}</b><small>#{ticket.id.slice(0, 8)} · {new Date(ticket.created_at).toLocaleDateString('ru-RU')}</small></span>
              <span>{ticket.clients?.full_name || 'Клиент'}</span>
              <span>{ticket.ai_category || '—'}</span>
              <span>{ticket.ai_priority || '—'}</span>
              <span><i className={`status-dot status-${ticket.status}`} />{STATUS_LABEL(ticket.status)}</span>
              <span>{ticket.assigned_specialist?.display_name || 'Не назначен'}</span>
              <span className={overdue ? 'due-text overdue' : 'due-text'}>{ticket.due_at ? dueLabel(ticket.due_at) : '—'}</span>
            </button>
          );
        })}
      </div>

      {activeTicket && renderTicketDetail(activeTicket)}

      <section className="analytics-card" aria-labelledby="analytics-title">
        <div className="filter-row"><h2 id="analytics-title">Аналитика обращений</h2></div>
        <div className="analytics-controls">
          <label>С даты<input type="date" value={analyticsRange.from} onChange={(e) => setAnalyticsRange((old) => ({ ...old, from: e.target.value }))} /></label>
          <label>По дату<input type="date" value={analyticsRange.to} onChange={(e) => setAnalyticsRange((old) => ({ ...old, to: e.target.value }))} /></label>
          <button className="secondary-button" onClick={() => loadAnalytics(analyticsRange).catch((err) => setAnalyticsError(err.message))}>Показать</button>
          <a className="secondary-button" href={`/api/admin/analytics?format=csv&from=${analyticsRange.from}&to=${analyticsRange.to}`}>Выгрузить CSV</a>
        </div>
        {analyticsError && <div className="error-box" role="alert">{analyticsError}</div>}
        {analytics && (
          <>
            <div className="stats-grid">
              <div className="stat-card"><span>Заявок за период</span><b>{analytics.total}</b></div>
              <div className="stat-card"><span>Открытых сейчас</span><b>{analytics.open}</b></div>
              <div className="stat-card"><span>Просрочено сейчас</span><b>{analytics.overdueOpen}</b></div>
              <div className="stat-card"><span>Решено за период</span><b>{analytics.resolvedInPeriod}</b></div>
              <div className="stat-card"><span>Соблюдение срока</span><b>{analytics.slaOnTimePercent === null ? '—' : `${analytics.slaOnTimePercent}%`}</b></div>
              <div className="stat-card"><span>Среднее время ответа, ч</span><b>{analytics.avgFirstResponseHours ?? '—'}</b></div>
              <div className="stat-card"><span>Среднее время решения, ч</span><b>{analytics.avgResolutionHours ?? '—'}</b></div>
            </div>
            <div className="analytics-grid">
              {[['По статусам', analytics.byStatus], ['По категориям', analytics.byCategory], ['По приоритетам', analytics.byPriority]].map(([title, values]) => (
                <div key={title} className="analytics-table"><h3>{title}</h3><table><tbody>{Object.entries(values).map(([name, count]) => <tr key={name}><td>{name}</td><td>{count}</td></tr>)}</tbody></table></div>
              ))}
            </div>
            <div className="analytics-table"><h3>По исполнителям</h3>
              <table><thead><tr><th>Исполнитель</th><th>Всего</th><th>Решено</th><th>Просрочено</th></tr></thead>
                <tbody>{analytics.byAssignee.map((row) => <tr key={row.name}><td>{row.name}</td><td>{row.total}</td><td>{row.resolved}</td><td>{row.overdue}</td></tr>)}</tbody></table>
            </div>
            <p className="muted">Период: {analytics.period.from} — {analytics.period.to}. Сроки: Критический 4 ч, Высокий 24 ч, Средний 72 ч, Низкий 120 ч от создания заявки.</p>
          </>
        )}
      </section>

      <footer><span>Демонстрационный учебный прототип</span><a href="/">На главную ↑</a></footer>
    </main>
  );
}
