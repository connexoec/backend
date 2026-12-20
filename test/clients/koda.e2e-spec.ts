import { randomUUID } from 'node:crypto';
import {
  KODA_INBOX,
  type KodaInbox,
} from '../../src/contexts/clients/koda/koda-inbox.client.js';
import type { KodaWhatsappConfig } from '../../src/contexts/clients/koda/koda.config.js';
import {
  MetaError,
  WHATSAPP_API,
  type WhatsappApi,
} from '../../src/contexts/clients/koda/meta-whatsapp.client.js';
import {
  accessToken,
  type ClientsTestContext,
  createClientsApp,
  insertAuthUser,
  makePlatformAdmin,
  resetClientsDb,
} from '../support/clients.js';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

class FakeMeta implements WhatsappApi {
  sent: Json[] = [];
  failNext: MetaError | null = null;
  send(_c: KodaWhatsappConfig, cuerpo: Json) {
    if (this.failNext) {
      const e = this.failNext;
      this.failNext = null;
      return Promise.reject(e);
    }
    this.sent.push(cuerpo);
    return Promise.resolve(`wamid.TEST${this.sent.length}`);
  }
  graph() {
    return Promise.resolve({ ok: true, data: { data: [] } });
  }
  download() {
    return Promise.resolve({
      ok: true,
      status: 200,
      bytes: Buffer.from('x'),
      contentType: 'image/jpeg',
    });
  }
}

class FakeInbox implements KodaInbox {
  calls: Json[] = [];
  call(body: Json) {
    this.calls.push(body);
    return Promise.resolve({ ok: true });
  }
}

const SECRET = 'test-koda-bridge-secret';

