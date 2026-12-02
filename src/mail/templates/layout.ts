/** Nom de l'application dans les emails — le même que le front (`APP_NAME`). */
export const APP_NAME = process.env.APP_NAME?.trim() || 'Chat';

/** Couleur « voix » du front (`--voice`), en hexadécimal pour les messageries. */
const ACCENT = '#4659e6';

/** Tout texte venu d'ailleurs (nom, ville, appareil) est échappé avant d'entrer dans le HTML. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface LayoutOptions {
  /** Texte d'aperçu affiché par la messagerie, sous l'objet. */
  preheader: string;
  title: string;
  /** Corps, déjà en HTML (textes échappés par l'appelant). */
  body: string;
  /** Bouton d'action, facultatif. */
  action?: { label: string; url: string };
  /** Petit texte de bas de page (« Vous n'êtes pas à l'origine… »). */
  footnote: string;
}

/**
 * Gabarit commun : une colonne étroite, des tableaux et des styles en ligne
 * (seuls fiables dans les messageries), lisible en mode sombre.
 */
export function renderLayout({
  preheader,
  title,
  body,
  action,
  footnote,
}: LayoutOptions): string {
  const button = action
    ? `<tr><td style="padding:8px 0 24px">
        <a href="${escapeHtml(action.url)}" style="display:inline-block;background:${ACCENT};color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:999px">${escapeHtml(action.label)}</a>
      </td></tr>`
    : '';

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 16px">
  <tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:24px;padding:32px 28px">
      <tr><td style="font-size:15px;font-weight:700;color:${ACCENT};padding-bottom:20px">${escapeHtml(APP_NAME)}</td></tr>
      <tr><td style="font-size:22px;font-weight:700;line-height:1.3;padding-bottom:12px">${escapeHtml(title)}</td></tr>
      <tr><td style="font-size:15px;line-height:1.6;color:#3f3f46;padding-bottom:16px">${body}</td></tr>
      ${button}
      <tr><td style="font-size:13px;line-height:1.5;color:#71717a;border-top:1px solid #e4e4e7;padding-top:16px">${footnote}</td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}
