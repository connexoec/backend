import {
  CATALOG_VISION_GATEWAY,
  type CatalogVisionGateway,
} from '../../src/contexts/clients/integrations/catalog-vision.gateway.js';
import {
  PAYPHONE_GATEWAY,
  type PayphoneGateway,
  type PayphonePrepareRequest,
  type PayphonePrepareResult,
} from '../../src/contexts/clients/integrations/payphone.gateway.js';
import {
  type ClientsTestContext,
  createClientsApp,
  insertAuthUser,
  resetClientsDb,
} from '../support/clients.js';

class FakePayphone implements PayphoneGateway {
  calls: { token: string; payload: PayphonePrepareRequest }[] = [];
  next: PayphonePrepareResult = {
    ok: true,
    data: { payWithCard: 'https://pay.example/abc', paymentId: 77 },
  };
  prepare(token: string, payload: PayphonePrepareRequest) {
    this.calls.push({ token, payload });
    return Promise.resolve(this.next);
  }
}

class FakeVision implements CatalogVisionGateway {
  answer = '';
  generate() {
    return Promise.resolve(this.answer);
  }
}

/** payphone-process y extractCatalog (antes Edge Functions). */
describe('Clients · integraciones (e2e)', () => {
  let ctx: ClientsTestContext;
  const payphone = new FakePayphone();
  const vision = new FakeVision();
  let pid: string;

  beforeAll(async () => {
    ctx = await createClientsApp((b) =>
      b
        .overrideProvider(PAYPHONE_GATEWAY)
        .useValue(payphone)
        .overrideProvider(CATALOG_VISION_GATEWAY)
        .useValue(vision),
    );
  });
  afterAll(() => ctx.app.close());

  beforeEach(async () => {
    await resetClientsDb(ctx.db);
    payphone.calls = [];
    pid = await insertAuthUser(ctx.db, { email: 'gym@x.ec' });
  });

  const charge = (body: object, status: number) =>
    ctx
      .http()
      .post('/clients/functions/payphone-process')
      .set('Origin', 'https://app.example')
      .send(body)
      .expect(status);

  it('payphone-process: valida, usa el secreto del negocio y arma el cobro en centavos', async () => {
    expect((await charge({}, 400)).body).toEqual({
      error: 'Falta profile_id.',
    });
    expect((await charge({ profile_id: pid, amount: 0 }, 400)).body).toEqual({
      error: 'El monto no es válido.',
    });
    expect((await charge({ profile_id: pid, amount: 10 }, 400)).body).toEqual({
      error: 'PayPhone no está habilitado para este negocio.',
    });

    await ctx.db.profile.update({
      where: { id: pid },
      data: {
        displayName: 'Gym Sol',
        payment_gateways: { payphone: { enabled: true } },
      },
    });
    expect((await charge({ profile_id: pid, amount: 10 }, 400)).body).toEqual({
      error: 'El negocio no ha terminado de configurar PayPhone.',
    });
    await ctx.db.barberPaymentSecret.create({
      data: {
        profile_id: pid,
        payphone_token: 'tok',
        payphone_client_id: 'store',
      },
    });

    const ok = await charge(
      { profile_id: pid, amount: 12.345, customer: { email: 'a@x.ec' } },
      200,
    );
    expect(ok.body).toMatchObject({
      payUrl: 'https://pay.example/abc',
      paymentId: 77,
    });
    expect(ok.body.orderId).toBe(ok.body.clientTransactionId);
    expect(payphone.calls[0]).toMatchObject({
      token: 'tok',
      payload: {
        amount: 1235,
        amountWithoutTax: 1235,
        storeId: 'store',
        reference: 'Pago Gym Sol',
        responseUrl: 'https://app.example',
        email: 'a@x.ec',
      },
    });

    payphone.next = {
      ok: false,
      status: 401,
      data: { message: 'secreto del comercio' },
    };
    expect((await charge({ profile_id: pid, amount: 5 }, 502)).body).toEqual({
      error: 'La pasarela rechazó el cobro. Intenta con otro método.',
    });
  });

  it('extractCatalog: limpia productos y recuadros; los errores responden 200 con lista vacía', async () => {
    const none = await ctx
      .http()
      .post('/clients/functions/extractCatalog')
      .send({})
      .expect(200);
    expect(none.body).toEqual({
      error: 'No se recibió ninguna imagen para analizar.',
      products: [],
    });

    vision.answer =
      'Aquí está: {"products":[{"name":" Café ","price":2.5,"imageIndex":9,"box":[10,10,500,400]},' +
      '{"name":"","price":"1"},{"name":"Té","box":[5,5,6,6]}]}';
    const res = await ctx
      .http()
      .post('/clients/functions/extractCatalog')
      .send({ images: [{ data: 'aGVsbG8=', mediaType: 'image/heic' }] })
      .expect(200);
    expect(res.body).toEqual({
      products: [
        {
          name: 'Café',
          category: '',
          price: '2.5',
          description: '',
          imageIndex: 0,
          box: [10, 10, 500, 400],
        },
        {
          name: 'Té',
          category: '',
          price: '',
          description: '',
          imageIndex: 0,
          box: null,
        },
      ],
    });
  });
});
