import { NextResponse } from 'next/server';
import { getSupabase } from '../../../../lib/db';
import { enforceRateLimit } from '../../../../lib/security';
import { isWellFormedEmail } from '../../../../lib/email';

export const runtime = 'nodejs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHORT_CODE_RE = /^[0-9a-f]{6,36}$/i;

// Поиск заявки: по почте — список всех заявок; по номеру — только вместе с почтой,
// иначе статус увидел бы любой, кто знает номер.
export async function POST(request) {
  try {
    const { id, email, code } = await request.json();
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!isWellFormedEmail(normalizedEmail)) {
      return NextResponse.json({ error: 'Укажите корректный email.' }, { status: 400 });
    }

    const supabase = getSupabase();
    if (!(await enforceRateLimit(supabase, request, 10, 600, 'ticket-lookup'))) {
      return NextResponse.json({ error: 'Слишком много попыток поиска. Попробуйте через 10 минут.' }, { status: 429 });
    }

    let ticketId = String(id || '').trim();
    const shortCode = String(code || '').trim().toLowerCase().replace(/\s+/g, '');

    if (!ticketId && !shortCode) {
      const { data: tickets, error } = await supabase.from('tickets')
        .select('id,subject,created_at,status,clients!inner(email)')
        .eq('clients.email', normalizedEmail).order('created_at', { ascending: false }).limit(20);
      if (error) throw new Error(error.message);
      return NextResponse.json({ tickets: tickets || [] });
    }

    if (!ticketId) {
      if (!SHORT_CODE_RE.test(shortCode)) {
        return NextResponse.json({ error: 'Введите номер заявки из списка «Ваши заявки» или полный номер.' }, { status: 400 });
      }
      const { data: owned, error: ownedError } = await supabase.from('tickets')
        .select('id,subject,created_at,status,clients!inner(email)')
        .eq('clients.email', normalizedEmail).order('created_at', { ascending: false }).limit(100);
      if (ownedError) throw new Error(ownedError.message);
      const matches = (owned || []).filter((ticket) => ticket.id.toLowerCase().startsWith(shortCode));
      if (matches.length === 0) {
        return NextResponse.json({ error: 'Заявка с таким номером и email не найдена.' }, { status: 404 });
      }
      if (matches.length > 1) {
        return NextResponse.json({ tickets: matches.map(({ id: matchId, subject, created_at, status }) => ({ id: matchId, subject, created_at, status })) });
      }
      ticketId = matches[0].id;
    }

    if (!UUID_RE.test(ticketId)) {
      return NextResponse.json({ error: 'Заявка с таким номером и email не найдена.' }, { status: 404 });
    }

    const { data, error } = await supabase.from('tickets')
      .select('id, created_at, status, admin_reply, replied_at, clients!inner(email)')
      .eq('id', ticketId).eq('clients.email', normalizedEmail).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ error: 'Заявка с таким номером и email не найдена.' }, { status: 404 });

    let messages = [];
    const { data: messageRows, error: messageError } = await supabase.from('ticket_messages')
      .select('id,sender,content,created_at').eq('ticket_id', data.id).order('created_at', { ascending: true });
    // A missing V6 table must not make the status page unavailable for old tickets.
    if (!messageError) messages = messageRows || [];

    return NextResponse.json({ ticket: {
      id: data.id,
      created_at: data.created_at,
      status: data.status,
      admin_reply: data.admin_reply,
      replied_at: data.replied_at,
      messages,
    } });
  } catch (error) {
    console.error('Ticket lookup error:', error.message);
    return NextResponse.json({ error: 'Не удалось проверить заявку. Проверьте настройки подключения к базе данных.' }, { status: 500 });
  }
}
