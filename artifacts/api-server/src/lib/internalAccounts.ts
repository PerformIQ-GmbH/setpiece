// Eigene Konten und Testkonten, die Kennzahlen verfälschen würden: Plattform-Admins, Adressen oder
// ganze Domains («@firma.ch») aus PLATFORM_INTERNAL_EMAILS und die für Tests reservierten Domains.
// Ein Team gilt als intern, wenn sein Besitzer intern ist.
import { sql, type SQL } from "drizzle-orm";
import { adminEmails } from "./platformAdmin";

const TEST_DOMAINS = "(^|\\.)(test|invalid|example|localhost|example\\.(com|net|org)|resend\\.dev)$";

/** SQL-Bedingung für eine Zeile aus `users`; `alias` ist ein fester Tabellenalias aus dem Code. */
export function internalUser(alias: "u" | "users"): SQL {
  const email = sql.raw(`lower(${alias}.email)`);
  const domain = sql.raw(`split_part(lower(${alias}.email), '@', 2)`);
  const entries = [...adminEmails(), ...adminEmails(process.env.PLATFORM_INTERNAL_EMAILS)];
  const matches = entries.map((entry) => entry.startsWith("@") ? sql`${domain} = ${entry.slice(1)}` : sql`${email} = ${entry}`);
  return sql`COALESCE(${sql.join([sql`${domain} ~ ${TEST_DOMAINS}`, ...matches], sql` OR `)}, false)`;
}

/** SQL-Bedingung: Die Team-ID gehört zu einem Team ausserhalb der eigenen Konten. */
export function externalTeam(column: "team_id" | "t.id" | "p.team_id" | "a.team_id"): SQL {
  return sql`${sql.raw(column)} IN (SELECT et.id FROM teams et JOIN users u ON u.id = et.owner_id WHERE NOT ${internalUser("u")})`;
}
