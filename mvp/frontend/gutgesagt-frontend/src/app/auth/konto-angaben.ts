import { kennungHash } from '../admin/content-moderation/kennung';
import { UserInfo } from './auth.service';
import { ORGANISATION } from '../shared/organisation';

/**
 * Mit welchem Konto jemand angemeldet ist, für das Konto-Menü und die
 * Datenschutz-Einstellungen (Maintainer 13.12.2026: „am Handy mit einem anderen Account
 * eingeloggt als am PC?“). Alles kommt aus /api/user-info, also aus dem Anmelde-Cookie;
 * gespeichert wird dafür nichts.
 */
export interface KontoAngaben {
  name: string | null;
  mail: string | null;
  /** Die volle Kennung (Glossar), für den Tooltip. */
  kennung: string;
  /** Die acht Zeichen, die auch die Moderation zu diesem Konto zeigt (`kurzeKennung`). */
  kennungKurz: string;
  /** Direktanmeldung (Beta-Zugang, nur im Dev-Stack): kein Konto beim Anmeldedienst. */
  direktanmeldung: boolean;
  /**
   * Wie diese Sitzung angemeldet wurde, etwa „über die Netzbegrünung“; null, wenn das nicht
   * sicher erkennbar ist (Passwort, Einladung, unbekannter Identity Provider, kein Mapper).
   */
  anmeldeweg: string | null;
}

/**
 * Claim mit dem Alias des Identity Providers dieser Sitzung: Der Realm schreibt die
 * Sitzungsnotiz `identity_provider`, die Keycloak bei jeder Anmeldung über einen Identity
 * Provider setzt, mit einem Mapper „User Session Note“ ins ID-Token (docs/KEYCLOAK_REALM.md).
 * Bei Anmeldung mit Passwort fehlt die Notiz und damit der Claim; ohne Mapper fehlt er immer.
 * Deshalb sagt sein Fehlen nichts, und die App zeigt dann keinen Anmeldeweg.
 */
const IDENTITY_PROVIDER_CLAIM = 'identity_provider';

/**
 * Lesbare Namen je Alias des Identity Providers im Realm (wie AuthController.IdpAliasNetzbegruenung
 * und `identityProviders[].alias` in docs/keycloak/gutgesagt-realm.json). Ein unbekannter Alias
 * zeigt nichts; ein weiterer Identity Provider bekommt hier seine Zeile.
 */
const ANMELDEWEGE: Readonly<Record<string, string>> = {
  netzbegruenung: `über die ${ORGANISATION.name}`,
};

function anmeldewegAus(alias: string | undefined): string | null {
  return alias && Object.hasOwn(ANMELDEWEGE, alias) ? ANMELDEWEGE[alias] : null;
}

/**
 * Die Mail-Adresse im Cookie: Der BFF übersetzt `email` aus Keycloak in den langen
 * Claim-Typ (MapInboundClaims), die Direktanmeldung setzt ihn selbst
 * (AuthController.LoginManaged). Dieselbe Reihenfolge wie IdentityHeaderTransform.
 */
const MAIL_CLAIMS = ['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress', 'email'];

/** Claim und Wert der Direktanmeldung (AuthController.AuthMethodClaim/AuthMethodManaged). */
const ANMELDEWEG_CLAIM = 'auth_method';
const DIREKTANMELDUNG = 'managed';

export function kontoAngaben(info: UserInfo | null | undefined): KontoAngaben | null {
  if (!info?.isAuthenticated || !info.userId) {
    return null;
  }
  const claims = info.claims ?? {};
  const mail = MAIL_CLAIMS.map((typ) => claims[typ]?.trim()).find((wert) => !!wert) ?? null;
  const kennung = info.userId;
  return {
    name: info.userName?.trim() || null,
    mail,
    kennung,
    kennungKurz: kennung.length <= 12 ? kennung : kennungHash(kennung),
    direktanmeldung: claims[ANMELDEWEG_CLAIM] === DIREKTANMELDUNG,
    anmeldeweg: anmeldewegAus(claims[IDENTITY_PROVIDER_CLAIM]),
  };
}

/**
 * Claims mit dem Vornamen: `given_name` aus dem Scope profile, vom BFF in den langen Claim-Typ
 * übersetzt (MapInboundClaims), sonst der kurze Name. Danach `name` (Direktanmeldung:
 * DisplayName aus managed-users.json), zuletzt `userName`.
 */
const VORNAME_CLAIMS = ['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/givenname', 'given_name', 'name'];

/**
 * Der Vorname für den Kopf am PC (Maintainer 13.12.2026: „Vorname am PC“): das erste Wort aus
 * `given_name`, sonst aus `name`, sonst aus `userName`. Nie eine Adresse: Steht ein „@“ darin
 * (bei Keycloak kann `userName` der Login-Name sein, also die Mail-Adresse), gilt die Quelle
 * als leer. Ohne Namen null, dann steht im Kopf nur das Profilbild.
 */
export function vornameAus(info: UserInfo | null | undefined): string | null {
  if (!info?.isAuthenticated) {
    return null;
  }
  const claims = info.claims ?? {};
  const quellen = [...VORNAME_CLAIMS.map((typ) => claims[typ]), info.userName];
  for (const quelle of quellen) {
    const wort = quelle?.trim().split(/\s+/)[0];
    if (wort && !quelle!.includes('@')) {
      return wort;
    }
  }
  return null;
}

/** Der meta-Tag in index.html, den replace-env.sh aus KEYCLOAK_AUTHORITY füllt. */
export const ANMELDEDIENST_META = 'gutgesagt-keycloak-authority';

/**
 * Die Kontoverwaltung des Anmeldedienstes (Keycloak Account Console des Realms,
 * `<Authority>/account`): Passwort, angemeldete Geräte und, sobald der Realm die Pflichtaktion
 * „Update Email“ aktiviert, die Mail-Adresse mit Bestätigung (docs/KEYCLOAK_REALM.md). Die Authority
 * ist derselbe Wert wie `Keycloak__Authority` im BFF; replace-env.sh setzt sie beim
 * Containerstart in index.html ein (leer bei KONTO_VERWALTEN=false). Ohne Wert (leer, nicht ersetzt, kein https) oder bei
 * der Direktanmeldung: `null`, dann zeigt die App keinen Link.
 */
export function kontoVerwaltenUrl(seite: Document, angaben: KontoAngaben | null): string | null {
  if (!angaben || angaben.direktanmeldung) {
    return null;
  }
  const authority = seite.querySelector<HTMLMetaElement>(`meta[name="${ANMELDEDIENST_META}"]`)?.content?.trim();
  if (!authority || !/^https:\/\/[^\s"'<>]+$/.test(authority)) {
    return null;
  }
  return `${authority.replace(/\/+$/, '')}/account`;
}
