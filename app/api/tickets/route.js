import { NextResponse } from 'next/server';

// Tickets must be created only after the client completes and confirms the guided intake.
// This endpoint remains as an explicit migration response for older front-end builds.
export async function POST() {
  return NextResponse.json({
    error: 'Прямая отправка устарела. Начните диалог уточнения через форму на главной странице.',
    use: 'POST /api/intakes',
  }, { status: 410 });
}
