import { keycloakAnmelden } from './keycloak-anmeldung';
import { ZULETZT_GENUTZT_SCHLUESSEL } from '../shared/zuletzt-genutzt-merker';

describe('keycloakAnmelden', () => {
  afterEach(() => localStorage.removeItem(ZULETZT_GENUTZT_SCHLUESSEL));

  it('loescht vor der neuen Anmeldung „Zuletzt von dir genutzt“ (Jura 28.11.)', () => {
    localStorage.setItem(ZULETZT_GENUTZT_SCHLUESSEL, '[{"id":"b-1","tag":"2026-11-28"}]');
    const fenster = { location: { href: '' } } as unknown as Pick<Window, 'location'>;

    keycloakAnmelden('/contributions', fenster);

    expect(localStorage.getItem(ZULETZT_GENUTZT_SCHLUESSEL)).toBeNull();
    expect(fenster.location.href).toContain('/api/auth/login/keycloak?returnUrl=%2Fcontributions');
  });
});
