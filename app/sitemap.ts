import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/config';
import { fetchAllProductData } from '@/lib/serverData';
import { slugifyProductName } from '@/lib/productDetails';

export const revalidate = 86400;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const now = new Date();

    const staticRoutes: MetadataRoute.Sitemap = [
        {
            url: SITE_URL,
            lastModified: now,
            changeFrequency: 'weekly',
            priority: 1,
        },
        {
            url: `${SITE_URL}/eventos`,
            lastModified: now,
            changeFrequency: 'weekly',
            priority: 0.95,
        },
        {
            url: `${SITE_URL}/barriles`,
            lastModified: now,
            changeFrequency: 'weekly',
            priority: 0.95,
        },
        {
            url: `${SITE_URL}/barra-movil-eventos`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.9,
        },
        {
            url: `${SITE_URL}/bartender-para-eventos`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.9,
        },
        {
            url: `${SITE_URL}/eventos-matrimonios`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.9,
        },
        {
            url: `${SITE_URL}/eventos-empresas`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.9,
        },
        {
            url: `${SITE_URL}/cotizar`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.8,
        },
    ];

    try {
        const { products } = await fetchAllProductData();
        const seen = new Set<string>();
        const productRoutes: MetadataRoute.Sitemap = [];

        for (const product of products) {
            const slug = slugifyProductName(product.name);
            if (!slug || seen.has(slug)) continue;
            seen.add(slug);
            productRoutes.push({
                url: `${SITE_URL}/barriles/${slug}`,
                lastModified: now,
                changeFrequency: 'weekly',
                priority: 0.7,
            });
        }

        return [...staticRoutes, ...productRoutes];
    } catch {
        return staticRoutes;
    }
}
