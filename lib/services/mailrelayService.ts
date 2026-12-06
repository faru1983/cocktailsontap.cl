/**
 * Cliente server-side para Mailrelay API v1.
 * Documentación de seguridad: NUNCA importar este archivo en componentes client-side.
 * Las credenciales se leen únicamente desde process.env en el servidor.
 */

export interface MailrelayPackageInfo {
    usage: number;
    limit: number;
    subscribers_usage: number;
    subscribers_limit: number;
    period_start_date: string;
    billing_type: string;
    package_type: string;
}

export interface MailrelaySender {
    id: number;
    name: string;
    from_name: string;
    email: string;
    default: boolean;
    confirmed: boolean;
    created_at: string;
    updated_at: string;
}

export interface MailrelayGroup {
    id: number;
    name: string;
    description: string | null;
    subscribers_count: number;
    created_at: string;
    updated_at: string;
}

export interface MailrelaySubscriber {
    id: number;
    email: string;
    name: string | null;
    status: 'active' | 'inactive' | 'disabled' | string;
    bounced?: boolean;
    reported_spam?: boolean;
    unsubscribed?: boolean;
    banned?: boolean;
}

export interface MailrelayImportResponse {
    id: number;
    status?: string;
    created_at?: string;
    rows_count?: number;
    imported_rows_count?: number;
    invalid_rows_count?: number;
    errors?: unknown[];
}

export interface MailrelayCampaign {
    id: number;
    subject: string;
    sender_id: number;
    reply_to: string | null;
    campaign_folder_id: number | null;
    target: 'groups' | 'segment';
    segment_id: number | null;
    group_ids: number[];
    preview_text: string | null;
    html: string;
    editor_type?: string;
    url_token?: boolean;
    analytics_utm_campaign?: string | null;
    use_premailer?: boolean;
    track_opens?: boolean;
    track_clicks?: boolean;
    created_at?: string;
    updated_at?: string;
}

export interface MailrelaySentCampaign {
    id: number;
    campaign_id?: number;
    subject: string;
    sender_id: number;
    preview_text: string | null;
    html?: string;
    target?: 'groups' | 'segment';
    group_ids?: number[];
    status: string;
    clicks_count: number;
    unique_clicks_count: number;
    impressions_count: number;
    unique_impressions_count: number;
    sent_emails_count: number;
    processed_emails_count: number;
    delivered_emails_count: number;
    soft_bounced_emails_count: number;
    bounced_emails_count: number;
    unsubscribe_events_count: number;
    scheduled_at: string | null;
    created_at: string;
    updated_at: string;
    finished_at: string | null;
    track_opens?: boolean;
    track_clicks?: boolean;
}

export interface MailrelayConfigStatus {
    configured: boolean;
    apiUrl: string | null;
    reason?: string;
}

function getMailrelayCredentials(): { apiKey: string; apiUrl: string } | null {
    const apiKey = process.env.MAILRELAY_API_KEY?.trim();
    const rawUrl = process.env.MAILRELAY_API_URL?.trim();
    if (!apiKey || !rawUrl) return null;
    const apiUrl = rawUrl.replace(/\/+$/, '');
    return { apiKey, apiUrl };
}

export function isMailrelayConfigured(): MailrelayConfigStatus {
    const creds = getMailrelayCredentials();
    if (!creds) {
        return {
            configured: false,
            apiUrl: null,
            reason: 'Faltan MAILRELAY_API_KEY o MAILRELAY_API_URL en el entorno del servidor.',
        };
    }
    return {
        configured: true,
        apiUrl: creds.apiUrl,
    };
}