/** Puente KODA: kodaIntake, kodaWhatsApp y el panel del Super Admin. */
describe('Clients · puente KODA (e2e)', () => {
  let ctx: ClientsTestContext;
  const meta = new FakeMeta();
  const inbox = new FakeInbox();

  beforeAll(async () => {
    ctx = await createClientsApp((b) =>
      b
        .overrideProvider(WHATSAPP_API)
        .useValue(meta)
        .overrideProvider(KODA_INBOX)
        .useValue(inbox),
    );
  });
  afterAll(() => ctx.app.close());

  beforeEach(async () => {
    await resetClientsDb(ctx.db);
    meta.sent = [];
    inbox.calls = [];
    await ctx.db.kodaRubroPlantilla.create({
      data: { rubro: 'belleza', theme: 'barber' },
    });
    await ctx.db.kodaRecursosNicho.create({
      data: {
        clave: 'barberia',
        theme: 'barber',
        pack: {
          logo: { etiqueta: 'BARBER', fondo: '#111111', acento: '#c9a227' },
          copy: {
            jobTitle: 'Barbería en {{ciudad}}',
            aboutMe: 'Somos {{nombre}}.',
          },
          perfil: {
            backgroundColor: '#0b0b0b',
            buttonColor: '#333333',
            textColor: '#222222',
          },
          tablas: [
            {
              tabla: 'barber_staff',
              propietario: 'barber_id',
              filas: [
                { id: 's1', name: 'Barbero de {{nombre}}', is_active: true },
              ],
            },
          ],
        },
      },
    });
  });

  const intake = (body: Json, secret = SECRET) =>
    ctx
      .http()
      .post('/clients/functions/kodaIntake')
      .set('x-koda-secret', secret)
      .send({ v: 1, ...body });
  const wa = (body: Json) =>
    ctx
      .http()
      .post('/clients/functions/kodaWhatsApp')
      .set('x-koda-secret', SECRET)
      .send({ v: 1, ...body });
  const negocio = (extra: Json = {}) => ({
    nombre: 'Barbería Don Pepe',
    whatsapp: '+593991234567',
    rubro: 'belleza',
    categoria: 'barber_shop',
    ciudad: 'Quito',
    direccion: 'Av. Amazonas 123',
    instagram: '@donpepe',
    rating: 4.8,
    reviews_count: 120,
    ...extra,
  });
  const upsert = (envio = randomUUID(), n: Json = negocio()) =>
    intake({
      action: 'upsert',
      koda: { envio_id: envio, prospect_id: randomUUID() },
      negocio: n,
    });

  it('autentica con el secreto compartido y exige la versión del contrato', async () => {
    expect((await intake({ action: 'status' }, 'otro')).status).toBe(401);
    const v = await ctx
      .http()
      .post('/clients/functions/kodaIntake')
      .set('x-koda-secret', SECRET)
      .send({ v: 2 });
    expect(v.status).toBe(400);
    expect(v.body.error).toBe(
      'Versión de contrato no soportada (se espera 1).',
    );
    expect(
      (await upsert(randomUUID(), negocio({ whatsapp: '0991234567' }))).body
        .error,
    ).toMatch(/celular de Ecuador/);
  });

  it('upsert: borrador inactivo ULTRA con relleno del banco, idempotente y sin duplicar celulares', async () => {
    const envio = randomUUID();
    const res = await upsert(envio).expect(200);
    expect(res.body).toMatchObject({
      ok: true,
      estado: 'borrador',
      username: 'barberia-don-pepe',
      theme: 'barber',
      clave: 'barberia',
    });
    expect(res.body.relleno_ok).toBe(false); // al banco de prueba le faltan portada, galería…

    const uid = res.body.profile_id;
    const user = await ctx.db.authUser.findUniqueOrThrow({
      where: { id: uid },
    });
    expect(user.email).toBe('barberia-don-pepe@connexoapp.com');
    expect(user.email_confirmed_at).not.toBeNull();
    const profile = await ctx.db.profile.findUniqueOrThrow({
      where: { id: uid },
    });
    expect(profile).toMatchObject({
      plan: 'ultra',
      theme: 'barber',
      is_active: false,
      displayName: 'Barbería Don Pepe',
      whatsapp: '0991234567',
      jobTitle: 'Barbería en Quito',
      aboutMe: 'Somos Barbería Don Pepe.',
      location: 'Av. Amazonas 123',
    });
    expect(profile.bio).toBe('⭐ 4.8 en Google (120 reseñas)');
    expect(profile.textColor).not.toBe('#222222'); // la paleta se corrige por contraste
    expect(profile.profilePhotoURL).toMatch(/^data:image\/svg\+xml/);
    expect(
      await ctx.db.barberStaff.findMany({ where: { barber_id: uid } }),
    ).toEqual([
      expect.objectContaining({
        name: 'Barbero de Barbería Don Pepe',
        is_active: true,
      }),
    ]);
    const links = await ctx.db.link.findMany({
      where: { userId: uid },
      orderBy: { order: 'asc' },
    });
    expect(links.map((l) => l.title)).toEqual([
      'Escríbenos por WhatsApp',
      'Síguenos en Instagram',
    ]);

    expect((await upsert(envio)).body.profile_id).toBe(uid);
    expect(await ctx.db.authUser.count()).toBe(1);

    const dup = await upsert(
      randomUUID(),
      negocio({ nombre: 'Otra Barbería' }),
    );
    expect(dup.body).toMatchObject({ estado: 'descartado', profile_id: null });
    expect(dup.body.detalle).toMatch(
      /^Duplicado: ese celular ya está en Connexo como «Barbería Don Pepe»/,
    );

    const sin = await upsert(
      randomUUID(),
      negocio({
        rubro: 'mineria',
        categoria: 'mine',
        whatsapp: '+593990000000',
      }),
    );
    expect(sin.body).toMatchObject({
      estado: 'sin_plantilla',
      detalle: 'El rubro «mineria» todavía no tiene plantilla en Connexo.',
    });

    const status = await intake({
      action: 'status',
      items: [{ envio_id: envio }],
    }).expect(200);
    expect(status.body.items[0]).toMatchObject({
      envio_id: envio,
      estado: 'borrador',
      relleno_resumen: { paquete: 'barberia', enlaces: 2 },
    });
  });

  it('estado_set exige un perfil completo (salvo forzar) y el WhatsApp acepta, entrega credenciales y respeta bajas', async () => {
    const envio = randomUUID();
    await upsert(envio).expect(200);
    const bloqueado = await intake({
      action: 'estado_set',
      envio_id: envio,
      estado: 'aprobado',
    });
    expect(bloqueado.status).toBe(409);
    expect(bloqueado.body.error).toMatch(
      /^No se puede aprobar: al perfil le falta portada/,
    );
    expect(
      (
        await intake({
          action: 'estado_set',
          envio_id: envio,
          estado: 'aprobado',
          forzar: true,
        })
      ).body.estado,
    ).toBe('aprobado');

    const cupo = await wa({ action: 'cupo' }).expect(200);
    expect(cupo.body).toEqual({
      ok: true,
      limite: 50,
      usados: 0,
      disponibles: 50,
      configurado: true,
    });

    const sent = await wa({ action: 'enviar', envio_ids: [envio] }).expect(200);
    expect(sent.body).toMatchObject({
      ok: true,
      enviados: 1,
      cupo: { usados: 1 },
    });
    const tpl = meta.sent[0];
    expect(tpl).toMatchObject({
      to: '593991234567',
      type: 'template',
      template: { name: 'saludo_inicial_connexo' },
    });
    expect(tpl.template.components[1].parameters[0].text).toBe(
      'Barbería Don Pepe',
    );
    expect(inbox.calls).toEqual([
      expect.objectContaining({ action: 'saludos' }),
    ]);
    const fila = await ctx.db.kodaProspecto.findFirstOrThrow({
      where: { koda_envio_id: envio },
    });
    expect(fila).toMatchObject({
      estado: 'wa_enviado',
      wa_message_id: 'wamid.TEST1',
      wa_intentos: 1,
    });
    expect(
      (await wa({ action: 'enviar', envio_ids: [envio] })).body.resultados[0]
        .resultado,
    ).toBe('omitido');

    const boton = (payload: string) => ({
      action: 'webhook',
      payload: {
        entry: [
          {
            changes: [
              {
                value: {
                  metadata: { phone_number_id: '1234567890' },
                  messages: [
                    {
                      id: 'wamid.IN1',
                      from: '593991234567',
                      type: 'button',
                      button: { payload },
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
    });
    const yes = await wa(boton(`koda:si:${fila.wa_token}`)).expect(200);
    expect(yes.body.hechos).toEqual([`aceptó ${fila.id}`]);
    expect(
      await ctx.db.profile.findUniqueOrThrow({ where: { id: fila.user_id! } }),
    ).toMatchObject({ is_active: true });
    expect(
      await ctx.db.subscription.findUniqueOrThrow({
        where: { user_id: fila.user_id! },
      }),
    ).toMatchObject({
      account_status: 'trial',
      source_campaign: 'koda',
    });
    const credenciales = String(meta.sent.at(-1)?.text?.body);
    expect(credenciales).toContain(
      'https://www.connexoapp.com/barberia-don-pepe',
    );
    const clave = /Clave temporal: (\S+)/.exec(credenciales)?.[1] ?? '';
    await ctx
      .http()
      .post('/clients/auth/token')
      .send({ email: 'barberia-don-pepe@connexoapp.com', password: clave })
      .expect(200);

    // Un segundo toque no vuelve a entregar credenciales.
    const again = await wa(boton(`koda:si:${fila.wa_token}`)).expect(200);
    expect(again.body.hechos).toEqual([]);

    const stop = {
      action: 'webhook',
      payload: {
        entry: [
          {
            changes: [
              {
                value: {
                  messages: [
                    {
                      id: 'x',
                      from: '593991234567',
                      type: 'text',
                      text: { body: 'STOP' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
    };
    expect((await wa(stop)).body.hechos).toEqual([`baja ${fila.id}`]);
    expect(
      await ctx.db.kodaProspecto.findUniqueOrThrow({ where: { id: fila.id } }),
    ).toMatchObject({ opt_out: true, wa_respuesta: 'baja' });
  });

  it('fallo de Meta revierte a aprobado; ciclo vence invitaciones viejas', async () => {
    const envio = randomUUID();
    await upsert(envio).expect(200);
    await intake({
      action: 'estado_set',
      envio_id: envio,
      estado: 'aprobado',
      forzar: true,
    });
    meta.failNext = new MetaError(
      'El token de WhatsApp venció o es inválido (WHATSAPP_TOKEN).',
      190,
      true,
    );
    const res = await wa({ action: 'enviar', envio_ids: [envio] }).expect(200);
    expect(res.body.resultados[0]).toMatchObject({
      resultado: 'error',
      motivo: expect.stringMatching(/token/),
    });
    const fila = await ctx.db.kodaProspecto.findFirstOrThrow({
      where: { koda_envio_id: envio },
    });
    expect(fila).toMatchObject({ estado: 'aprobado', wa_enviado_at: null });

    await ctx.db.kodaProspecto.update({
      where: { id: fila.id },
      data: {
        estado: 'wa_enviado',
        wa_enviado_at: new Date(Date.now() - 8 * 86_400_000),
      },
    });
    const ciclo = await wa({ action: 'ciclo' }).expect(200);
    expect(ciclo.body).toMatchObject({
      ok: true,
      purga_activa: false,
      resumen: { invitaciones_vencidas: 1 },
    });
    expect(
      (await ctx.db.kodaProspecto.findUniqueOrThrow({ where: { id: fila.id } }))
        .estado,
    ).toBe('vencido');
  });

  it('panel del Super Admin: lista, cuenta y transiciones con los mensajes de las RPC', async () => {
    const envio = randomUUID();
    const { body } = await upsert(envio).expect(200);
    const adminId = await insertAuthUser(ctx.db, { email: 'admin@connexo.ec' });
    await makePlatformAdmin(ctx.db, adminId);
    const t = await accessToken(ctx, 'admin@connexo.ec');
    const as = { Authorization: `Bearer ${t}` };
    const fila = await ctx.db.kodaProspecto.findFirstOrThrow({
      where: { koda_envio_id: envio },
    });

    expect(
      (
        await ctx
          .http()
          .get('/clients/admin/koda/prospectos')
          .set(as)
          .expect(200)
      ).body,
    ).toHaveLength(1);
    expect(
      (
        await ctx
          .http()
          .get('/clients/admin/koda/prospectos/count')
          .query({ estado: 'borrador' })
          .set(as)
      ).body,
    ).toEqual({ count: 1 });
    const bad = await ctx
      .http()
      .post(`/clients/admin/koda/prospectos/${fila.id}/estado`)
      .set(as)
      .send({ estado: 'aceptado' });
    expect(bad.status).toBe(400);
    expect(bad.body.message).toBe(
      'No se puede pasar de «borrador» a «aceptado»',
    );
    const okRes = await ctx
      .http()
      .post(`/clients/admin/koda/prospectos/${fila.id}/estado`)
      .set(as)
      .send({ estado: 'aprobado' })
      .expect(200);
    expect(okRes.body).toMatchObject({
      estado: 'aprobado',
      revisado_por: adminId,
    });
    const nota = await ctx
      .http()
      .post(`/clients/admin/koda/prospectos/${fila.id}/nota`)
      .set(as)
      .send({ nota: '  llamar  ' })
      .expect(200);
    expect(nota.body.nota_admin).toBe('llamar');

    const owner = await accessToken(
      ctx,
      'barberia-don-pepe@connexoapp.com',
    ).catch(() => null);
    expect(owner).toBeNull(); // la clave del borrador no la conoce nadie
    expect(body.profile_id).toBe(fila.user_id);
  });
});
