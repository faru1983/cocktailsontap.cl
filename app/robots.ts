import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/config';

export default function robots(): MetadataRoute.Robots {
    return {
        rules: [
            {
                userAgent: ['GPTBot', 'ChatGPT-User', 'CCBot', 'Bytespider', 'ClaudeBot', 'anthropic-ai', 'Google-Extended', 'PerplexityBot', 'Amazonbot'],
                disallow: '/',
            },
            {
                userAgent: '*',
                allow: '/',
                disallow: ['/admin/', '/cotizar/', '/qr'],
            },
        ],
        sitemap: `${SITE_URL}/sitemap.xml`,
    };
}
