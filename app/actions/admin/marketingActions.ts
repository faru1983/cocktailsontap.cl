'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAdmin } from '@/lib/adminAuth';
import { createServerClient } from '@/lib/supabaseServer';
import {
    createMailrelayCampaign,
    getMailrelayImport,
    getMailrelayPackage,
    getMailrelaySentCampaign,
    isMailrelayConfigured,
    listMailrelayCampaigns,
    listMailrelayGroups,
    listMailrelaySenders,
    listMailrelaySentCampaigns,
    sendMailrelayCampaignAll,
    sendMailrelayCampaignTest,
    updateMailrelayCampaign,
} from '@/lib/services/mailrelayService';
import {
    buildAudienceOverview,
    splitManagedAndProtectedGroups,
    getStoredMarketingGroupsConfig,
    syncMarketingSegments,
    type MarketingSegmentKey,
} from '@/lib/services/marketingAudienceService';
import { renderCocktailsCampaignHtml } from '@/lib/mailrelayTemplates';
import { sendTestWhatsappViaDeskcomm } from '@/lib/services/deskcommService';
import {
    computeWhatsappSegments,
    deleteMarketingTemplate,
    enqueueWhatsappCampaign,
    getMarketingWaSafetyConfig,
    listMarketingTemplates,
    listWhatsappCampaigns,
    renderWhatsappCampaignMessage,
    resolveWhatsappRecipientsWithExclusions,
    saveMarketingTemplate,
    saveMarketingWaSafetyConfig,
    updateWhatsappCampaignStatus,
} from '@/lib/services/marketingWhatsappService';

const SegmentKeySchema = z.enum([
    'all_customers',
    'event_customers',
    'direct_customers',
    'engaged',
    'lost',
]);

const SaveCampaignSchema = z.object({
    campaignId: z.number().int().positive().nullable().optional(),
    subject: z.string().trim().min(3, 'El asunto debe tener al menos 3 caracteres').max(180),
    previewText: z.string().trim().max(200).optional(),
    senderId: z.number().int().positive(),
    replyTo: z.string().trim().email('Correo de respuesta inválido').optional().or(z.literal('')),
    groupIds: z.array(z.number().int().positive()).min(1, 'Selecciona al menos un grupo COT'),
    analyticsUtmCampaign: z.string().trim().max(100).optional(),
    title: z.string().trim().min(2, 'Ingresa un título para el correo').max(160),
    subtitle: z.string().trim().max(220).optional(),
    bodyText: z.string().trim().min(10, 'El contenido del correo es muy corto').max(15000),
    heroImageUrl: z.string().trim().max(500).optional(),
    ctaLabel: z.string().trim().min(2).max(80),
    ctaUrl: z.string().trim().min(1).max(500),
    includeWhatsappButton: z.boolean().optional(),
    whatsappButtonLabel: z.string().trim().max(80).optional(),
});

const SendTestSchema = z.object({
    campaignId: z.number().int().positive(),
    testEmails: z.string().trim().min(3, 'Ingresa al menos un correo de prueba'),
});

const SendCampaignSchema = z.object({
    campaignId: z.number().int().positive(),
    groupIds: z.array(z.number().int().positive()).min(1, 'Selecciona al menos un grupo COT'),
    scheduledAtChile: z.string().trim().optional(),
});

/**
 * Valida estrictamente que todos los groupIds pertenezcan a los 5 grupos COT gestionados
 * y nunca a las listas externas/antiguas protegidas.
 */
async function assertOnlyManagedGroupIds(groupIds: number[]): Promise<void> {
    const [allGroups, storedConfig] = await Promise.all([
        listMailrelayGroups(),
        getStoredMarketingGroupsConfig(),
    ]);
    const { managedByKey } = splitManagedAndProtectedGroups(allGroups, storedConfig);
    const allowedIds = new Set<number>(
        Object.values(managedByKey)
            .map((g) => g?.id)
            .filter((id): id is number => typeof id === 'number')
    );

    const invalid = groupIds.filter((id) => !allowedIds.has(id));
    if (invalid.length > 0) {
        throw new Error(
            'Por seguridad del dominio, solo puedes enviar campañas a los grupos propios COT sincronizados desde Supabase.'
        );
    }
}

/**
 * Convierte un input datetime-local en hora de Chile (`YYYY-MM-DDTHH:mm`) a formato UTC
 * `YYYY-MM-DD HH:MM:SS` requerido por Mailrelay API v1.
 */
