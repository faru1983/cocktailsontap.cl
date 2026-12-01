import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/adminAuth';

export default async function AdminWhatsappRedirectPage() {
    await requireAdmin();
    redirect('/admin/reminders?tab=config');
}
