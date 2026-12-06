/**
 * Plantilla HTML base responsive de Cocktails on Tap para campañas de Mailrelay.
 * Alineada visualmente con components/emails/EmailShared.tsx.
 */

import { CONTACT_EMAIL, LOGO_URL, SITE_URL, WHATSAPP_URL } from '@/lib/config';

export interface CampaignTemplateInput {
    title: string;
    subtitle?: string;
    bodyText: string;
    heroImageUrl?: string;
    heroImageAlt?: string;
    ctaLabel: string;
    ctaUrl: string;
    includeWhatsappButton?: boolean;
    whatsappButtonLabel?: string;
    footerNote?: string;
}

function escapeHtml(raw: string): string {
    return raw
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function sanitizeUrl(raw: string, fallback: string): string {
    const trimmed = raw.trim();
    if (!trimmed) return fallback;
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (trimmed.startsWith('/')) return `${SITE_URL}${trimmed}`;
    return fallback;
}

function formatInlineBold(escapedText: string): string {
    return escapedText.replace(/\*\*(.+?)\*\*/g, '<strong style="color:#1a1a2e;">$1</strong>');
}

function renderBodyBlocks(bodyText: string): string {
    const lines = bodyText.replace(/\r\n/g, '\n').split('\n');
    const htmlParts: string[] = [];
    let bulletBuffer: string[] = [];

    const flushBullets = () => {
        if (bulletBuffer.length === 0) return;
        const items = bulletBuffer
            .map(
                (b) =>
                    `<li style="margin:0 0 8px 0;color:#334155;font-size:15px;line-height:1.6;">${formatInlineBold(
                        escapeHtml(b)
                    )}</li>`
            )
            .join('');
        htmlParts.push(`<ul style="margin:12px 0 18px 0;padding-left:20px;">${items}</ul>`);
        bulletBuffer = [];
    };

    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) {
            flushBullets();
            continue;
        }
        if (line.startsWith('- ') || line.startsWith('• ') || line.startsWith('* ')) {
            bulletBuffer.push(line.slice(2).trim());
        } else {
            flushBullets();
            htmlParts.push(
                `<p style="margin:0 0 14px 0;color:#334155;font-size:15px;line-height:1.65;">${formatInlineBold(
                    escapeHtml(line)
                )}</p>`
            );
        }
    }
    flushBullets();

    return htmlParts.join('\n');
}

export function renderCocktailsCampaignHtml(input: CampaignTemplateInput): string {
    const safeTitle = escapeHtml(input.title.trim() || 'Novedades en Cocktails on Tap');
    const safeSubtitle = input.subtitle?.trim() ? escapeHtml(input.subtitle.trim()) : '';
    const safeCtaLabel = escapeHtml(input.ctaLabel.trim() || 'Cotizar mi evento');
    const safeCtaUrl = escapeHtml(sanitizeUrl(input.ctaUrl, `${SITE_URL}/eventos`));
    const safeHeroUrl = input.heroImageUrl?.trim()
        ? escapeHtml(sanitizeUrl(input.heroImageUrl, ''))
        : '';
    const safeHeroAlt = escapeHtml(input.heroImageAlt?.trim() || 'Cocktails on Tap');
    const safeWhatsappLabel = escapeHtml(
        input.whatsappButtonLabel?.trim() || 'Escribir por WhatsApp'
    );
    const safeFooterNote = input.footerNote?.trim()
        ? escapeHtml(input.footerNote.trim())
        : 'Recibes este correo porque cotizaste o disfrutaste de Cocktails on Tap Chile.';
    const bodyHtml = renderBodyBlocks(input.bodyText);

    return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
          <!-- Franja dorada de marca -->
          <tr>
            <td style="height:5px;background-color:#E2A049;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <!-- Logo -->
          <tr>
            <td align="center" style="padding:24px 24px 18px 24px;border-bottom:1px solid #e2e8f0;background-color:#ffffff;">
              <a href="${SITE_URL}" target="_blank" style="text-decoration:none;">
                <img src="${LOGO_URL}" alt="Cocktails on Tap" width="175" style="display:block;margin:0 auto;max-width:175px;height:auto;border:0;" />
              </a>
            </td>
          </tr>
          <!-- Encabezado -->
          <tr>
            <td style="padding:28px 28px 12px 28px;">
              <h1 style="margin:0 0 8px 0;color:#1a1a2e;font-size:24px;line-height:1.25;font-weight:800;">${safeTitle}</h1>
              ${
                  safeSubtitle
                      ? `<p style="margin:0;color:#64748b;font-size:15px;line-height:1.5;">${safeSubtitle}</p>`
                      : ''
              }
            </td>
          </tr>
          ${
              safeHeroUrl
                  ? `<!-- Imagen destacada -->
          <tr>
            <td style="padding:8px 28px 16px 28px;">
              <a href="${safeCtaUrl}" target="_blank" style="text-decoration:none;">
                <img src="${safeHeroUrl}" alt="${safeHeroAlt}" width="544" style="display:block;width:100%;max-width:544px;height:auto;border-radius:12px;border:0;" />
              </a>
            </td>
          </tr>`
                  : ''
          }
          <!-- Contenido principal -->
          <tr>
            <td style="padding:8px 28px 16px 28px;">
              ${bodyHtml}
            </td>
          </tr>
          <!-- CTA Principal -->
          <tr>
            <td align="center" style="padding:8px 28px 24px 28px;">
              <a href="${safeCtaUrl}" target="_blank" style="display:inline-block;background-color:#1a1a2e;color:#ffffff;font-weight:800;font-size:15px;padding:14px 30px;border-radius:12px;text-decoration:none;">
                ${safeCtaLabel} &rarr;
              </a>
            </td>
          </tr>
          ${
              input.includeWhatsappButton
                  ? `<!-- Bloque WhatsApp -->
          <tr>
            <td style="padding:0 28px 28px 28px;">
              <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
                <tr>
                  <td align="center" style="padding:16px 20px;">
                    <p style="margin:0 0 10px 0;color:#64748b;font-size:13px;line-height:1.5;">
                      ¿Tienes dudas o prefieres cotizar directo? Escríbenos por WhatsApp.
                    </p>
                    <a href="${WHATSAPP_URL}" target="_blank" style="display:inline-block;background-color:#25D366;color:#ffffff;font-weight:700;font-size:13px;padding:10px 20px;border-radius:8px;text-decoration:none;">
                      ${safeWhatsappLabel}
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>`
                  : ''
          }
          <!-- Pie de página + Desuscripción obligatoria Mailrelay -->
          <tr>
            <td align="center" style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:20px 24px;">
              <p style="margin:0 0 8px 0;color:#64748b;font-size:12px;">
                <a href="${SITE_URL}" target="_blank" style="color:#E2A049;font-weight:700;text-decoration:none;">www.cocktailsontap.cl</a>
                &nbsp;&bull;&nbsp;
                <a href="mailto:${CONTACT_EMAIL}" style="color:#64748b;text-decoration:none;">${CONTACT_EMAIL}</a>
              </p>
              <p style="margin:0 0 8px 0;color:#94a3b8;font-size:11px;line-height:1.5;">
                ${safeFooterNote}
              </p>
              <p style="margin:0;color:#94a3b8;font-size:11px;">
                <a href="[unsubscribe_url_click]" target="_blank" style="color:#64748b;text-decoration:underline;">
                  No quiero recibir más correos promocionales
                </a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
