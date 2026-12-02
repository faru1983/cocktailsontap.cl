'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin, requireStaffOrAdmin } from '@/lib/adminAuth';
import {
    getAgendaDataForRange,
    saveAgendaChecklistConfig,
    saveAgendaChecklistState,
    type AgendaRangePayload,
} from '@/lib/services/agendaService';
import { parseAgendaChecklistConfig, type AgendaChecklistConfig } from '@/lib/agendaChecklist';

export async function fetchAgendaRangeAction(
    startDate: string,
    endDate: string,
): Promise<AgendaRangePayload> {
    await requireStaffOrAdmin();
    return getAgendaDataForRange(startDate, endDate);
}

export async function saveAgendaChecklistStateAction(
    checklistDate: string,
    checkedKeys: string[],
): Promise<{ ok: boolean; error?: string }> {
    await requireStaffOrAdmin();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(checklistDate)) {
        return { ok: false, error: 'Fecha inválida' };
    }
    const cleanKeys = Array.from(new Set(checkedKeys.filter((k) => typeof k === 'string' && k.length > 0)));
    return saveAgendaChecklistState(checklistDate, cleanKeys);
}

export async function saveAgendaConfigAction(
    config: AgendaChecklistConfig,
): Promise<{ ok: boolean; config?: AgendaChecklistConfig; error?: string }> {
    await requireAdmin();
    const sanitized = parseAgendaChecklistConfig(JSON.stringify(config));
    const res = await saveAgendaChecklistConfig(sanitized);
    if (!res.ok) return { ok: false, error: res.error };
    revalidatePath('/admin/agenda');
    return { ok: true, config: sanitized };
}