async function mailrelayFetch<T>(
    path: string,
    options: RequestInit = {}
): Promise<T> {
    const creds = getMailrelayCredentials();
    if (!creds) {
        throw new Error('Mailrelay no está configurado en el servidor (faltan variables de entorno).');
    }

    const url = `${creds.apiUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const headers = new Headers(options.headers);
    headers.set('X-Auth-Token', creds.apiKey);
    if (options.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
    }

    const res = await fetch(url, {
        ...options,
        headers,
        cache: 'no-store',
    });

    if (!res.ok) {
        let detail = '';
        try {
            const text = await res.text();
            if (text) {
                try {
                    const parsed = JSON.parse(text);
                    detail =
                        parsed?.message ||
                        parsed?.error ||
                        (parsed?.errors ? JSON.stringify(parsed.errors) : text);
                } catch {
                    detail = text;
                }
            }
        } catch {
            detail = res.statusText;
        }
        throw new Error(`Mailrelay API (${res.status}): ${detail || res.statusText}`);
    }

    if (res.status === 204) {
        return undefined as T;
    }

    const text = await res.text();
    if (!text) return undefined as T;
    return JSON.parse(text) as T;
}

interface PaginatedResponse<T> {
    data: T[];
    total?: number;
    per_page?: number;
    page?: number;
}

export async function getMailrelayPackage(): Promise<MailrelayPackageInfo> {
    return mailrelayFetch<MailrelayPackageInfo>('/package');
}

export async function listMailrelaySenders(): Promise<MailrelaySender[]> {
    const res = await mailrelayFetch<PaginatedResponse<MailrelaySender> | MailrelaySender[]>(
        '/senders?per_page=100'
    );
    return Array.isArray(res) ? res : res.data || [];
}

export async function listMailrelayGroups(): Promise<MailrelayGroup[]> {
    const res = await mailrelayFetch<PaginatedResponse<MailrelayGroup> | MailrelayGroup[]>(
        '/groups?per_page=100'
    );
    return Array.isArray(res) ? res : res.data || [];
}

export async function createMailrelayGroup(
    name: string,
    description?: string
): Promise<MailrelayGroup> {
    return mailrelayFetch<MailrelayGroup>('/groups', {
        method: 'POST',
        body: JSON.stringify({ name, description }),
    });
}

export async function listGroupSubscribers(groupId: number): Promise<MailrelaySubscriber[]> {
    const params = new URLSearchParams();
    params.set('per_page', '10000');
    params.append('q[groups_id_eq_any][]', String(groupId));

    const res = await mailrelayFetch<PaginatedResponse<MailrelaySubscriber> | MailrelaySubscriber[]>(
        `/subscribers?${params.toString()}`
    );
    return Array.isArray(res) ? res : res.data || [];
}

export async function removeSubscribersFromGroup(
    groupId: number,
    subscriberIds: number[]
): Promise<void> {
    if (subscriberIds.length === 0) return;
    await mailrelayFetch('/subscribers/bulk_update', {
        method: 'PATCH',
        body: JSON.stringify({
            bulk_action: 'remove_from_group',
            group_id: groupId,
            subscriber_ids: subscriberIds,
        }),
    });
}

export async function importSubscribersCsvToGroup(params: {
    groupId: number;
    fileName: string;
    csvContent: string;
    existingSubscribers?: 'ignore' | 'replace' | 'replace_removing_groups';
}): Promise<MailrelayImportResponse> {
    const base64 = Buffer.from(params.csvContent, 'utf8').toString('base64');
    return mailrelayFetch<MailrelayImportResponse>('/imports', {
        method: 'POST',
        body: JSON.stringify({
            file: {
                name: params.fileName,
                content: base64,
            },
            existing_subscribers: params.existingSubscribers ?? 'replace',
            group_ids: [params.groupId],
            import_fields_attributes: [
                { column: 0, field: 'email' },
                { column: 1, field: 'name' },
                { column: 2, field: 'whatsapp_phone' },
            ],
        }),
    });
}

export async function getMailrelayImport(importId: number): Promise<MailrelayImportResponse> {
    return mailrelayFetch<MailrelayImportResponse>(`/imports/${importId}`);
}

export async function listMailrelayCampaigns(perPage = 30): Promise<MailrelayCampaign[]> {
    const res = await mailrelayFetch<PaginatedResponse<MailrelayCampaign> | MailrelayCampaign[]>(
        `/campaigns?per_page=${perPage}`
    );
    return Array.isArray(res) ? res : res.data || [];
}

export async function createMailrelayCampaign(payload: {
    subject: string;
    preview_text?: string;
    sender_id: number;
    reply_to?: string;
    html: string;
    group_ids: number[];
    analytics_utm_campaign?: string;
    track_opens?: boolean;
    track_clicks?: boolean;
}): Promise<MailrelayCampaign> {
    return mailrelayFetch<MailrelayCampaign>('/campaigns', {
        method: 'POST',
        body: JSON.stringify({
            ...payload,
            target: 'groups',
            use_premailer: true,
            track_opens: payload.track_opens ?? true,
            track_clicks: payload.track_clicks ?? true,
        }),
    });
}

export async function updateMailrelayCampaign(
    id: number,
    payload: {
        subject?: string;
        preview_text?: string;
        sender_id?: number;
        reply_to?: string;
        html?: string;
        group_ids?: number[];
        analytics_utm_campaign?: string;
        track_opens?: boolean;
        track_clicks?: boolean;
    }
): Promise<MailrelayCampaign> {
    return mailrelayFetch<MailrelayCampaign>(`/campaigns/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
            ...payload,
            target: 'groups',
            use_premailer: true,
        }),
    });
}

