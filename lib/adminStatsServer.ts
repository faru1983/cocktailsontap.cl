import {
    ACTIVE_STATUSES,
    REVENUE_STATUSES,
    buildPeriodMetrics,
    buildQuoteLitersMap,
    buildRollingMonthlySeries,
    buildMonthlyTrendSeries,
    buildWeeklyTrendSeries,
    filterQuotesByLane,
    getMonthBounds,
    getYearBounds,
    monthName,
    parseLitersFromSize,
    pctDelta,
    shiftMonthKey,
    santiagoDateParts,
    splitByLane,
    splitLitersByLane,
    ymd,
    lastDayOfMonth,
    type QuoteItemLiterRow,
    type QuoteLaneRow,
    type ExpenseRow,
} from '@/lib/adminStats';
import { isDirectSaleQuote } from '@/lib/directSaleFulfillment';

export type RawQuoteRow = QuoteLaneRow & {
    id: string;
    client_id?: string | null;
    status: string;
    event_date: string;
    client_name: string;
    client_lastname: string | null;
    comuna_name: string | null;
    comuna_other: string | null;
    payments?: { amount: number }[] | null;
    service_type?: string | null;
    dispenser?: string | null;
    source?: string | null;
};

export type RawExpenseRow = ExpenseRow & {
    category_name?: string;
};

function inRange(date: string, start: string, end: string) {
    return date >= start && date <= end;
}

function filterRevenueQuotes(rows: RawQuoteRow[], start: string, end: string) {
    return rows.filter(
        (q) =>
            REVENUE_STATUSES.includes(q.status as (typeof REVENUE_STATUSES)[number]) &&
            inRange(q.event_date, start, end)
    );
}