function chileLocalToUtcString(localInput: string): string {
    const match = localInput.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    if (!match) {
        throw new Error('Formato de fecha/hora programada inválido.');
    }
    const [, y, m, d, hh, mm] = match;
    const utcGuess = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), 0));
    // Calcular offset real de America/Santiago en esa fecha
    const santiagoParts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Santiago',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    }).formatToParts(utcGuess);

    const getPart = (type: string) =>
        Number(santiagoParts.find((p) => p.type === type)?.value || '0');
    const santiagoAsUtc = Date.UTC(
        getPart('year'),
        getPart('month') - 1,
        getPart('day'),
        getPart('hour'),
        getPart('minute'),
        0
    );
    const offsetMs = santiagoAsUtc - utcGuess.getTime();
    const targetUtc = new Date(utcGuess.getTime() - offsetMs);

    if (targetUtc.getTime() <= Date.now() + 60_000) {
        throw new Error('La fecha programada debe ser al menos 1 minuto en el futuro (hora Chile).');
    }

    const pad = (n: number) => String(n).padStart(2, '0');
    return `${targetUtc.getUTCFullYear()}-${pad(targetUtc.getUTCMonth() + 1)}-${pad(
        targetUtc.getUTCDate()
    )} ${pad(targetUtc.getUTCHours())}:${pad(targetUtc.getUTCMinutes())}:00`;
}

export async function refreshMarketingDashboardAction() {
    await requireAdmin();
    const config = isMailrelayConfigured();
    if (!config.configured) {
        const audience = await buildAudienceOverview([]);
        return {
            ok: false as const,
            error: config.reason || 'Mailrelay no configurado',
            audience,
            packageInfo: null,
            senders: [],
            draftCampaigns: [],
            sentCampaigns: [],
        };
    }

    try {
        const [packageInfo, senders, allGroups, draftCampaigns, sentCampaigns] = await Promise.all([
            getMailrelayPackage(),
            listMailrelaySenders(),
            listMailrelayGroups(),
            listMailrelayCampaigns(30),
            listMailrelaySentCampaigns(30),
        ]);
        const audience = await buildAudienceOverview(allGroups);

        return {
            ok: true as const,
            audience,
            packageInfo,
            senders,
            draftCampaigns,
            sentCampaigns,
        };
    } catch (err) {
        const audience = await buildAudienceOverview([]);
        return {
            ok: false as const,
            error: err instanceof Error ? err.message : 'Error conectando con Mailrelay',
            audience,
            packageInfo: null,
            senders: [],
            draftCampaigns: [],
            sentCampaigns: [],
        };
    }
}

export async function syncMarketingAudienceAction(segmentKeys?: MarketingSegmentKey[]) {
    await requireAdmin();
    if (!isMailrelayConfigured().configured) {
        return { ok: false as const, error: 'Mailrelay no está configurado en el servidor.' };
    }

    try {
        const validated = segmentKeys
            ? z.array(SegmentKeySchema).parse(segmentKeys)
            : undefined;
        const results = await syncMarketingSegments(validated);
        revalidatePath('/admin/marketing');
        return { ok: true as const, results };
    } catch (err) {
        return {
            ok: false as const,
            error: err instanceof Error ? err.message : 'Error sincronizando audiencias',
        };
    }
}

export async function checkImportStatusAction(importId: number) {
    await requireAdmin();
    try {
        const parsedId = z.number().int().positive().parse(importId);
        const info = await getMailrelayImport(parsedId);
        return { ok: true as const, importInfo: info };
    } catch (err) {
        return {
            ok: false as const,
            error: err instanceof Error ? err.message : 'Error consultando importación',
        };
    }
}

export async function previewCampaignHtmlAction(input: {
    title: string;
    subtitle?: string;
    bodyText: string;
    heroImageUrl?: string;
    ctaLabel: string;
    ctaUrl: string;
    includeWhatsappButton?: boolean;
    whatsappButtonLabel?: string;
}) {
    await requireAdmin();
    const html = renderCocktailsCampaignHtml(input);
    return { ok: true as const, html };
}

