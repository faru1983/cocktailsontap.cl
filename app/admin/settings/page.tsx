import { redirect } from 'next/navigation';
import { createServerClient } from '@/lib/supabaseServer';
import { requireAdmin } from '@/lib/adminAuth';
import SettingsClient from './SettingsClient';

type SearchParams = Promise<{ tab?: string }>;

async function getSettings() {
    const db = createServerClient();
    const [settingsRes, eventRes, siteSettingsRes] = await Promise.all([
        db.from('admin_settings').select('key, value'),
        db.from('event_types').select('*').order('display_order', { ascending: true }),
        db.from('site_settings').select('*').order('category', { ascending: true })
    ]);

    const data = settingsRes.data || [];
    const map: Record<string, string> = {};
    data.forEach((r: any) => { map[r.key] = r.value; });

    return { 
        reviewMode: map['review_mode'] || 'manual', 
        reviewTemplate: map['review_template'] || '',
        reviewLink: map['review_link'] || '',
        eventTypes: eventRes.data || [],
        siteSettings: siteSettingsRes.data || []
    };
}

export default async function SettingsPage({ searchParams }: { searchParams: SearchParams }) {
    await requireAdmin();
    const { tab } = await searchParams;
    if (tab === 'cobertura' || tab === 'comunas') {
        redirect('/admin/cobertura');
    }
    const data = await getSettings();
    return <SettingsClient {...data} initialTab={tab} />;
}
