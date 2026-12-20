import {
  type AlertMessage,
  clip,
} from '../../../core/alerts/alert-channels.js';

/** Fila de admin_events tal como la recibía la Edge Function bright-service. */
export interface AdminEventRecord {
  event_type?: string | null;
  actor_email?: string | null;
  actor_role?: string | null;
  target_email?: string | null;
  target_username?: string | null;
  plan?: string | null;
  theme?: string | null;
  subscription_type?: string | null;
  campaign?: string | null;
  trial_days?: number | null;
  location?: string | null;
  created_at?: Date | string | null;
  details?: Record<string, unknown> | null;
}

const EVENT: Record<string, { emoji: string; label: string }> = {
  profile_created: { emoji: '🆕', label: 'Nuevo perfil creado' },
  profile_activated: { emoji: '✅', label: 'Perfil activado' },
  profile_deactivated: { emoji: '⛔', label: 'Perfil desactivado' },
  plan_theme_changed: { emoji: '✏️', label: 'Plan / plantilla actualizados' },
};
const PLAN_LABEL: Record<string, string> = {
  conecta: 'CONECTA',
  pro: 'PRO',
  ultra: 'ULTRA',
};
const SUB_LABEL: Record<string, string> = {
  none: 'Sin suscripción',
  trial: 'Trial',
  mensual: 'Mensual',
  anual: 'Anual',
};

const iso = (value: Date | string | null | undefined) =>
  value instanceof Date
    ? value.toISOString()
    : (value ?? new Date().toISOString());

/** Port literal del formato de la Edge Function bright-service (notifyAdminEvent). */
export function formatAdminEvent(r: AdminEventRecord): AlertMessage {
  const type = r.event_type ?? 'profile_created';
  const meta = EVENT[type] ?? { emoji: '📋', label: type };
  const actor = r.actor_email ?? 'desconocido';
  const role = r.actor_role ? ` (${r.actor_role})` : '';
  const target = r.target_email ?? '—';
  const username = r.target_username ? `@${r.target_username}` : '';
  const plan = r.plan ? (PLAN_LABEL[r.plan.toLowerCase()] ?? r.plan) : '—';
  const theme = r.theme ?? '—';
  const sub = r.subscription_type
    ? (SUB_LABEL[r.subscription_type.toLowerCase()] ?? r.subscription_type)
    : null;
  const details =
    r.details && Object.keys(r.details).length ? JSON.stringify(r.details) : '';
  const heading = `${meta.emoji} ${meta.label} — Connexo`;

  const lines = [
    `*${heading}*`,
    `• *Quién:* ${actor}${role}`,
    `• *Cuándo:* ${iso(r.created_at)}`,
    `• *Cliente:* ${target} ${username}`.trim(),
  ];
  if (type === 'profile_created' || type === 'plan_theme_changed') {
    lines.push(`• *Plan:* ${plan}`, `• *Plantilla:* ${theme}`);
  }
  if (sub) {
    let subLine = `• *Suscripción:* ${sub}`;
    if (
      type === 'profile_created' &&
      r.subscription_type?.toLowerCase() === 'trial' &&
      r.trial_days != null
    ) {
      subLine += ` · ${r.trial_days} días`;
      if (r.campaign) subLine += ` · campaña: ${clip(r.campaign, 60)}`;
    }
    lines.push(subLine);
  }
  if (type === 'profile_created') lines.push(`• *País:* ${r.location ?? '—'}`);
  if (details) lines.push(`• *Detalle:* ${clip(details, 400)}`);
  const text = lines.join('\n');

  const html = `<h2>${heading}</h2><ul>${text
    .split('\n')
    .slice(1)
    .map(
      (l) =>
        `<li>${l.replace(/^•\s*/, '').replace(/\*(.+?)\*/g, '<b>$1</b>')}</li>`,
    )
    .join('')}</ul>`;

  return {
    slack: { text },
    discord: { content: clip(text.replace(/\*(.+?)\*/g, '**$1**'), 1900) },
    email: {
      subject: `${meta.emoji} [Connexo] ${meta.label} — ${target}`,
      html,
    },
  };
}
