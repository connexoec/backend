import { confirmSignupEmail, resetPasswordEmail } from './email-templates.js';

describe('email-templates (plantillas de Supabase Auth)', () => {
  it('Confirm sign up: reemplaza Email, ConfirmationURL y SiteURL', () => {
    const { subject, html } = confirmSignupEmail({
      email: 'ana@negocio.ec',
      confirmationUrl: 'https://app.connexo.ec/#signup_token=abc&type=signup',
      siteUrl: 'https://app.connexo.ec',
    });
    expect(subject).toBe('Confirm Your Signup');
    expect(html).toContain(
      '<span style="color:#b0958a;">Email: </span>ana@negocio.ec',
    );
    expect(html).toContain(
      'href="https://app.connexo.ec/#signup_token=abc&amp;type=signup"',
    );
    expect(html).toContain('© https://app.connexo.ec — Connexo Ecuador');
    expect(html).toContain('Tu perfil digital Connexo está listo ✅');
    expect(html).not.toMatch(/\{\{ \./);
  });

  it('escapa el HTML de las variables', () => {
    const { html } = confirmSignupEmail({
      email: '<script>@x.ec',
      confirmationUrl: 'https://x',
      siteUrl: 'https://x',
    });
    expect(html).toContain('&lt;script&gt;@x.ec');
    expect(html).not.toContain('<script>@x.ec');
  });

  it('Reset password', () => {
    const { subject, html } = resetPasswordEmail({
      confirmationUrl: 'https://x/#t=1',
    });
    expect(subject).toBe('Reset Your Password');
    expect(html).toContain('<h2>Reset your password</h2>');
    expect(html).toContain('<a href="https://x/#t=1">Reset password</a>');
  });
});