export async function saveCampaignDraftAction(rawInput: z.infer<typeof SaveCampaignSchema>) {
    await requireAdmin();
    try {
        const input = SaveCampaignSchema.parse(rawInput);
        await assertOnlyManagedGroupIds(input.groupIds);

        const html = renderCocktailsCampaignHtml({
            title: input.title,
            subtitle: input.subtitle,
            bodyText: input.bodyText,
            heroImageUrl: input.heroImageUrl,
            ctaLabel: input.ctaLabel,
            ctaUrl: input.ctaUrl,
            includeWhatsappButton: input.includeWhatsappButton,
            whatsappButtonLabel: input.whatsappButtonLabel,
        });

        const payload = {
            subject: input.subject,
            preview_text: input.previewText || undefined,
            sender_id: input.senderId,
            reply_to: input.replyTo || undefined,
            html,
            group_ids: input.groupIds,
            analytics_utm_campaign: input.analyticsUtmCampaign || undefined,
            track_opens: true,
            track_clicks: true,
        };

        const campaign = input.campaignId
            ? await updateMailrelayCampaign(input.campaignId, payload)
            : await createMailrelayCampaign(payload);

        revalidatePath('/admin/marketing');
        return { ok: true as const, campaign };
    } catch (err) {
        return {
            ok: false as const,
            error: err instanceof Error ? err.message : 'No se pudo guardar el borrador',
        };
    }
}

export async function sendCampaignTestAction(rawInput: z.infer<typeof SendTestSchema>) {
    await requireAdmin();
    try {
        const input = SendTestSchema.parse(rawInput);
        const emails = input.testEmails
            .split(',')
            .map((e) => e.trim())
            .filter(Boolean);

        if (emails.length === 0) {
            return { ok: false as const, error: 'Ingresa al menos un correo válido.' };
        }
        for (const em of emails) {
            z.string().email(`Correo inválido: ${em}`).parse(em);
        }

        await sendMailrelayCampaignTest(input.campaignId, emails.join(','));
        return { ok: true as const, sentTo: emails };
    } catch (err) {
        return {
            ok: false as const,
            error: err instanceof Error ? err.message : 'Error enviando correo de prueba',
        };
    }
}

export async function sendOrScheduleCampaignAction(rawInput: z.infer<typeof SendCampaignSchema>) {
    await requireAdmin();
    try {
        const input = SendCampaignSchema.parse(rawInput);
        await assertOnlyManagedGroupIds(input.groupIds);

        const scheduledAtUtc = input.scheduledAtChile
            ? chileLocalToUtcString(input.scheduledAtChile)
            : undefined;

        const sentCampaign = await sendMailrelayCampaignAll({
            campaignId: input.campaignId,
            groupIds: input.groupIds,
            scheduledAtUtc,
        });

        revalidatePath('/admin/marketing');
        return { ok: true as const, sentCampaign };
    } catch (err) {
        return {
            ok: false as const,
            error: err instanceof Error ? err.message : 'Error al enviar la campaña',
        };
    }
}

export async function refreshSentCampaignMetricsAction(sentCampaignId?: number) {
    await requireAdmin();
    try {
        if (sentCampaignId) {
            const parsedId = z.number().int().positive().parse(sentCampaignId);
            const item = await getMailrelaySentCampaign(parsedId);
            return { ok: true as const, single: item };
        }
        const [sentCampaigns, draftCampaigns, packageInfo] = await Promise.all([
            listMailrelaySentCampaigns(30),
            listMailrelayCampaigns(30),
            getMailrelayPackage(),
        ]);
        return { ok: true as const, sentCampaigns, draftCampaigns, packageInfo };
    } catch (err) {
        return {
            ok: false as const,
            error: err instanceof Error ? err.message : 'Error actualizando métricas',
        };
    }
}

// =============================================================================
// Plantillas propias (Email / WhatsApp / Ambos) y Campañas WhatsApp
// =============================================================================

const TemplateSchema = z.object({
    id: z.string().uuid().nullable().optional(),
    name: z.string().trim().min(2, 'Ingresa un nombre para la plantilla').max(120),
    channel: z.enum(['email', 'whatsapp', 'both']),
    subject: z.string().trim().max(180).nullable().optional(),
    preview_text: z.string().trim().max(200).nullable().optional(),
    email_title: z.string().trim().max(160).nullable().optional(),
    email_subtitle: z.string().trim().max(220).nullable().optional(),
    email_body: z.string().trim().max(15000).nullable().optional(),
    email_hero_url: z.string().trim().max(500).nullable().optional(),
    email_cta_label: z.string().trim().max(80).nullable().optional(),
    email_cta_url: z.string().trim().max(500).nullable().optional(),
    include_whatsapp_button: z.boolean().optional(),
    wa_body: z.string().trim().max(2000).nullable().optional(),
    wa_media_url: z.string().trim().max(500).nullable().optional(),
});

