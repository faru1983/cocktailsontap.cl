import { createServerClient } from '@/lib/supabaseServer';
import { requireAdmin } from '@/lib/adminAuth';
import { WHATSAPP_LABEL } from '@/lib/config';
import {
    getWhatsappNotificationSettings,
    isDeskcommConfigured,
} from '@/lib/services/deskcommService';
import {
    getEmailNotificationSettings,
    isResendConfigured,
} from '@/lib/services/emailService';
import { listNotificationLogs } from '@/lib/services/notificationLogService';
import {
    getReminderCronSettings,
    listAnniversaryPendings,
    listSuppressions,
    todayYmdInSantiago,
} from '@/lib/services/reminderService';
import { formatVercelDailyCronTimeCL } from '@/lib/utils';
import RemindersClient from './RemindersClient';

type SearchParams = Promise<{ tab?: string }>;

export default async function RemindersPage({ searchParams }: { searchParams: SearchParams }) {
    await requireAdmin();
    const { tab } = await searchParams;
    const db = createServerClient();

    const [
        { data: quotes },
        { data: templates },
        suppressions,
        logs,
        cronSettings,
        anniversaryQuotes,
        emailSettings,
        waSettings,
    ] = await Promise.all([
        db
            .from('quotes')
            .select(
                'id, client_id, client_name, client_lastname, client_email, client_phone, event_date, total_price, token, comuna_name, comuna_other, created_at, reminder_logs(sent_at, template_id, template_name, channel, status)'
            )
            .eq('status', 'draft')
            .not('event_date', 'is', null)
            .order('event_date', { ascending: true }),
        db.from('reminder_templates').select('*').order('created_at', { ascending: false }),
        listSuppressions(),
        listNotificationLogs(500),
        getReminderCronSettings(),
        listAnniversaryPendings(),
        getEmailNotificationSettings(),
        getWhatsappNotificationSettings(),
    ]);

    return (
        <RemindersClient
            initialQuotes={quotes || []}
            initialAnniversaryQuotes={anniversaryQuotes}
            initialTemplates={templates || []}
            initialSuppressions={suppressions}
            initialLogs={logs}
            initialCron={cronSettings}
            initialEmailSettings={emailSettings}
            initialWaSettings={waSettings}
            deskcommConnection={isDeskcommConfigured()}
            resendConfigured={isResendConfigured()}
            whatsappLabel={WHATSAPP_LABEL}
            todayChileYmd={todayYmdInSantiago()}
            cronChileTime={formatVercelDailyCronTimeCL()}
            initialTab={tab}
        />
    );
}
