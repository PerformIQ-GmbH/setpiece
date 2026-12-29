import { Resend } from "resend";
import { logger } from "./logger";

async function getResendCredentials(): Promise<{
  apiKey: string;
  fromEmail: string;
}> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim();
  if (apiKey && fromEmail) return { apiKey, fromEmail };
  if (apiKey || fromEmail) throw new Error("Configure both RESEND_API_KEY and RESEND_FROM_EMAIL");

  const hostname = process.env.REPLIT_CONNECTORS_HOSTNAME;
  const xReplitToken = process.env.REPL_IDENTITY
    ? "repl " + process.env.REPL_IDENTITY
    : process.env.WEB_REPL_RENEWAL
      ? "depl " + process.env.WEB_REPL_RENEWAL
      : null;

  if (!xReplitToken || !hostname) {
    throw new Error("Resend integration not available");
  }

  const res = await fetch(
    "https://" +
      hostname +
      "/api/v2/connection?include_secrets=true&connector_names=resend",
    {
      headers: {
        Accept: "application/json",
        "X-Replit-Token": xReplitToken,
      },
    },
  );

  const data = (await res.json()) as { items?: Array<{ settings?: { api_key?: string; from_email?: string } }> };
  const connection = data.items?.[0];

  if (!connection?.settings?.api_key) {
    throw new Error("Resend not connected");
  }

  return {
    apiKey: connection.settings.api_key,
    fromEmail: connection.settings.from_email || "noreply@resend.dev",
  };
}

async function getResendClient(): Promise<{
  client: Resend;
  fromEmail: string;
}> {
  const creds = await getResendCredentials();
  return {
    client: new Resend(creds.apiKey),
    fromEmail: creds.fromEmail,
  };
}

export type MailLang = "de" | "fr";

const VERIFY_COPY = {
  de: { subject: "Bestätige dein SETPIECE-Konto", text: "Bestätige deine E-Mail-Adresse, um loszulegen.", button: "E-Mail bestätigen", note: "Der Link ist 24 Stunden gültig. Wenn du kein Konto erstellt hast, kannst du diese E-Mail ignorieren." },
  fr: { subject: "Confirme ton compte SETPIECE", text: "Confirme ton adresse e-mail pour commencer.", button: "Confirmer l’e-mail", note: "Ce lien est valable 24 heures. Si tu n’as pas créé de compte, ignore cet e-mail." },
};
const RESET_COPY = {
  de: { subject: "Setze dein SETPIECE-Passwort zurück", text: "Tippe auf den Knopf, um ein neues Passwort zu wählen.", button: "Passwort zurücksetzen", note: "Der Link ist 1 Stunde gültig. Wenn du das nicht angefordert hast, kannst du diese E-Mail ignorieren." },
  fr: { subject: "Réinitialise ton mot de passe SETPIECE", text: "Touche le bouton pour choisir un nouveau mot de passe.", button: "Réinitialiser le mot de passe", note: "Ce lien est valable 1 heure. Si tu n’as rien demandé, ignore cet e-mail." },
};

export async function sendVerificationEmail(
  to: string,
  token: string,
  origin: string,
  lang: MailLang = "de",
): Promise<void> {
  const copy = VERIFY_COPY[lang];
  const verifyUrl = `${origin}/api/auth/verify-email?token=${token}`;

  try {
    const { client, fromEmail } = await getResendClient();
    const { error } = await client.emails.send({
      from: `SETPIECE <${fromEmail}>`,
      to,
      subject: copy.subject,
      html: `
        <div lang="${lang}" style="font-family: 'Inter', Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 40px 20px;">
          <h2 style="color: #10b981; font-size: 24px; margin-bottom: 8px;">SETPIECE</h2>
          <p style="color: #333; font-size: 16px; margin-bottom: 24px;">${copy.text}</p>
          <a href="${verifyUrl}" style="display: inline-block; background: #10b981; color: white; padding: 12px 32px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 14px;">${copy.button}</a>
          <p style="color: #888; font-size: 13px; margin-top: 24px;">${copy.note}</p>
        </div>
      `,
    });
    if (error) logger.error({ providerError: error.name }, "Resend rejected verification email");
  } catch {
    logger.error("Verification email dispatch failed");
  }
}

export async function sendPasswordResetEmail(
  to: string,
  token: string,
  origin: string,
  lang: MailLang = "de",
): Promise<void> {
  const copy = RESET_COPY[lang];
  const resetUrl = `${origin}/reset-password?token=${token}`;

  try {
    const { client, fromEmail } = await getResendClient();
    const { error } = await client.emails.send({
      from: `SETPIECE <${fromEmail}>`,
      to,
      subject: copy.subject,
      html: `
        <div lang="${lang}" style="font-family: 'Inter', Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 40px 20px;">
          <h2 style="color: #10b981; font-size: 24px; margin-bottom: 8px;">SETPIECE</h2>
          <p style="color: #333; font-size: 16px; margin-bottom: 24px;">${copy.text}</p>
          <a href="${resetUrl}" style="display: inline-block; background: #10b981; color: white; padding: 12px 32px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 14px;">${copy.button}</a>
          <p style="color: #888; font-size: 13px; margin-top: 24px;">${copy.note}</p>
        </div>
      `,
    });
    if (error) logger.error({ providerError: error.name }, "Resend rejected password reset email");
  } catch {
    logger.error("Password reset email dispatch failed");
  }
}
