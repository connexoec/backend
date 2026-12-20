import {
  type AlertMessage,
  asText,
  clip,
} from '../../../core/alerts/alert-channels.js';

/** Fila de client_errors tal como la recibía la Edge Function notifyError. */
export interface ClientErrorRecord {
  message?: string | null;
  severity?: string | null;
  error_type?: string | null;
  url?: string | null;
  component?: string | null;
  user_id?: string | null;
  user_agent?: string | null;
  last_action?: string | null;
  stack?: string | null;
  created_at?: Date | string | null;
  metadata?: Record<string, unknown> | null;
}

/** Datos del perfil que se usan para describir a quién afectó el error. */
export interface ErrorProfile {
  id: string;
  username: string | null;
  displayName: string | null;
  theme: string | null;
  plan: string | null;
  is_active: boolean | null;
  location: string | null;
}

const SEV: Record<string, { emoji: string; label: string; color: number }> = {
  critical: { emoji: '🔴', label: 'CRÍTICO', color: 0xe11d2e },
  error: { emoji: '🟠', label: 'ERROR', color: 0xf97316 },
  warning: { emoji: '🟡', label: 'ADVERTENCIA', color: 0xeab308 },
  info: { emoji: '🔵', label: 'INFORMATIVO', color: 0x3b82f6 },
};
const ERROR_TYPE_ES: Record<string, string> = {
  render: 'La pantalla se rompió (componente React)',
  window: 'Error no controlado del navegador',
  promise: 'Una operación en segundo plano falló (promesa sin manejar)',
  manual: 'Reportado manualmente desde el código',
};
const THEME_ES: Record<string, string> = {
  default: 'Perfil profesional (estándar)',
  barber: 'Barbería',
  gastro: 'Restaurante / Gastronomía',
  ecom: 'Tienda / E-commerce',
  stage: 'Artista / Música',
  petcare: 'Veterinaria / Pet shop',
  medical: 'Médico / Salud',
  realty: 'Inmobiliaria',
  sublima: 'Sublimados / Textil',
};
const PLAN_ES: Record<string, string> = {
  free: 'CONECTA (prueba)',
  conecta: 'CONECTA (prueba)',
  pro: 'PRO',
  ultra: 'ULTRA',
};

export function fechaEcuador(isoDate: string): string {
  try {
    return (
      new Intl.DateTimeFormat('es-EC', {
        timeZone: 'America/Guayaquil',
        dateStyle: 'full',
        timeStyle: 'medium',
      }).format(new Date(isoDate)) + ' (hora de Ecuador)'
    );
  } catch {
    return isoDate;
  }
}

export function navegadorLegible(ua: string): string {
  if (!ua || ua === '—') return 'Desconocido';
  const so = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
      ? 'iPhone/iPad'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Mac OS X|Macintosh/i.test(ua)
          ? 'Mac'
          : /Linux/i.test(ua)
            ? 'Linux'
            : '';
  const nav = /Edg\//i.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/i.test(ua)
      ? 'Opera'
      : /SamsungBrowser/i.test(ua)
        ? 'Samsung Internet'
        : /Chrome\//i.test(ua)
          ? 'Chrome'
          : /Firefox\//i.test(ua)
            ? 'Firefox'
            : /Safari\//i.test(ua)
              ? 'Safari'
              : 'Navegador';
  const ver = ua.match(/(?:Chrome|Firefox|Version|Edg|OPR)\/(\d+)/i)?.[1];
  return [nav + (ver ? ` ${ver}` : ''), so].filter(Boolean).join(' · ');
}

function metadataLegible(
  meta: Record<string, unknown> | null | undefined,
): string[] {
  const out: string[] = [];
  if (!meta || typeof meta !== 'object') return out;
  const dev =
    meta.device === 'mobile'
      ? 'Móvil'
      : meta.device === 'desktop'
        ? 'Computadora'
        : null;
  if (dev) out.push(`Dispositivo: ${dev}`);
  if (meta.viewport) out.push(`Tamaño de ventana: ${asText(meta.viewport)} px`);
  if (meta.screen)
    out.push(`Resolución de pantalla: ${asText(meta.screen)} px`);
  if (meta.language) out.push(`Idioma del navegador: ${asText(meta.language)}`);
  if (meta.platform) out.push(`Sistema: ${asText(meta.platform)}`);
  if (meta.online !== undefined)
    out.push(`Conexión: ${meta.online ? 'En línea' : 'Sin conexión'}`);
  if (meta.source) {
    out.push(
      `Origen en el código: ${asText(meta.source)}${meta.line ? `:${asText(meta.line)}` : ''}${meta.col ? `:${asText(meta.col)}` : ''}`,
    );
  }
  return out;
}

