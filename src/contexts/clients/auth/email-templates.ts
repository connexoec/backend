/**
 * Plantillas de correo de Supabase Auth del proyecto clients (Authentication →
 * Email Templates), copiadas literalmente. Solo cambia la sintaxis de las
 * variables: {{ .Email }}, {{ .ConfirmationURL }} y {{ .SiteURL }}.
 */

export interface RenderedEmail {
  subject: string;
  html: string;
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

function render(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{ \.(\w+) \}\}/g, (match, name: string) =>
    name in vars ? escapeHtml(vars[name]) : match,
  );
}

const CONFIRM_SIGNUP = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Bienvenido a Connexo</title>
</head>
<body style="margin:0;padding:0;background-color:#0a0a0a;font-family:'Helvetica Neue',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#0a0a0a;padding:40px 20px;">
    <tr>
      <td align="center">
        <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;">

          <!-- Logo / Header -->
          <tr>
            <td align="center" style="padding-bottom:32px;">
              <div style="display:inline-block;background:#ff6600;color:#ffffff;font-size:22px;font-weight:900;letter-spacing:2px;padding:12px 28px;border-radius:12px;font-style:italic;text-transform:uppercase;">
                CONNEXO
              </div>
              <div style="color:#ff6600;font-size:11px;font-weight:700;letter-spacing:3px;text-transform:uppercase;margin-top:8px;">
                ECUADOR
              </div>
            </td>
          </tr>

          <!-- Card principal -->
          <tr>
            <td style="background:#161616;border:1px solid #2a1a0a;border-radius:20px;padding:40px 36px;">

              <!-- Saludo -->
              <p style="margin:0 0 8px;color:#ff6600;font-size:12px;font-weight:800;letter-spacing:3px;text-transform:uppercase;">
                ¡Bienvenido/a!
              </p>
              <h1 style="margin:0 0 20px;color:#ffefe5;font-size:26px;font-weight:900;line-height:1.3;">
                Tu perfil digital Connexo está listo ✅
              </h1>
              <p style="margin:0 0 28px;color:#b0958a;font-size:15px;line-height:1.7;">
                Tu cuenta ha sido creada y está lista para usar. Ya puedes acceder al panel de administración y comenzar a personalizar tu perfil digital.
              </p>

              <!-- Datos de acceso -->
              <div style="background:#0d0d0d;border:1px solid #2a1a0a;border-radius:12px;padding:20px 24px;margin-bottom:32px;">
                <p style="margin:0 0 10px;color:#ff6600;font-size:10px;font-weight:800;letter-spacing:2px;text-transform:uppercase;">
                  Tus datos de acceso
                </p>
                <p style="margin:0;color:#ffefe5;font-size:14px;">
                  <span style="color:#b0958a;">Email: </span>{{ .Email }}
                </p>
                <p style="margin:6px 0 0;color:#b0958a;font-size:13px;">
                  La contraseña te fue compartida personalmente por el equipo Connexo.
                </p>
              </div>

              <!-- CTA -->
              <div style="text-align:center;margin-bottom:28px;">
                <a href="{{ .ConfirmationURL }}"
                   style="display:inline-block;background:#ff6600;color:#ffffff;font-size:14px;font-weight:900;letter-spacing:1px;text-transform:uppercase;text-decoration:none;padding:16px 40px;border-radius:12px;">
                  Ingresar a mi panel →
                </a>
              </div>

              <!-- Soporte -->
              <p style="margin:0;color:#b0958a;font-size:13px;text-align:center;line-height:1.6;">
                ¿Necesitas ayuda? Escríbenos por WhatsApp:<br/>
                <a href="https://wa.me/593963038666" style="color:#ff6600;text-decoration:none;font-weight:700;">
                  +593 963 038 666
                </a>
              </p>

            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align="center" style="padding-top:28px;">
              <p style="margin:0;color:#3a2a20;font-size:12px;">
                © {{ .SiteURL }} — Connexo Ecuador · Perfiles digitales profesionales
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

const RESET_PASSWORD = `<h2>Reset your password</h2>

<p>We received a request to reset your password. Follow the link below to choose a new one.</p>
<p><a href="{{ .ConfirmationURL }}">Reset password</a></p>

<p>If you didn't request this, you can safely ignore this email.</p>`;

/** "Confirm sign up": se envía al crear una cuenta (antes, supabase.auth.signUp). */
export function confirmSignupEmail(vars: {
  email: string;
  confirmationUrl: string;
  siteUrl: string;
}): RenderedEmail {
  return {
    // Asunto por defecto de Supabase para esta plantilla.
    subject: 'Confirm Your Signup',
    html: render(CONFIRM_SIGNUP, {
      Email: vars.email,
      ConfirmationURL: vars.confirmationUrl,
      SiteURL: vars.siteUrl,
    }),
  };
}

/** "Reset password": supabase.auth.resetPasswordForEmail. */
export function resetPasswordEmail(vars: {
  confirmationUrl: string;
}): RenderedEmail {
  return {
    subject: 'Reset Your Password',
    html: render(RESET_PASSWORD, { ConfirmationURL: vars.confirmationUrl }),
  };
}
