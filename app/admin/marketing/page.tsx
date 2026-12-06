import { requireAdmin } from '@/lib/adminAuth';
import { ADMIN_EMAIL, SITE_URL } from '@/lib/config';
import {
    getMailrelayPackage,
    isMailrelayConfigured,
    listMailrelayCampaigns,
    listMailrelayGroups,
    listMailrelaySenders,
    listMailrelaySentCampaigns,
} from '@/lib/services/mailrelayService';
import {
    buildAudienceOverview,
    type MarketingSegmentKey,
} from '@/lib/services/marketingAudienceService';
import {
    computeWhatsappSegments,
    getMarketingWaSafetyConfig,
    listMarketingTemplates,
    listWhatsappCampaigns,
} from '@/lib/services/marketingWhatsappService';
import MarketingClient from './MarketingClient';

export const dynamic = 'force-dynamic';

export default async function MarketingPage() {
    await requireAdmin();
    const config = isMailrelayConfigured();

    let connected = config.configured;
    let errorMsg: string | null = config.configured ? null : config.reason || 'Mailrelay no configurado';

    const [
        packageInfo,
        senders,
        allGroups,
        draftCampaigns,
        sentCampaigns,
        templates,
        waSafetyConfig,
        waCampaigns,
        waSegs,
    ] = await Promise.all([
        config.configured
            ? getMailrelayPackage().catch((err) => {
                  connected = false;
                  errorMsg = err instanceof Error ? err.message : 'Error conectando con Mailrelay';
                  return null;
              })
            : Promise.resolve(null),
        config.configured ? listMailrelaySenders().catch(() => []) : Promise.resolve([]),
        config.configured ? listMailrelayGroups().catch(() => []) : Promise.resolve([]),
        config.configured ? listMailrelayCampaigns(30).catch(() => []) : Promise.resolve([]),
        config.configured ? listMailrelaySentCampaigns(30).catch(() => []) : Promise.resolve([]),
        listMarketingTemplates(),
        getMarketingWaSafetyConfig(),
        listWhatsappCampaigns(),
        computeWhatsappSegments(),
    ]);

    const audience = await buildAudienceOverview(allGroups);
    const waCounts: Record<MarketingSegmentKey, number> = {
        all_customers: waSegs.segments.all_customers.length,
        event_customers: waSegs.segments.event_customers.length,
        direct_customers: waSegs.segments.direct_customers.length,
        engaged: waSegs.segments.engaged.length,
        lost: waSegs.segments.lost.length,
    };

    return (
        <MarketingClient
            initialConnected={connected}
            initialError={errorMsg}
            initialPackage={packageInfo}
            initialSenders={senders}
            initialSegments={audience.segments}
            initialProtectedGroups={audience.protectedGroups}
            initialSuppressedCount={audience.suppressedCount}
            initialTotalUniqueWithEmail={audience.totalUniqueWithEmail}
            initialDraftCampaigns={draftCampaigns}
            initialSentCampaigns={sentCampaigns}
            initialTemplates={templates}
            initialWaSafetyConfig={waSafetyConfig}
            initialWaCampaigns={waCampaigns}
            initialWaCounts={waCounts}
            initialSuppressedPhonesCount={waSegs.suppressedPhonesCount}
            defaultReplyTo={ADMIN_EMAIL}
            siteUrl={SITE_URL}
        />
    );
}
