import { environment } from '../../environments/environment';
import { rueckkehrzielMerken } from './rueckkehrziel';
import { zuletztGenutztEntfernen } from '../shared/zuletzt-genutzt-merker';
import { wegmarkenGeraetEntfernen } from '../shared/wegmarken-geraet/wegmarken-geraet';

/**
 * Anmeldeweg über den Realm: `netzbegruenung` springt über dessen Anmeldeseite gleich zur
 * Netzbegrünung (der BFF schickt dann `kc_idp_hint` mit); ohne Weg zeigt Keycloak die Seite
 * mit E-Mail und Passwort für Einladungskonten und dem Knopf zur Netzbegrünung.
 */
export type KeycloakWeg = 'netzbegruenung';

/**
 * Zur Anmeldung über den Realm (Keycloak), danach zurück auf `ziel`. Aus der Login-Auswahl
 * und dem Einlösen einer Einladung.
 *
 * Das Ziel geht zweimal mit: im sessionStorage und als Parameter, denn der BFF schickt den
 * Browser nach der Anmeldung direkt dorthin, und das hängt nicht davon ab, dass der
 * sessionStorage den Umweg über Keycloak übersteht.
 */
export function keycloakAnmelden(
  ziel: string,
  fenster: Pick<Window, 'location'> = window,
  weg: KeycloakWeg | null = null,
): void {
  rueckkehrzielMerken(ziel);
  // Vor der neuen Anmeldung: „Zuletzt von dir genutzt“ einer früheren gilt nicht (Jura 28.11.).
  zuletztGenutztEntfernen();
  // Beim Anmelden: Die Wegmarken auf dem Gerät erbt kein anderes Konto (Jura 28.11.).
  wegmarkenGeraetEntfernen();
  const wegParameter = weg ? `weg=${weg}&` : '';
  fenster.location.href = `${environment.baseUrl}/api/auth/login/keycloak?${wegParameter}returnUrl=${encodeURIComponent(ziel)}`;
}