export function buildDashboardPayload(
    allQuotes: RawQuoteRow[],
    allExpenses: RawExpenseRow[],
    anchor = santiagoDateParts(),
    quoteItems: QuoteItemLiterRow[] = []
) {
    const { year, month, day } = anchor;
    const monthKey = `${year}-${String(month).padStart(2, '0')}`;
    const { startDate: monthStart, endDate: monthEnd } = getMonthBounds(monthKey);
    const today = ymd(year, month, day);

    const prevMonthKey = shiftMonthKey(monthKey, -1);
    const { startDate: prevMonthStart, endDate: prevMonthEnd } = getMonthBounds(prevMonthKey);

    const lastYearMonthKey = `${year - 1}-${String(month).padStart(2, '0')}`;
    const { startDate: lyMonthStart, endDate: lyMonthEnd } = getMonthBounds(lastYearMonthKey);

    const { startDate: ytdStart } = getYearBounds(year);
    const ytdEnd = today;
    const lyYtdStart = `${year - 1}-01-01`;
    const lyYtdEnd = ymd(year - 1, month, Math.min(day, lastDayOfMonth(year - 1, month)));

    const nextMonthKey = shiftMonthKey(monthKey, 1);
    const { startDate: nextMonthStart, endDate: nextMonthEnd } = getMonthBounds(nextMonthKey);
    const [nextYear, nextMonthNum] = nextMonthKey.split('-').map(Number);

    const revenueQuotes = allQuotes.filter((q) =>
        REVENUE_STATUSES.includes(q.status as (typeof REVENUE_STATUSES)[number])
    );

    const monthQuotes = filterRevenueQuotes(allQuotes, monthStart, monthEnd);
    const prevMonthQuotes = filterRevenueQuotes(allQuotes, prevMonthStart, prevMonthEnd);
    const lyMonthQuotes = filterRevenueQuotes(allQuotes, lyMonthStart, lyMonthEnd);
    const ytdQuotes = filterRevenueQuotes(allQuotes, ytdStart, ytdEnd);
    const lyYtdQuotes = filterRevenueQuotes(allQuotes, lyYtdStart, lyYtdEnd);

    const monthExpenses = allExpenses.filter((e) => inRange(e.expense_date, monthStart, monthEnd));
    const lyMonthExpenses = allExpenses.filter((e) => inRange(e.expense_date, lyMonthStart, lyMonthEnd));

    const litersByQuote = buildQuoteLitersMap(quoteItems);
    const monthMetrics = buildPeriodMetrics(monthQuotes, monthExpenses, litersByQuote);
    const lyMonthMetrics = buildPeriodMetrics(lyMonthQuotes, lyMonthExpenses, litersByQuote);
    const ytdSplit = splitByLane(ytdQuotes);
    const lyYtdSplit = splitByLane(lyYtdQuotes);
    const ytdLitersSplit = splitLitersByLane(ytdQuotes, litersByQuote);
    const lyYtdLitersSplit = splitLitersByLane(lyYtdQuotes, litersByQuote);

    const trendSeries = buildRollingMonthlySeries(
        revenueQuotes,
        allExpenses,
        revenueQuotes,
        year,
        month,
        12,
        litersByQuote
    );

    const activeThisMonth = allQuotes.filter(
        (q) =>
            ACTIVE_STATUSES.includes(q.status as (typeof ACTIVE_STATUSES)[number]) &&
            inRange(q.event_date, today, monthEnd)
    );
    const nextMonthActive = allQuotes.filter(
        (q) =>
            ACTIVE_STATUSES.includes(q.status as (typeof ACTIVE_STATUSES)[number]) &&
            inRange(q.event_date, nextMonthStart, nextMonthEnd)
    );

    const monthlyDrafts = allQuotes.filter(
        (q) => q.status === 'draft' && inRange(q.event_date, monthStart, monthEnd)
    );
    const projectedRevenue = monthlyDrafts.reduce((s, q) => s + (Number(q.total_price) || 0), 0);

    // Pulso operativo: saldos pendientes por cobrar, borradores vigentes y próximos 7 días
    let pendingBalanceTotal = 0;
    let pendingBalanceCount = 0;
    allQuotes.forEach((q) => {
        if (!ACTIVE_STATUSES.includes(q.status as (typeof ACTIVE_STATUSES)[number])) return;
        const total = Number(q.total_price) || 0;
        const paid = Array.isArray(q.payments)
            ? q.payments.reduce((s, p) => s + (Number(p?.amount) || 0), 0)
            : 0;
        const balance = Math.max(0, total - paid);
        if (balance > 0) {
            pendingBalanceTotal += balance;
            pendingBalanceCount += 1;
        }
    });

    const openDrafts = allQuotes.filter((q) => q.status === 'draft' && q.event_date >= today);
    const openDraftsCount = openDrafts.length;
    const openDraftsTotal = openDrafts.reduce((s, q) => s + (Number(q.total_price) || 0), 0);

    const next7Date = new Date(Date.UTC(year, month - 1, day + 6));
    const next7Ymd = ymd(next7Date.getUTCFullYear(), next7Date.getUTCMonth() + 1, next7Date.getUTCDate());
    const next7Orders = allQuotes.filter(
        (q) =>
            ACTIVE_STATUSES.includes(q.status as (typeof ACTIVE_STATUSES)[number]) &&
            inRange(q.event_date, today, next7Ymd)
    );
    const next7DaysCount = next7Orders.length;
    const next7DaysLiters = next7Orders.reduce((s, q) => s + (litersByQuote.get(q.id) || 0), 0);

    return {
        monthLabel: monthName(year, month),
        nextMonthLabel: monthName(nextYear, nextMonthNum),
        lastYear: year - 1,
        kpis: {
            monthlyRevenue: monthMetrics.revenue,
            monthlyEventRevenue: monthMetrics.eventRevenue,
            monthlyDirectRevenue: monthMetrics.directRevenue,
            monthlyEventCount: monthMetrics.eventCount,
            monthlyDirectCount: monthMetrics.directCount,
            monthlyExpenses: monthMetrics.expenses,
            monthlyProfit: monthMetrics.profit,
            monthlyMargin: monthMetrics.margin,
            monthlyOrderCount: monthMetrics.orderCount,
            prevMonthRevenue: buildPeriodMetrics(prevMonthQuotes, []).revenue,
            lastYearMonthlyRevenue: lyMonthMetrics.revenue,
            lastYearMonthlyExpenses: lyMonthMetrics.expenses,
            lastYearMonthlyProfit: lyMonthMetrics.profit,
            lastYearMonthlyEventRevenue: lyMonthMetrics.eventRevenue,
            lastYearMonthlyDirectRevenue: lyMonthMetrics.directRevenue,
            yoyRevenueDelta: pctDelta(monthMetrics.revenue, lyMonthMetrics.revenue),
            yoyEventDelta: pctDelta(monthMetrics.eventRevenue, lyMonthMetrics.eventRevenue),
            yoyDirectDelta: pctDelta(monthMetrics.directRevenue, lyMonthMetrics.directRevenue),
            yoyExpensesDelta: pctDelta(monthMetrics.expenses, lyMonthMetrics.expenses),
            yoyProfitDelta: pctDelta(monthMetrics.profit, lyMonthMetrics.profit),
            prevRevenueDelta: pctDelta(monthMetrics.revenue, buildPeriodMetrics(prevMonthQuotes, []).revenue),
            projectedRevenue,
            ytdEventRevenue: ytdSplit.event,
            ytdDirectRevenue: ytdSplit.direct,
            ytdEventCount: ytdSplit.eventCount,
            ytdDirectCount: ytdSplit.directCount,
            ytdRevenue: ytdSplit.total,
            ytdOrderCount: ytdSplit.count,
            ytdPrevRevenue: lyYtdSplit.total,
            ytdRevenueDelta: pctDelta(ytdSplit.total, lyYtdSplit.total),
            ytdEventPrev: lyYtdSplit.event,
            ytdDirectPrev: lyYtdSplit.direct,
            ytdEventDelta: pctDelta(ytdSplit.event, lyYtdSplit.event),
            ytdDirectDelta: pctDelta(ytdSplit.direct, lyYtdSplit.direct),
            monthlyLiters: monthMetrics.liters,
            monthlyEventLiters: monthMetrics.eventLiters,
            monthlyDirectLiters: monthMetrics.directLiters,
            lastYearMonthlyLiters: lyMonthMetrics.liters,
            lastYearMonthlyEventLiters: lyMonthMetrics.eventLiters,
            lastYearMonthlyDirectLiters: lyMonthMetrics.directLiters,
            yoyLitersDelta: pctDelta(monthMetrics.liters, lyMonthMetrics.liters),
            ytdLiters: ytdLitersSplit.total,
            ytdEventLiters: ytdLitersSplit.event,
            ytdDirectLiters: ytdLitersSplit.direct,
            ytdPrevLiters: lyYtdLitersSplit.total,
            ytdEventPrevLiters: lyYtdLitersSplit.event,
            ytdDirectPrevLiters: lyYtdLitersSplit.direct,
            ytdLitersDelta: pctDelta(ytdLitersSplit.total, lyYtdLitersSplit.total),
        },
        actionPulse: {
            pendingBalanceTotal,
            pendingBalanceCount,
            openDraftsCount,
            openDraftsTotal,
            next7DaysCount,
            next7DaysLiters,
        },
        trendSeries,
        upcomingEvents: activeThisMonth.filter((q) => !isDirectSaleQuote(q)),
        upcomingDirectSales: activeThisMonth.filter((q) => isDirectSaleQuote(q)),
        nextMonthEvents: nextMonthActive.filter((q) => !isDirectSaleQuote(q)),
        nextMonthDirectSales: nextMonthActive.filter((q) => isDirectSaleQuote(q)),
    };
}