export async function sendMailrelayCampaignTest(
    campaignId: number,
    testEmails: string
): Promise<void> {
    await mailrelayFetch(`/campaigns/${campaignId}/send_test`, {
        method: 'POST',
        body: JSON.stringify({ test_emails: testEmails }),
    });
}

export async function sendMailrelayCampaignAll(params: {
    campaignId: number;
    groupIds: number[];
    scheduledAtUtc?: string;
}): Promise<MailrelaySentCampaign> {
    const body: Record<string, unknown> = {
        target: 'groups',
        group_ids: params.groupIds,
    };
    if (params.scheduledAtUtc) {
        body.scheduled_at = params.scheduledAtUtc;
    }
    return mailrelayFetch<MailrelaySentCampaign>(`/campaigns/${params.campaignId}/send_all`, {
        method: 'POST',
        body: JSON.stringify(body),
    });
}

export async function listMailrelaySentCampaigns(perPage = 30): Promise<MailrelaySentCampaign[]> {
    const res = await mailrelayFetch<
        PaginatedResponse<MailrelaySentCampaign> | MailrelaySentCampaign[]
    >(`/sent_campaigns?per_page=${perPage}`);
    return Array.isArray(res) ? res : res.data || [];
}

export async function getMailrelaySentCampaign(id: number): Promise<MailrelaySentCampaign> {
    return mailrelayFetch<MailrelaySentCampaign>(`/sent_campaigns/${id}`);
}

export async function listSentCampaignUniqueClickEmails(sentCampaignId: number): Promise<string[]> {
    const res = await mailrelayFetch<
        PaginatedResponse<{ email?: string | null }> | { email?: string | null }[]
    >(`/sent_campaigns/${sentCampaignId}/clicks?unique=true&per_page=10000`);
    const rows = Array.isArray(res) ? res : res.data || [];
    const emails = new Set<string>();
    for (const r of rows) {
        if (r.email) emails.add(r.email.trim().toLowerCase());
    }
    return Array.from(emails);
}

export async function listSentCampaignUniqueImpressionEmails(
    sentCampaignId: number
): Promise<string[]> {
    const res = await mailrelayFetch<
        PaginatedResponse<{ email?: string | null }> | { email?: string | null }[]
    >(`/sent_campaigns/${sentCampaignId}/impressions?unique=true&per_page=10000`);
    const rows = Array.isArray(res) ? res : res.data || [];
    const emails = new Set<string>();
    for (const r of rows) {
        if (r.email) emails.add(r.email.trim().toLowerCase());
    }
    return Array.from(emails);
}