export type UrlScope = 'raiz' | 'panel' | 'superadmin' | 'login' | 'perfil';

export function parseErrorUrl(url: string): {
  scope: UrlScope;
  pathname: string;
  username: string;
} {
  const raw = url || '';
  const qi = raw.indexOf('?');
  const pathname = qi >= 0 ? raw.slice(0, qi) : raw;
  const seg = pathname.replace(/^\/+/, '').replace(/\/+$/, '');
  const first = seg.split('/')[0];
  if (pathname === '/' || seg === '')
    return { scope: 'raiz', pathname, username: '' };
  if (first === 'dashboard') return { scope: 'panel', pathname, username: '' };
  if (first === 'admin') return { scope: 'superadmin', pathname, username: '' };
  if (first === 'auth') return { scope: 'login', pathname, username: '' };
  let username = seg;
  try {
    username = decodeURIComponent(seg);
  } catch {
    /* deja seg crudo */
  }
  return { scope: 'perfil', pathname, username };
}

function describirPerfil(p: ErrorProfile | null): string {
  if (!p) return '';
  const nombre = p.displayName || p.username || '(sin nombre)';
  const plantilla = THEME_ES[p.theme || 'default'] ?? (p.theme || 'estándar');
  const plan = PLAN_ES[(p.plan || '').toLowerCase()] ?? (p.plan || '—');
  const estado = p.is_active === false ? ' · ⚠️ DESACTIVADO' : '';
  const lugar = p.location ? ` · ${p.location}` : '';
  return `${nombre}  (@${p.username})\nPlantilla: ${plantilla} · Plan: ${plan}${lugar}${estado}`;
}

/**
 * Port literal del formato de la Edge Function notifyError (versión
 * desplegada): ordena, traduce y explica a quién le pasó el error.
 * `urlProfile` es el perfil de la dirección (si es un perfil público) y
 * `sessionProfile`, el del usuario con sesión.
 */
