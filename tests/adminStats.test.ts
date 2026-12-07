import { describe, expect, it } from 'vitest';
import { buildDashboardPayload, buildStatsBundleForPeriod, type RawQuoteRow } from '@/lib/adminStatsServer';

const sampleQuotes: RawQuoteRow[] = [
    {
        id: 'q1',
        client_id: 'c1',
        status: 'confirmed',
        total_price: 200000,
        event_date: '2026-12-05',
        client_name: 'Ana',
        client_lastname: 'Soto',
        comuna_name: 'Providencia',
        comuna_other: null,
        service_type: 'event',
        dispenser: 'portatil',
        source: 'whatsapp',
        payments: [{ amount: 100000 }],
    },
    {
        id: 'q2',
        client_id: 'c1',
        status: 'confirmed',
        total_price: 50000,
        event_date: '2026-11-10',
        client_name: 'Ana',
        client_lastname: 'Soto',
        comuna_name: 'Providencia',
        comuna_other: null,
        service_type: 'direct',
        dispenser: 'portatil',
        source: 'web',
        payments: [{ amount: 50000 }],
    },
    {
        id: 'q3',
        client_id: 'c2',
        status: 'draft',
        total_price: 150000,
        event_date: '2026-12-12',
        client_name: 'Luis',
        client_lastname: 'Paz',
        comuna_name: 'Las Condes',
        comuna_other: null,
        service_type: 'event',
        dispenser: 'portatil',
        source: 'web',
        payments: [],
    },
    {
        id: 'q4',
        client_id: 'c3',
        status: 'completed',
        total_price: 120000,
        event_date: '2026-12-08',
        client_name: 'Carla',
        client_lastname: 'Rojas',
        comuna_name: 'Ñuñoa',
        comuna_other: null,
        service_type: 'event',
        dispenser: 'portatil',
        source: 'admin',
        payments: [{ amount: 120000 }],
    },
];

const sampleItems = [
    { quote_id: 'q1', product_id: 'p1', product_name: 'Aperol Spritz', quantity: 2, offer_price_at_time: 100000, size: '10L' },
    { quote_id: 'q4', product_id: 'p1', product_name: 'Aperol Spritz', quantity: 2, offer_price_at_time: 60000, size: '5L' },
];

describe('adminStatsServer metrics', () => {
    it('calcula actionPulse (saldos pendientes, borradores vigentes y proximos 7 dias)', () => {
        const dashboard = buildDashboardPayload(
            sampleQuotes,
            [{ amount: 40000, expense_date: '2026-12-03' }],
            { year: 2026, month: 12, day: 6 },
            sampleItems
        );

        expect(dashboard.actionPulse.pendingBalanceTotal).toBe(100000);
        expect(dashboard.actionPulse.pendingBalanceCount).toBe(1);
        expect(dashboard.actionPulse.openDraftsCount).toBe(1);
        expect(dashboard.actionPulse.openDraftsTotal).toBe(150000);
        expect(dashboard.actionPulse.next7DaysCount).toBe(1);
        expect(dashboard.actionPulse.next7DaysLiters).toBe(10);
        expect(dashboard.trendSeries.at(-1)?.liters).toBe(30);
    });

    it('calcula conversion por canal, cashflow, rentabilidad y recurrencia', () => {
        const recipeCostMap = new Map<string, number>([['p1', 3500]]);
        const bundle = buildStatsBundleForPeriod(
            sampleQuotes,
            [{ amount: 40000, expense_date: '2026-12-03' }],
            sampleItems,
            '2026-12-01',
            '2026-12-31',
            '2026-11-01',
            '2026-11-30',
            '2025-12-01',
            '2025-12-31',
            'all',
            'weekly',
            recipeCostMap
        );

        expect(bundle.cashflow).toEqual({
            billed: 320000,
            collected: 220000,
            pending: 100000,
            collectionRate: (220000 / 320000) * 100,
        });

        const wa = bundle.channelFunnel.find((c) => c.channel === 'whatsapp');
        const web = bundle.channelFunnel.find((c) => c.channel === 'web');
        const admin = bundle.channelFunnel.find((c) => c.channel === 'admin');
        expect(wa?.wonCount).toBe(1);
        expect(wa?.conversionRate).toBe(100);
        expect(web?.quotesCount).toBe(1);
        expect(web?.wonCount).toBe(0);
        expect(admin?.wonCount).toBe(1);

        expect(bundle.retention.returningCustomersCount).toBe(1);
        expect(bundle.retention.newCustomersCount).toBe(1);
        expect(bundle.retention.returningRevenue).toBe(200000);
        expect(bundle.retention.newRevenue).toBe(120000);

        expect(bundle.productProfitability[0]).toMatchObject({
            name: 'Aperol Spritz',
            liters: 30,
            revenue: 320000,
            estimatedCost: 105000,
            grossProfit: 215000,
        });
    });
});