const WaSafetySchema = z.object({
    dailyCampaignLimit: z.number().int().min(5).max(120),
    globalDailyReserveForPipe: z.number().int().min(20).max(200),
    messagesPerBatch: z.number().int().min(1).max(5),
    windowStartHour: z.number().int().min(8).max(20),
    windowEndHour: z.number().int().min(10).max(22),
    allowSundays: z.boolean(),
    allowLostAudience: z.boolean(),
    handoffToHumanOnSend: z.boolean(),
});

const WaExclusionsSchema = z.object({
    emailCampaignId: z.number().int().positive().nullable().optional(),
    excludeEmailClicks: z.boolean().optional(),
    excludeEmailOpens: z.boolean().optional(),
    excludeQuotedOrBoughtSince: z.string().trim().nullable().optional(),
    manualExcludeText: z.string().trim().max(10000).nullable().optional(),
});

const EnqueueWaCampaignSchema = z.object({
    name: z.string().trim().min(2, 'Ingresa un nombre para la campaña').max(120),
    segmentKeys: z.array(SegmentKeySchema).min(1, 'Selecciona al menos una audiencia'),
    messageTemplate: z.string().trim().min(10, 'El mensaje es muy corto').max(2000),
    mediaUrl: z.string().trim().max(500).nullable().optional(),
    exclusions: WaExclusionsSchema.optional(),
});

export async function uploadMarketingImageAction(formData: FormData) {
    await requireAdmin();
    try {
        const file = formData.get('file');
        if (!(file instanceof File)) {
            return { ok: false as const, error: 'No se recibió ningún archivo de imagen.' };
        }

        const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
        if (!allowedTypes.has(file.type)) {
            return {
                ok: false as const,
                error: 'Formato no permitido. Usa JPG, PNG o WebP.',
            };
        }

        if (file.size > 4 * 1024 * 1024) {
            return {
                ok: false as const,
                error: 'La imagen supera el máximo permitido de 4 MB.',
            };
        }

        const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
        const safeExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? ext : 'jpg';
        const filePath = `marketing/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExt}`;

        const arrayBuffer = await file.arrayBuffer();
        const db = createServerClient();
        const { error: uploadError } = await db.storage
            .from('product-images')
            .upload(filePath, Buffer.from(arrayBuffer), {
                contentType: file.type,
                upsert: false,
            });

        if (uploadError) {
            return { ok: false as const, error: `Error subiendo imagen: ${uploadError.message}` };
        }

        const { data } = db.storage.from('product-images').getPublicUrl(filePath);
        return { ok: true as const, url: data.publicUrl };
    } catch (err) {
        return {
            ok: false as const,
            error: err instanceof Error ? err.message : 'Error procesando la imagen',
        };
    }
}

export async function saveMarketingTemplateAction(rawInput: z.infer<typeof TemplateSchema>) {
    await requireAdmin();
    try {
        const input = TemplateSchema.parse(rawInput);
        const template = await saveMarketingTemplate(input);
        const templates = await listMarketingTemplates();
        revalidatePath('/admin/marketing');
        return { ok: true as const, template, templates };
    } catch (err) {
        return {
            ok: false as const,
            error: err instanceof Error ? err.message : 'Error guardando plantilla',
        };
    }
}

export async function deleteMarketingTemplateAction(templateId: string) {
    await requireAdmin();
    try {
        const id = z.string().uuid().parse(templateId);
        await deleteMarketingTemplate(id);
        const templates = await listMarketingTemplates();
        revalidatePath('/admin/marketing');
        return { ok: true as const, templates };
    } catch (err) {
        return {
            ok: false as const,
            error: err instanceof Error ? err.message : 'Error eliminando plantilla',
        };
    }
}

export async function saveWaSafetyConfigAction(rawInput: z.infer<typeof WaSafetySchema>) {
    await requireAdmin();
    try {
        const input = WaSafetySchema.parse(rawInput);
        const config = await saveMarketingWaSafetyConfig(input);
        revalidatePath('/admin/marketing');
        return { ok: true as const, config };
    } catch (err) {
        return {
            ok: false as const,
            error: err instanceof Error ? err.message : 'Error guardando configuración de seguridad',
        };
    }
}