export function formatClientError(
  r: ClientErrorRecord,
  urlProfile: ErrorProfile | null,
  sessionProfile: ErrorProfile | null,
): AlertMessage {
  const message = r.message ?? '(sin mensaje)';
  const severity = (r.severity ?? 'error').toLowerCase();
  const errorType = r.error_type ?? 'render';
  const url = r.url ?? '—';
  const component = r.component ?? '';
  const userId = r.user_id ?? null;
  const userAgent = r.user_agent ?? '—';
  const lastAction = r.last_action ?? '';
  const stack = r.stack ?? '';
  const createdAt =
    r.created_at instanceof Date
      ? r.created_at.toISOString()
      : (r.created_at ?? new Date().toISOString());
  const sev = SEV[severity] ?? SEV.error;
  const parsed = parseErrorUrl(url);

  let titulo: string;
  let quien: string;
  let perfilAfectado: string;
  if (parsed.scope === 'panel') {
    titulo = 'Error en el PANEL de un cliente de Connexo';
    quien = sessionProfile
      ? 'El propio cliente, dentro de su panel de administración.'
      : 'Un cliente con sesión iniciada, en su panel de administración.';
    perfilAfectado = sessionProfile
      ? describirPerfil(sessionProfile)
      : userId
        ? `Cliente con id ${clip(userId, 20)} (no encontrado en profiles)`
        : 'Sesión no identificada';
  } else if (parsed.scope === 'perfil') {
    const esDueno =
      urlProfile && sessionProfile && urlProfile.id === sessionProfile.id;
    if (!userId) {
      titulo = 'Error de un VISITANTE en la app/plantilla de un cliente';
      quien =
        'Un visitante EXTERNO (sin sesión) usando la plantilla pública del cliente.';
    } else if (esDueno) {
      titulo = 'Error del DUEÑO viendo su propio perfil público';
      quien =
        'El dueño del perfil, mirándolo él mismo (con su sesión iniciada).';
    } else {
      titulo = 'Error en un perfil público, con otra sesión iniciada';
      quien = sessionProfile
        ? `Otro cliente de Connexo con sesión: ${sessionProfile.displayName || sessionProfile.username} (@${sessionProfile.username}).`
        : `Alguien con una sesión iniciada (id ${clip(userId, 20)}).`;
    }
    perfilAfectado = urlProfile
      ? describirPerfil(urlProfile)
      : `Perfil "@${clip(parsed.username, 60)}" — no se encontró en profiles (dirección posiblemente equivocada).`;
  } else if (parsed.scope === 'superadmin') {
    titulo = 'Error en el panel SUPER ADMIN de Connexo';
    quien = 'La persona operando el panel de administración de la plataforma.';
    perfilAfectado = 'No aplica (panel interno de Connexo).';
  } else if (parsed.scope === 'login') {
    titulo = 'Error en la pantalla de ACCESO / login';
    quien = sessionProfile
      ? `${sessionProfile.displayName || sessionProfile.username} (@${sessionProfile.username})`
      : 'Alguien intentando iniciar sesión o registrarse.';
    perfilAfectado = 'No aplica (pantalla de acceso).';
  } else {
    titulo = 'Error en la app de Connexo';
    quien = userId
      ? `Alguien con sesión (id ${clip(userId, 20)}).`
      : 'Un visitante sin sesión.';
    perfilAfectado = sessionProfile
      ? describirPerfil(sessionProfile)
      : 'No identificado.';
  }

  const metaLines = metadataLegible(r.metadata);
  const tipo = ERROR_TYPE_ES[errorType] ?? errorType;

  const fields: { name: string; value: string; inline?: boolean }[] = [
    { name: '❓ Qué pasó', value: clip(message, 1000) },
    { name: '👤 Quién lo vivió', value: clip(quien, 1000) },
    { name: '🏪 Perfil / plantilla', value: clip(perfilAfectado, 1000) },
    {
      name: '📍 Dónde (pantalla)',
      value: clip(
        parsed.pathname + (component ? `\nComponente: ${component}` : ''),
        700,
      ),
    },
    { name: '🕒 Cuándo', value: fechaEcuador(createdAt) },
  ];
  if (lastAction)
    fields.push({
      name: '🖱️ Última acción del usuario',
      value: clip(lastAction, 500),
    });
  fields.push({
    name: '💻 Dispositivo / navegador',
    value: clip(navegadorLegible(userAgent), 500),
  });
  if (metaLines.length)
    fields.push({
      name: '🔧 Detalles técnicos',
      value: clip(metaLines.join('\n'), 1000),
    });
  fields.push({ name: '🏷️ Tipo de error', value: tipo });
  if (stack)
    fields.push({
      name: '🧵 Traza técnica (para desarrollo)',
      value: '```' + clip(stack, 900) + '```',
    });

  const plain = [
    `${sev.emoji} ${titulo} — ${sev.label}`,
    ``,
    `❓ Qué pasó: ${clip(message, 500)}`,
    `👤 Quién lo vivió: ${quien}`,
    `🏪 Perfil / plantilla: ${perfilAfectado.replace(/\n/g, ' · ')}`,
    `📍 Dónde: ${parsed.pathname}${component ? `  ·  componente: ${component}` : ''}`,
    `🕒 Cuándo: ${fechaEcuador(createdAt)}`,
    lastAction ? `🖱️ Última acción: ${clip(lastAction, 300)}` : '',
    `💻 Dispositivo: ${navegadorLegible(userAgent)}`,
    metaLines.length ? `🔧 Detalles: ${metaLines.join(' · ')}` : '',
    `🏷️ Tipo: ${tipo}`,
  ]
    .filter(Boolean)
    .join('\n');

  const li = (n: string, v: string) => `<li><b>${n}:</b> ${v}</li>`;
  const html = `<h2 style="margin:0 0 4px">${sev.emoji} ${titulo}</h2>
          <p style="margin:0 0 12px;color:#666"><b>Gravedad:</b> ${sev.label}</p>
          <ul style="line-height:1.6">
            ${li('Qué pasó', clip(message, 500))}
            ${li('Quién lo vivió', quien)}
            ${li('Perfil / plantilla', perfilAfectado.replace(/\n/g, '<br>'))}
            ${li('Dónde', `${parsed.pathname}${component ? ` · componente: ${component}` : ''}`)}
            ${li('Cuándo', fechaEcuador(createdAt))}
            ${lastAction ? li('Última acción', clip(lastAction, 300)) : ''}
            ${li('Dispositivo', navegadorLegible(userAgent))}
            ${metaLines.length ? li('Detalles técnicos', metaLines.join('<br>')) : ''}
            ${li('Tipo de error', tipo)}
          </ul>${stack ? `<pre style="background:#111;color:#eee;padding:12px;border-radius:8px;overflow:auto">${clip(stack, 2000)}</pre>` : ''}`;

  return {
    discord: {
      embeds: [
        {
          title: `${sev.emoji} ${titulo}`,
          description: `**Gravedad:** ${sev.label}`,
          color: sev.color,
          fields,
          footer: {
            text: `Connexo · Monitoreo de errores · ruta: ${clip(url, 120)}`,
          },
          timestamp: createdAt,
        },
      ],
    },
    slack: {
      text: stack ? `${plain}\n\`\`\`${clip(stack, 1000)}\`\`\`` : plain,
    },
    email: { subject: `${sev.emoji} [Connexo] ${clip(titulo, 80)}`, html },
  };
}
