import type { Metadata } from 'next';
import { requireStaffOrAdmin } from '@/lib/adminAuth';
import { PROJECT_TIMEZONE } from '@/lib/config';
import { dateKeyInTz } from '@/lib/services/productionService';
import { fetchInventoryDashboardData } from '@/lib/services/inventoryService';
import InventarioClient from './InventarioClient';

export const metadata: Metadata = {
    title: 'Inventario – Admin | Cocktails on Tap',
};

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ tab?: string }>;

export default async function InventarioPage({ searchParams }: { searchParams: SearchParams }) {
    const role = await requireStaffOrAdmin();
    const { tab } = await searchParams;
    const payload = await fetchInventoryDashboardData();
    const initialToday = dateKeyInTz(new Date(), PROJECT_TIMEZONE);

    return (
        <div className="pb-20 w-full">
            <InventarioClient
                initialPayload={payload}
                initialToday={initialToday}
                initialTab={tab}
                isReadOnly={role === 'staff'}
            />
        </div>
    );
}