export type LaneFilter = 'all' | 'event' | 'direct';

export type ChannelFunnelRow = {
    channel: 'web' | 'whatsapp' | 'admin';
    label: string;
    quotesCount: number;
    wonCount: number;
    conversionRate: number;
    revenue: number;
    ticketAvg: number;
};

export type ProductProfitRow = {
    name: string;
    revenue: number;
    liters: number;
    estimatedCost: number;
    grossProfit: number;
    marginPct: number;
};

export type StatsPeriodBundle = {
    metrics: ReturnType<typeof buildPeriodMetrics>;
    prevMetrics: ReturnType<typeof buildPeriodMetrics>;
    yoyMetrics: ReturnType<typeof buildPeriodMetrics>;
    trend: ReturnType<typeof buildWeeklyTrendSeries>;
    expenseCategories: { name: string; value: number }[];
    topProducts: { name: string; value: number; qty: number; liters: number }[];
    topProductsByLiters: { name: string; value: number; qty: number; liters: number }[];
    productProfitability: ProductProfitRow[];
    channelFunnel: ChannelFunnelRow[];
    cashflow: {
        billed: number;
        collected: number;
        pending: number;
        collectionRate: number;
    };
    retention: {
        newCustomersCount: number;
        returningCustomersCount: number;
        newRevenue: number;
        returningRevenue: number;
        returningSharePct: number;
    };
    topClients: { name: string; value: number; count: number }[];
    topComunas: { name: string; value: number }[];
    alerts: string[];
};

