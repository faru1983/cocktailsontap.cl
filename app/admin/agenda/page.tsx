import type { Metadata } from 'next';
import { requireStaffOrAdmin } from '@/lib/adminAuth';
import { getAgendaDataForRange } from '@/lib/services/agendaService';
import AgendaClient from './AgendaClient';

export const metadata: Metadata = {
    title: 'Agenda Operativa – Admin | Cocktails on Tap',
};

export const dynamic = 'force-dynamic';

function getChileTodayYmd(): string {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
}

function addDaysYmd(ymd: string, delta: number): string {
    const [y, m, d] = ymd.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
    dt.setDate(dt.getDate() + delta);
    const yy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
}

export default async function AgendaPage() {
    const role = await requireStaffOrAdmin();
    const todayYmd = getChileTodayYmd();

    const [y, m] = todayYmd.split('-').map(Number);
    const monthStart = `${y}-${String(m).padStart(2, '0')}-01`;
    const lastDay = new Date(y, m, 0).getDate();
    const monthEnd = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

    const rangeStart = addDaysYmd(monthStart, -7);
    const rangeEnd = addDaysYmd(monthEnd, 7);

    const initialPayload = await getAgendaDataForRange(rangeStart, rangeEnd);

    return (
        <div className="pb-16 w-full">
            <AgendaClient initialToday={todayYmd} initialPayload={initialPayload} isReadOnly={role === 'staff'} />
        </div>
    );
}
