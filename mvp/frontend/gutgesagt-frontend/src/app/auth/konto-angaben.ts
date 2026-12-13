import { kennungHash } from '../admin/content-moderation/kennung';
import { UserInfo } from './auth.service';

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
  };
}

/** Der meta-Tag in index.html, den replace-env.sh aus KEYCLOAK_AUTHORITY füllt. */
export const ANMELDEDIENST_META = 'gutgesagt-keycloak-authority';

/**
 * Die Kontoverwaltung des Anmeldedienstes (Keycloak Account Console des Realms,
 * `<Authority>/account`): Passwort, angemeldete Geräte, verknüpfte Anmeldung. Die Mail-Adresse
 * ändert man dort nur, wenn der Realm „Update Email“ erlaubt (sonst ist sie bei
 * `registrationEmailAsUsername` schreibgeschützt). Die Authority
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
