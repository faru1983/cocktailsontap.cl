import { IntegrationContactSchema } from '@/lib/integrationSchemas';
import { verifyIntegrationAuth } from '@/lib/integrationAuth';
import { jsonError } from '@/lib/integrationApi';
import {
    recordTouchpoint,
    appendClientCrmNote,
} from '@/lib/services/clientService';
import { createServerClient } from '@/lib/supabaseServer';
import { normalizePhoneE164 } from '@/lib/phone';

/**
 * POST /api/v1/contacts
 * Endpoint legado de pre-contacto WhatsApp.
 * La Web solo crea clientes al emitir una cotización o compra; los leads
 * previos viven en DeskcommCRM. Si el cliente ya existe en Web, registra
 * touchpoint y nota CRM sin crear registros sin cotización ni disparar CAPI.
 */
export async function POST(request: Request) {
    const auth = await verifyIntegrationAuth(request);
    if (!auth.ok) {
        return jsonError(auth.status, auth.error);
    }

    let raw: unknown;
    try {
        raw = await request.json();
    } catch {
        return jsonError(400, 'JSON inválido.');
    }

    const validation = IntegrationContactSchema.safeParse(raw);
    if (!validation.success) {
        const error = validation.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(', ');
        return jsonError(400, `Datos inválidos (${error}).`);
    }

    const dto = validation.data;

    try {
        const db = createServerClient();
        const phone = dto.phone ? normalizePhoneE164(dto.phone) : null;
        const email = dto.email?.trim().toLowerCase() || null;

        let existingClientId: string | null = null;
        if (phone) {
            const { data } = await db
                .from('client_identifiers')
                .select('client_id')
                .eq('type', 'phone')
                .eq('value', phone)
                .maybeSingle();
            existingClientId = data?.client_id ?? null;
        }
        if (!existingClientId && email) {
            const { data } = await db
                .from('client_identifiers')
                .select('client_id')
                .eq('type', 'email')
                .eq('value', email)
                .maybeSingle();
            existingClientId = data?.client_id ?? null;
        }

        if (!existingClientId) {
            return Response.json({
                success: true,
                clientId: null,
                created: false,
                deferredUntilQuote: true,
                metaEventSent: null,
            });
        }

        const touchpointId = await recordTouchpoint({
            clientId: existingClientId,
            channel: dto.source,
            type: dto.touchpointType,
            meta_ctwa_clid: dto.ctwaClid,
            meta_fbc: dto.fbc,
            meta_fbp: dto.fbp,
            payload: dto.payload,
        });

        if (dto.crmNote?.trim()) {
            try {
                await appendClientCrmNote(existingClientId, dto.crmNote.trim());
            } catch (noteErr) {
                console.error('POST /api/v1/contacts append note:', noteErr);
            }
        }

        return Response.json({
            success: true,
            clientId: existingClientId,
            created: false,
            touchpointId,
            metaEventSent: null,
        });
    } catch (err: unknown) {
        console.error('POST /api/v1/contacts:', err);
        return jsonError(500, 'No se pudo registrar el contacto.');
    }
}
