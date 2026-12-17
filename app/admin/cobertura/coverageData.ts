import { createServerClient } from '@/lib/supabaseServer';

export async function getCoverageAdminData() {
    const db = createServerClient();
    const [regionsRes, comunasRes, siteSettingsRes] = await Promise.all([
        db.from('regions').select('*').order('display_order', { ascending: true }),
        db.from('comunas').select('*').order('display_order', { ascending: true }),
        db
            .from('site_settings')
            .select('key, value')
            .in('key', [
                'blue_express_home_rates',
                'blue_express_transit_days',
                'shipping_methods_config',
            ]),
    ]);

    const settingsMap: Record<string, string | null> = {};
    for (const row of siteSettingsRes.data || []) {
        settingsMap[row.key] = row.value;
    }

    return {
        regions: regionsRes.data || [],
        comunas: comunasRes.data || [],
        blueExpressRates: settingsMap['blue_express_home_rates'] ?? null,
        blueExpressTransitDays: settingsMap['blue_express_transit_days'] ?? null,
        shippingMethodsConfig: settingsMap['shipping_methods_config'] ?? null,
    };
}