export async function sendWhatsappMarketingTestAction(rawInput: {
    phone: string;
    messageTemplate: string;
    mediaUrl?: string | null;
    sampleName?: string;
}) {
    await requireAdmin();
    try {
        const phone = z.string().trim().min(8, 'Teléfono inválido').parse(rawInput.phone);
        const tpl = z.string().trim().min(5, 'Mensaje muy corto').max(2000).parse(rawInput.messageTemplate);
        const mediaUrl = rawInput.mediaUrl?.trim() || null;
        const sampleFirst = (rawInput.sampleName || 'Felipe').trim();
        const body = renderWhatsappCampaignMessage(tpl, {
            firstName: sampleFirst,
            fullName: sampleFirst,
        });
        const res = await sendTestWhatsappViaDeskcomm(phone, body, mediaUrl);
        if (!res.ok) {
            return { ok: false as const, error: res.error || 'No se pudo enviar la prueba por WhatsApp' };
        }
        return { ok: true as const };
    } catch (err) {
        return {
            ok: false as const,
            error: err instanceof Error ? err.message : 'Error enviando WhatsApp de prueba',
        };
    }
}

export async function previewWhatsappExclusionsAction(rawInput: {
    segmentKeys: MarketingSegmentKey[];
    exclusions?: z.infer<typeof WaExclusionsSchema>;
}) {
    await requireAdmin();
    try {
        const segmentKeys = z.array(SegmentKeySchema).min(1).parse(rawInput.segmentKeys);
        const exclusions = rawInput.exclusions
            ? WaExclusionsSchema.parse(rawInput.exclusions)
            : undefined;
        const result = await resolveWhatsappRecipientsWithExclusions(segmentKeys, exclusions);
        return {
            ok: true as const,
            includedCount: result.included.length,
            totalBeforeExclusions: result.totalBeforeExclusions,
            excludedCount: result.excludedCount,
        };
    } catch (err) {
        return {
            ok: false as const,
            error: err instanceof Error ? err.message : 'Error calculando exclusiones',
        };
    }
}

export async function enqueueWhatsappCampaignAction(
    rawInput: z.infer<typeof EnqueueWaCampaignSchema>
) {
    await requireAdmin();
    try {
        const input = EnqueueWaCampaignSchema.parse(rawInput);
        const { campaign, excludedCount } = await enqueueWhatsappCampaign(input);
        const campaigns = await listWhatsappCampaigns();
        revalidatePath('/admin/marketing');
        return { ok: true as const, campaign, excludedCount, campaigns };
    } catch (err) {
        return {
            ok: false as const,
            error: err instanceof Error ? err.message : 'Error iniciando campaña WhatsApp',
        };
    }
}

export async function updateWhatsappCampaignStatusAction(rawInput: {
    campaignId: string;
    status: 'running' | 'paused' | 'cancelled';
}) {
    await requireAdmin();
    try {
        const campaignId = z.string().uuid().parse(rawInput.campaignId);
        const status = z.enum(['running', 'paused', 'cancelled']).parse(rawInput.status);
        await updateWhatsappCampaignStatus(campaignId, status);
        const campaigns = await listWhatsappCampaigns();
        revalidatePath('/admin/marketing');
        return { ok: true as const, campaigns };
    } catch (err) {
        return {
            ok: false as const,
            error: err instanceof Error ? err.message : 'Error actualizando estado de campaña',
        };
    }
}

export async function refreshWhatsappMarketingAction() {
    await requireAdmin();
    try {
        const [safetyConfig, campaigns, templates, waSegs] = await Promise.all([
            getMarketingWaSafetyConfig(),
            listWhatsappCampaigns(),
            listMarketingTemplates(),
            computeWhatsappSegments(),
        ]);
        const waCounts: Record<MarketingSegmentKey, number> = {
            all_customers: waSegs.segments.all_customers.length,
            event_customers: waSegs.segments.event_customers.length,
            direct_customers: waSegs.segments.direct_customers.length,
            engaged: waSegs.segments.engaged.length,
            lost: waSegs.segments.lost.length,
        };
        return {
            ok: true as const,
            safetyConfig,
            campaigns,
            templates,
            waCounts,
            suppressedPhonesCount: waSegs.suppressedPhonesCount,
        };
    } catch (err) {
        return {
            ok: false as const,
            error: err instanceof Error ? err.message : 'Error recargando módulo WhatsApp',
        };
    }
}