export function buildStatsBundleForPeriod(
    quotes: RawQuoteRow[],
    expenses: RawExpenseRow[],
    quoteItems: {
        quote_id: string;
        product_id?: string | null;
        product_name: string;
        quantity: number;
        offer_price_at_time: number;
        size?: string | null;
    }[],
    start: string,
    end: string,
    prevStart: string,
    prevEnd: string,
    yoyStart: string,
    yoyEnd: string,
    lane: LaneFilter,
    mode: 'weekly' | 'annual',
    recipeCostPerLiterByProductId?: Map<string, number>
): StatsPeriodBundle {
    const rev = (s: string, e: string) =>
        filterQuotesByLane(
            quotes.filter(
                (q) =>
                    REVENUE_STATUSES.includes(q.status as (typeof REVENUE_STATUSES)[number]) &&
                    inRange(q.event_date, s, e)
            ),
            lane
        );
    const exp = (s: string, e: string) => expenses.filter((x) => inRange(x.expense_date, s, e));

    const currentQuotes = rev(start, end);
    const prevQuotes = rev(prevStart, prevEnd);
    const yoyQuotes = rev(yoyStart, yoyEnd);
    const currentExpenses = exp(start, end);

    const litersByQuote = buildQuoteLitersMap(quoteItems);
    const metrics = buildPeriodMetrics(currentQuotes, currentExpenses, litersByQuote);
    const prevMetrics = buildPeriodMetrics(prevQuotes, exp(prevStart, prevEnd), litersByQuote);
    const yoyMetrics = buildPeriodMetrics(yoyQuotes, exp(yoyStart, yoyEnd), litersByQuote);

    const trend =
        mode === 'weekly'
            ? buildWeeklyTrendSeries(currentQuotes, currentExpenses, yoyQuotes, litersByQuote)
            : buildMonthlyTrendSeries(
                  filterQuotesByLane(
                      quotes.filter((q) => REVENUE_STATUSES.includes(q.status as (typeof REVENUE_STATUSES)[number])),
                      lane
                  ),
                  expenses.filter((e) => inRange(e.expense_date, start, end)),
                  filterQuotesByLane(
                      quotes.filter((q) => REVENUE_STATUSES.includes(q.status as (typeof REVENUE_STATUSES)[number])),
                      lane
                  ),
                  expenses.filter((e) => inRange(e.expense_date, yoyStart, yoyEnd)),
                  Number(start.slice(0, 4)),
                  litersByQuote
              );

    const ids = new Set(currentQuotes.map((q) => q.id));
    const items = quoteItems.filter((i) => ids.has(i.quote_id));

    const productMap: Record<
        string,
        { value: number; qty: number; liters: number; productId?: string | null }
    > = {};
    items.forEach((i) => {
        if (!productMap[i.product_name]) {
            productMap[i.product_name] = { value: 0, qty: 0, liters: 0, productId: i.product_id };
        }
        productMap[i.product_name].value += i.offer_price_at_time * i.quantity;
        productMap[i.product_name].qty += i.quantity;
        productMap[i.product_name].liters += parseLitersFromSize(i.size) * i.quantity;
        if (!productMap[i.product_name].productId && i.product_id) {
            productMap[i.product_name].productId = i.product_id;
        }
    });

    // Rentabilidad estimada por cóctel (cruce con Recetario)
    const productProfitability: ProductProfitRow[] = [];
    if (recipeCostPerLiterByProductId && recipeCostPerLiterByProductId.size > 0) {
        for (const [name, p] of Object.entries(productMap)) {
            if (!p.productId || p.liters <= 0) continue;
            const costPerLiter = recipeCostPerLiterByProductId.get(p.productId);
            if (!costPerLiter || costPerLiter <= 0) continue;
            const estimatedCost = Math.round(costPerLiter * p.liters);
            const grossProfit = p.value - estimatedCost;
            const marginPct = p.value > 0 ? (grossProfit / p.value) * 100 : 0;
            productProfitability.push({
                name,
                revenue: p.value,
                liters: p.liters,
                estimatedCost,
                grossProfit,
                marginPct,
            });
        }
        productProfitability.sort((a, b) => b.grossProfit - a.grossProfit);
    }

    // Embudo de conversión por canal (web | whatsapp | admin) sobre cotizaciones del periodo
    const periodAllQuotes = filterQuotesByLane(
        quotes.filter((q) => inRange(q.event_date, start, end)),
        lane
    );
    const channelBuckets: Record<'web' | 'whatsapp' | 'admin', { quotes: number; won: number; revenue: number }> = {
        web: { quotes: 0, won: 0, revenue: 0 },
        whatsapp: { quotes: 0, won: 0, revenue: 0 },
        admin: { quotes: 0, won: 0, revenue: 0 },
    };
    periodAllQuotes.forEach((q) => {
        const ch =
            q.source === 'whatsapp' ? 'whatsapp' : q.source === 'admin' ? 'admin' : 'web';
        channelBuckets[ch].quotes += 1;
        if (REVENUE_STATUSES.includes(q.status as (typeof REVENUE_STATUSES)[number])) {
            channelBuckets[ch].won += 1;
            channelBuckets[ch].revenue += Number(q.total_price) || 0;
        }
    });
    const channelLabels: Record<'web' | 'whatsapp' | 'admin', string> = {
        web: 'Web',
        whatsapp: 'WhatsApp / Pipe',
        admin: 'Admin / Manual',
    };
    const channelFunnel: ChannelFunnelRow[] = (['web', 'whatsapp', 'admin'] as const).map((ch) => {
        const b = channelBuckets[ch];
        return {
            channel: ch,
            label: channelLabels[ch],
            quotesCount: b.quotes,
            wonCount: b.won,
            conversionRate: b.quotes > 0 ? (b.won / b.quotes) * 100 : 0,
            revenue: b.revenue,
            ticketAvg: b.won > 0 ? Math.round(b.revenue / b.won) : 0,
        };
    });

    // Caja real vs vendido en el periodo
    let collected = 0;
    currentQuotes.forEach((q) => {
        if (Array.isArray(q.payments)) {
            collected += q.payments.reduce((s, p) => s + (Number(p?.amount) || 0), 0);
        }
    });
    const billed = metrics.revenue;
    const pending = Math.max(0, billed - collected);
    const collectionRate = billed > 0 ? Math.min(100, (collected / billed) * 100) : 0;

    // Recurrencia: clientes nuevos vs recurrentes (compraron antes de `start`)
    const priorClientIds = new Set(
        quotes
            .filter(
                (q) =>
                    q.client_id &&
                    q.event_date < start &&
                    REVENUE_STATUSES.includes(q.status as (typeof REVENUE_STATUSES)[number])
            )
            .map((q) => q.client_id as string)
    );
    const seenReturning = new Set<string>();
    const seenNew = new Set<string>();
    let returningRevenue = 0;
    let newRevenue = 0;
    currentQuotes.forEach((q) => {
        const amount = Number(q.total_price) || 0;
        const cid = q.client_id || q.id;
        if (q.client_id && priorClientIds.has(q.client_id)) {
            seenReturning.add(cid);
            returningRevenue += amount;
        } else {
            seenNew.add(cid);
            newRevenue += amount;
        }
    });
    const returningSharePct = billed > 0 ? (returningRevenue / billed) * 100 : 0;

    const clientMap: Record<string, { name: string; value: number; count: number }> = {};
    currentQuotes.forEach((q) => {
        const key = q.client_id || q.id;
        if (!clientMap[key]) {
            clientMap[key] = {
                name: `${q.client_name} ${q.client_lastname || ''}`.trim(),
                value: 0,
                count: 0,
            };
        }
        clientMap[key].value += Number(q.total_price) || 0;
        clientMap[key].count += 1;
    });

    const comunaMap: Record<string, number> = {};
    currentQuotes.forEach((q) => {
        const c = q.comuna_name === 'Otra' && q.comuna_other ? q.comuna_other : q.comuna_name || 'Desconocida';
        comunaMap[c] = (comunaMap[c] || 0) + 1;
    });

    const expenseCategories = Object.entries(
        currentExpenses.reduce<Record<string, number>>((acc, e) => {
            const cat = e.category_name || 'Otro';
            acc[cat] = (acc[cat] || 0) + (Number(e.amount) || 0);
            return acc;
        }, {})
    )
        .map(([name, value]) => ({ name, value }))
        .sort((a, b) => b.value - a.value);

    const costRatio = metrics.revenue > 0 ? (metrics.expenses / metrics.revenue) * 100 : 0;
    const alerts: string[] = [];
    if (metrics.margin < 25) alerts.push(`Margen bajo: ${metrics.margin.toFixed(1)}%`);
    if (costRatio > 65) alerts.push(`Costo sobre ingreso alto: ${costRatio.toFixed(1)}%`);
    if (expenseCategories[0] && metrics.expenses > 0) {
        const share = (expenseCategories[0].value / metrics.expenses) * 100;
        if (share > 45) alerts.push(`Concentración alta en ${expenseCategories[0].name} (${share.toFixed(1)}%)`);
    }

    return {
        metrics,
        prevMetrics,
        yoyMetrics,
        trend,
        expenseCategories,
        topProducts: Object.entries(productMap)
            .map(([name, v]) => ({ name, value: v.value, qty: v.qty, liters: v.liters }))
            .sort((a, b) => b.value - a.value)
            .slice(0, 10),
        topProductsByLiters: Object.entries(productMap)
            .filter(([, v]) => v.liters > 0)
            .map(([name, v]) => ({ name, value: v.value, qty: v.qty, liters: v.liters }))
            .sort((a, b) => b.liters - a.liters)
            .slice(0, 10),
        productProfitability: productProfitability.slice(0, 10),
        channelFunnel,
        cashflow: {
            billed,
            collected,
            pending,
            collectionRate,
        },
        retention: {
            newCustomersCount: seenNew.size,
            returningCustomersCount: seenReturning.size,
            newRevenue,
            returningRevenue,
            returningSharePct,
        },
        topClients: Object.values(clientMap)
            .sort((a, b) => b.value - a.value)
            .slice(0, 5),
        topComunas: Object.entries(comunaMap)
            .map(([name, value]) => ({ name, value }))
            .sort((a, b) => b.value - a.value)
            .slice(0, 5),
        alerts,
    };
}

