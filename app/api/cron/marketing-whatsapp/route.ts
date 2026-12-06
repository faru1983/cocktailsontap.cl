import { timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { processWhatsappMarketingQueue } from '@/lib/services/marketingWhatsappService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function authorizeCron(request: Request): boolean {
    const expected = process.env.CRON_SECRET?.trim();
    if (!expected) return false;

    const header = request.headers.get('authorization') || '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    const token = match?.[1]?.trim() || '';
    if (!token) return false;

    const a = Buffer.from(token);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
}

/**
 * GET/POST /api/cron/marketing-whatsapp
 * Vercel Cron cada 5 minutos. Sale en <50ms si no hay ninguna campaña WA en curso.
 */
async function handle(request: Request) {
    if (!process.env.CRON_SECRET?.trim()) {
        return NextResponse.json({ error: 'CRON_SECRET no configurada' }, { status: 503 });
    }
    if (!authorizeCron(request)) {
        return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const summary = await processWhatsappMarketingQueue();
    return NextResponse.json(summary);
}

export async function GET(request: Request) {
    return handle(request);
}

export async function POST(request: Request) {
    return handle(request);
}
