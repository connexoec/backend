import { formatAdminEvent } from './admin-event.formatter.js';
import {
  formatClientError,
  navegadorLegible,
  parseErrorUrl,
} from './client-error.formatter.js';

describe('formatAdminEvent (port de bright-service)', () => {
  it('perfil creado con trial: plan, plantilla, suscripción, campaña y país', () => {
    const msg = formatAdminEvent({
      event_type: 'profile_created',
      actor_email: 'super@connexo.ec',
      actor_role: 'super_admin',
      target_email: 'cliente@x.ec',
      target_username: 'mi-negocio',
      plan: 'pro',
      theme: 'gastro',
      subscription_type: 'trial',
      trial_days: 180,
      campaign: 'feria',
      location: 'EC',
      created_at: '2026-11-29T10:00:00.000Z',
    });
    expect(msg.slack?.text).toBe(
      [
        '*🆕 Nuevo perfil creado — Connexo*',
        '• *Quién:* super@connexo.ec (super_admin)',
        '• *Cuándo:* 2026-11-29T10:00:00.000Z',
        '• *Cliente:* cliente@x.ec @mi-negocio',
        '• *Plan:* PRO',
        '• *Plantilla:* gastro',
        '• *Suscripción:* Trial · 180 días · campaña: feria',
        '• *País:* EC',
      ].join('\n'),
    );
    expect(msg.discord?.content).toContain('**Quién:**');
    expect(msg.email?.subject).toBe(
      '🆕 [Connexo] Nuevo perfil creado — cliente@x.ec',
    );
    expect(msg.email?.html).toContain('<li><b>Plan:</b> PRO</li>');
  });

  it('activar perfil no muestra plan ni país', () => {
    const text = formatAdminEvent({
      event_type: 'profile_activated',
      target_email: 'c@x.ec',
    }).slack!.text;
    expect(text).toContain('✅ Perfil activado');
    expect(text).not.toContain('Plan');
    expect(text).not.toContain('País');
  });
});

describe('formatClientError (port de notifyError)', () => {
  const profile = {
    id: 'p1',
    username: 'mi-negocio',
    displayName: 'Mi Negocio',
    theme: 'barber',
    plan: 'pro',
    is_active: true,
    location: 'Quito',
  };

  it('clasifica la URL', () => {
    expect(parseErrorUrl('/dashboard?tab=x').scope).toBe('panel');
    expect(parseErrorUrl('/admin').scope).toBe('superadmin');
    expect(parseErrorUrl('/auth').scope).toBe('login');
    expect(parseErrorUrl('/').scope).toBe('raiz');
    expect(parseErrorUrl('/mi%20negocio')).toMatchObject({
      scope: 'perfil',
      username: 'mi negocio',
    });
  });

  it('visitante sin sesión en un perfil público', () => {
    const msg = formatClientError(
      {
        message: 'boom',
        severity: 'critical',
        url: '/mi-negocio',
        created_at: '2026-11-29T15:00:00Z',
      },
      profile,
      null,
    );
    const embed = msg.discord!.embeds![0] as {
      title: string;
      description: string;
      fields: { name: string; value: string }[];
    };
    expect(embed.title).toBe(
      '🔴 Error de un VISITANTE en la app/plantilla de un cliente',
    );
    expect(embed.description).toBe('**Gravedad:** CRÍTICO');
    expect(
      embed.fields.find((f) => f.name === '🏪 Perfil / plantilla')?.value,
    ).toBe(
      'Mi Negocio  (@mi-negocio)\nPlantilla: Barbería · Plan: PRO · Quito',
    );
    expect(msg.slack!.text.split('\n')[0]).toBe(
      '🔴 Error de un VISITANTE en la app/plantilla de un cliente — CRÍTICO',
    );
    expect(msg.email!.subject).toBe(
      '🔴 [Connexo] Error de un VISITANTE en la app/plantilla de un cliente',
    );
  });

  it('el dueño viendo su propio perfil', () => {
    const msg = formatClientError(
      { message: 'x', url: '/mi-negocio', user_id: 'p1' },
      profile,
      profile,
    );
    expect((msg.discord!.embeds![0] as { title: string }).title).toBe(
      '🟠 Error del DUEÑO viendo su propio perfil público',
    );
  });

  it('navegador legible', () => {
    expect(
      navegadorLegible(
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36',
      ),
    ).toBe('Chrome 131 · Android');
    expect(navegadorLegible('—')).toBe('Desconocido');
  });
});