export function buildOperationsPayload(quotes: RawQuoteRow[], quoteItems: { quote_id: string; product_name: string; quantity: number; size: string }[]) {
    const confirmed = quotes.filter((q) =>
        REVENUE_STATUSES.includes(q.status as (typeof REVENUE_STATUSES)[number])
    );
    const ids = new Set(confirmed.map((q) => q.id));
    const items = quoteItems.filter((i) => ids.has(i.quote_id));

    let event = 0;
    let direct = 0;
    let muro = 0;
    let portatil = 0;
    const comunaMap: Record<string, number> = {};
    const sizeMap: Record<string, number> = {};

    confirmed.forEach((q) => {
        if (isDirectSaleQuote(q)) direct++;
        else event++;
        if (q.dispenser === 'muro') muro++;
        else portatil++;
        const c = q.comuna_name === 'Otra' && q.comuna_other ? q.comuna_other : q.comuna_name || 'Desconocida';
        comunaMap[c] = (comunaMap[c] || 0) + 1;
    });

    items.forEach((i) => {
        if (i.size) sizeMap[i.size] = (sizeMap[i.size] || 0) + i.quantity;
    });

    const litersByQuote = buildQuoteLitersMap(items);
    const litersSplit = splitLitersByLane(confirmed, litersByQuote);

    return {
        service: { event, direct },
        liters: { event: litersSplit.event, direct: litersSplit.direct, total: litersSplit.total },
        dispenser: { muro, portatil },
        comunas: Object.entries(comunaMap)
            .map(([name, value]) => ({ name, value }))
            .sort((a, b) => b.value - a.value)
            .slice(0, 5),
        sizes: Object.entries(sizeMap)
            .map(([name, value]) => ({ name, value, liters: parseLitersFromSize(name) * value }))
            .sort((a, b) => (parseInt(a.name) || 0) - (parseInt(b.name) || 0)),
    };
}
