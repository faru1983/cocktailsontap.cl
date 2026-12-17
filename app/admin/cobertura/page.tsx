import { requireAdmin } from '@/lib/adminAuth';
import CoverageSettings from '@/components/admin/CoverageSettings';
import { getCoverageAdminData } from './coverageData';

type SearchParams = Promise<{ tab?: string; editar?: string }>;

export default async function CoberturaPage({
    searchParams,
}: {
    searchParams: SearchParams;
}) {
    await requireAdmin();
    const { tab, editar } = await searchParams;
    const data = await getCoverageAdminData();

    return (
        <div className="text-admin-fg">
            <CoverageSettings
                regions={data.regions}
                comunas={data.comunas}
                blueExpressRates={data.blueExpressRates}
                blueExpressTransitDays={data.blueExpressTransitDays}
                shippingMethodsConfig={data.shippingMethodsConfig}
                initialTab={tab}
                initialEditMethod={editar}
            />
        </div>
    );
}
