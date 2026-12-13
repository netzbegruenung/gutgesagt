import { UserInfo } from './auth.service';
import { ANMELDEDIENST_META, kontoAngaben, kontoVerwaltenUrl, vornameAus } from './konto-angaben';
import { kurzeKennung } from '../admin/content-moderation/kennung';

const MAIL = 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress';
const KENNUNG = '0f8e3c52-5a7b-4d1e-9c2a-123456789abc';

function info(claims: Record<string, string> | null, teil: Partial<UserInfo> = {}): UserInfo {
  return { isAuthenticated: true, userId: KENNUNG, userName: 'Anna Beispiel', claims, ...teil };
}

function seiteMit(authority: string | null): Document {
  const seite = document.implementation.createHTMLDocument('t');
  if (authority !== null) {
    const meta = seite.createElement('meta');
    meta.name = ANMELDEDIENST_META;
    meta.content = authority;
    seite.head.appendChild(meta);
  }
  return seite;
}

describe('kontoAngaben', () => {
  it('liest Name, Mail aus dem Claim des BFF und die Kennung wie die Moderation', () => {
    const a = kontoAngaben(info({ [MAIL]: 'anna@example.org' }))!;
    expect(a.name).toBe('Anna Beispiel');
    expect(a.mail).toBe('anna@example.org');
    expect(a.kennung).toBe(KENNUNG);
    expect(`Person ${a.kennungKurz}`).toBe(kurzeKennung(KENNUNG));
    expect(a.direktanmeldung).toBeFalse();
  });

  it('nimmt auch den kurzen Claim email', () => {
    expect(kontoAngaben(info({ email: 'anna@example.org' }))!.mail).toBe('anna@example.org');
  });

  it('ohne Mail-Claim: keine Mail, aber Name und Kennung', () => {
    const a = kontoAngaben(info(null))!;
    expect(a.mail).toBeNull();
    expect(a.kennungKurz.length).toBe(8);
  });

  it('kurze Kennungen bleiben, wie sie sind (wie kurzeKennung)', () => {
    expect(kontoAngaben(info(null, { userId: 'beta-1' }))!.kennungKurz).toBe('beta-1');
  });

  it('erkennt die Direktanmeldung am Claim auth_method', () => {
    expect(kontoAngaben(info({ auth_method: 'managed' }))!.direktanmeldung).toBeTrue();
  });

  it('zeigt den Anmeldeweg nur bei bekanntem Identity Provider im Claim', () => {
    expect(kontoAngaben(info({ identity_provider: 'netzbegruenung' }))!.anmeldeweg).toBe('über die Netzbegrünung');
    expect(kontoAngaben(info({ identity_provider: 'unbekannt' }))!.anmeldeweg).toBeNull();
    expect(kontoAngaben(info({ identity_provider: 'toString' }))!.anmeldeweg).toBeNull();
    // Passwort, Einladung oder kein Mapper: kein Claim, also nichts (nicht „mit Passwort“ raten)
    expect(kontoAngaben(info({ [MAIL]: 'anna@example.org' }))!.anmeldeweg).toBeNull();
  });

  it('Besucher und fehlende Antwort: null', () => {
    expect(kontoAngaben(null)).toBeNull();
    expect(kontoAngaben({ isAuthenticated: false, userId: null, userName: null, claims: null })).toBeNull();
  });
});

describe('kontoVerwaltenUrl', () => {
  const angaben = kontoAngaben(info({ [MAIL]: 'anna@example.org' }));

  it('baut <Authority>/account aus dem meta-Tag', () => {
    expect(kontoVerwaltenUrl(seiteMit('https://anmeldung.example.org/realms/gutgesagt'), angaben)).toBe(
      'https://anmeldung.example.org/realms/gutgesagt/account',
    );
    expect(kontoVerwaltenUrl(seiteMit('https://anmeldung.example.org/realms/gutgesagt/'), angaben)).toBe(
      'https://anmeldung.example.org/realms/gutgesagt/account',
    );
  });

  it('ohne Wert, nicht ersetzt oder ohne https: kein Link', () => {
    for (const wert of [null, '', '${KEYCLOAK_AUTHORITY}', 'http://anmeldung.example.org/realms/x', 'javascript:alert(1)']) {
      expect(kontoVerwaltenUrl(seiteMit(wert), angaben)).withContext(String(wert)).toBeNull();
    }
  });

  it('Direktanmeldung und Besucher: kein Link', () => {
    const seite = seiteMit('https://anmeldung.example.org/realms/gutgesagt');
    expect(kontoVerwaltenUrl(seite, kontoAngaben(info({ auth_method: 'managed' })))).toBeNull();
    expect(kontoVerwaltenUrl(seite, null)).toBeNull();
  });
});

describe('vornameAus: Vorname für den Kopf am PC (13.12.2026)', () => {
  const GIVEN = 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/givenname';

  it('nimmt given_name vor name und userName, nur das erste Wort', () => {
    expect(vornameAus(info({ [GIVEN]: 'Anna Lena', name: 'Kim Muster' }))).toBe('Anna');
    expect(vornameAus(info({ given_name: 'Kim' }))).toBe('Kim');
  });

  it('ohne given_name das erste Wort aus name, sonst aus userName, nur bei zwei Wörtern', () => {
    expect(vornameAus(info({ name: 'Kim Muster' }))).toBe('Kim');
    expect(vornameAus(info({}))).toBe('Anna');
    expect(vornameAus(info({ name: 'Muster' }, { userName: 'Muster' }))).toBeNull();
    expect(vornameAus(info({ given_name: 'Kim' }, { userName: 'Muster' }))).toBe('Kim');
  });

  it('übersteht Leerzeichen und lässt Doppelnamen ganz', () => {
    expect(vornameAus(info({ name: '  Kim   Muster ' }))).toBe('Kim');
    expect(vornameAus(info({ given_name: 'Anna-Lena' }))).toBe('Anna-Lena');
  });

  it('nie eine Mail-Adresse: Quelle mit „@“ zählt als leer', () => {
    expect(vornameAus(info({}, { userName: 'anna@example.org' }))).toBeNull();
    expect(vornameAus(info({ name: 'anna@example.org' }, { userName: 'Anna Beispiel' }))).toBe('Anna');
    expect(vornameAus(info({ [MAIL]: 'anna@example.org' }, { userName: null }))).toBeNull();
  });

  it('ohne Anmeldung oder ohne Namen null', () => {
    expect(vornameAus(null)).toBeNull();
    expect(vornameAus(info({}, { isAuthenticated: false }))).toBeNull();
    expect(vornameAus(info({ name: '   ' }, { userName: '' }))).toBeNull();
  });
});
