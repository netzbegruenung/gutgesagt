import { UmfrageService } from '../shared/umfrage/umfrage.service';
import { Signal, signal } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ViewportScroller } from '@angular/common';
import { ActivatedRoute, NavigationEnd, Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { BehaviorSubject, Subject } from 'rxjs';
import { filter } from 'rxjs/operators';
import { AuthService, UserInfo } from '../auth/auth.service';
import { environment } from '../../environments/environment';

import { abschnitt as abschnittIn, istTagesdatum, normalisiert, stand } from '../testing/rechtstext';
import {
  BLOCKIEREN_DATENSCHUTZ_URL,
  UEBUNG_WUNSCH_DATENSCHUTZ_URL,
  UEBUNG_EINREICHEN_DATENSCHUTZ_URL,
  DatenschutzComponent,
  MERKLISTE_DATENSCHUTZ_URL,
  SPICKZETTEL_DATENSCHUTZ_URL,
  UPDATE_MAIL_DATENSCHUTZ_URL, THEMEN_DATENSCHUTZ_URL } from './datenschutz.component';
import { SUCHANFRAGEN_ABSCHNITT } from '../search/search.component';
import { HOME_HINWEIS_MERKER, MEILENSTEIN_MERKER, NAV_HINWEISE_MERKER, RICHTUNG_MERKER, RUNDGANG_ANGEBOT_MERKER, WEGMARKEN_GERAET, ZULETZT_GENUTZT_MERKER } from '../shared/geraetespeicher-schalter';
import { FEIER_TON_SCHLUESSEL } from '../shared/feier/feier-ton.service';
import { FunktionenService } from '../services/funktionen.service';
import { dseDatum, dseMusterStimmen } from './dse-muster-stimmen';

/** Der Satz zu Widerrufen vor dem Einspielen: mit Platzhalter oder mit Datum („1. Dezember 2026“). */
const WIDERRUF_VOR_DEM_EINSPIELEN = new RegExp(
  'Wer vor dem (\\[Datum des Einspielens\\]|([1-9]|[12]\\d|3[01])\\. ' +
    '(Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember) \\d{4}) ' +
    'widerrufen hat, dessen Beiträge, Einwürfe und Sätze lösen wir innerhalb von sieben Tagen ' +
    'ab diesem Tag von ihm\\.'
);

/**
 * Die Datenschutzerklaerung beschreibt, was die App tut (#222). Geprueft wird der Text,
 * den Lesende sehen, je Abschnitt: Ein Abschnitt reicht von seiner Ueberschrift (h2 oder
 * h3) bis zur naechsten Ueberschrift derselben oder hoeheren Ebene.
 */
/**
 * Ersatz für FunktionenService: Die Datenschutzerklärung fragt laeuft() (für irgendwen an,
 * Anteils-Schalter); wo der Test nichts anderes sagt, gilt dafür derselbe Wert wie an().
 */
function mitLaeuft<T extends { an: (name: string) => Signal<boolean> }>(ersatz: T): T & { laeuft: T['an'] } {
  return { ...ersatz, laeuft: ersatz.an };
}

describe('DatenschutzComponent', () => {
  let seite: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    seite = fixture.nativeElement as HTMLElement;
  });

  function abschnitt(titel: string): string {
    return abschnittIn(seite, titel);
  }

  function ganzerText(): string {
    return normalisiert(seite.textContent);
  }

  describe('Goldnugget und Braunbrocken (Fundstück-Feature, Jura 17.12.2026)', () => {
    it('Dritte: nur Angemeldete, „verdeckt“ nur in der Oberfläche, Art. 14 und Widerspruch nach Art. 21', () => {
      const text = abschnitt('Einwürfe in den Fangkorb');

      expect(text).toContain('Wir zeigen das nur angemeldeten Mitwirkenden, nie öffentlich, nicht in der Suche');
      expect(text).toContain('in der Oberfläche ist das Zitat verdeckt');
      expect(text).toContain('Art. 14 Abs. 5 lit. b DSGVO');
      expect(text).toContain('Die zitierte Person kann der Verarbeitung jederzeit widersprechen (Art. 21 DSGVO)');
      expect(text).toContain('Bitte lege nur ab, was öffentlich erreichbar ist, nichts aus privaten Chats oder geschlossenen Gruppen.');
      expect(text).toContain('das Bild selbst speichern wir nicht, nur seine Adresse');
    });

    it('Wege: nichts je Person, nur Summen je Monat ab zehn; nichts weitergeschickt', () => {
      const text = abschnitt('Einwürfe in den Fangkorb');

      expect(text).toContain(
        'Wir speichern nicht, welchen Weg du an welchem Braunbrocken wählst; wir zählen nur je Monat, wie oft jeder Weg als erster angetippt wurde, ohne Bezug zu dir. ' +
          'Eine Ausnahme ist „Antworten“: Dort schreibst du einen Beitrag wie sonst auch, und er trägt dich als Autorin oder Autor. ' +
          'Zahlen unter zehn zeigen wir in keiner Ansicht.',
      );
      expect(text).toContain('Die Zahlen eines Monats zeigen wir erst, wenn er vorbei ist');
      expect(text).not.toContain('welchen Weg du gewählt hast');
      // Rate-Limits fuer Ignorieren und Wege laden (#1148)
      expect(text).toContain(
        'Damit niemand massenhaft Funde ausblendet oder Wege abruft, merken wir uns kurzzeitig zu deinem Konto, ' +
          'wann du „Ignorieren“ wählst und wann du die Wege eines Braunbrockens lädst, nicht bei welchem. ' +
          'Das liegt nur im Arbeitsspeicher und verschwindet höchstens etwa elf Minuten nach deinem letzten Mal ' +
          '(Art. 6 Abs. 1 lit. f DSGVO).',
      );
      expect(text).toContain('wer welchen Braunbrocken ignoriert hat, speichern wir nicht.');
      expect(text).not.toContain('wer das war, speichern wir nicht');
      expect(text).toContain('Gut gesagt schickt nichts weiter');
    });

    it('Antworten: normaler Beitrag, eigene Worte, kein Zitat, keine Wartezeit', () => {
      const text = abschnitt('Einwürfe in den Fangkorb');

      expect(text).toContain('öffnet sich das Formular für einen Kommentar, mit den Themen des Braunbrockens vorausgewählt');
      expect(text).toContain('in deinen eigenen Worten');
      expect(text).toContain('Er steht weder im Formular noch in der Adresse der Seite.');
      expect(text).toContain('Gibt es eine ähnliche Aussage schon, schlagen wir sie dir vor, und deine Antwort hängt dann an ihr.');
      expect(text).toContain('Aussage und Antwort sind ein Beitrag wie jeder andere');
      expect(text).toContain('Ausnahme ist „Antworten“: Dort schreibst du einen Beitrag wie sonst auch');
      expect(text).toContain(
        'Die Aussage enthält nach unseren Regeln keine Angabe zu einer bestimmten Person und bleibt deshalb auch dann, ' +
          'wenn ein Einwurf nach einem Widerspruch herausgeht.',
      );
      // Sebastian 18.12.2026: kein Vormerken, keine Wartezeit, keine eigene Frist mehr
      expect(text).not.toContain('Vormerken');
      expect(text).not.toContain('Wartezeit von mindestens einem Tag, in der wir sie herausnehmen können');
      expect(text).not.toContain('deine erschienenen Aussagen bleiben');
    });

    it('Fund als Herkunft steht nur mit dem Schalter da (aus bis Jura)', () => {
      expect(seite.querySelector('[data-testid="dse-fund-als-herkunft"]')).toBeNull();
    });

    it('Punkte nennen Ablegen und die Antwort als Beitrag, keine Wege', () => {
      const punkte = abschnitt('Punkte');
      expect(punkte).toContain('ebenso für abgelegte Braunbrocken (eine Antwort über „Antworten“ zählt wie jeder Beitrag)');
      expect(punkte).not.toContain('jeden Weg');
    });
  });

  describe('Anrede (Entscheidung 29.10.2026)', () => {
    it('duzt die Lesenden', () => {
      expect(ganzerText()).not.toMatch(/\b(Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihres|Ihnen)\b/);
      expect(ganzerText()).not.toMatch(/\b(können|möchten|haben) Sie\b/);
      expect(abschnitt('Deine Rechte')).toContain('Wende dich dafür an');
    });
  });

  describe('Stand (#498)', () => {
    it('trägt das Tagesdatum der letzten Änderung, nicht nur den Monat', () => {
      const text = stand(seite);
      expect(istTagesdatum(text)).withContext(text).toBeTrue();
    });

    it('lässt Monat ohne Tag und einen Tag, den es nicht gibt, nicht gelten', () => {
      expect(istTagesdatum('November 2026')).toBeFalse();
      expect(istTagesdatum('31. September 2026')).toBeFalse();
      expect(istTagesdatum('29. Februar 2028')).toBeTrue();
    });
  });

  describe('Rückmeldung „Ja, gepostet“ (#643)', () => {
    it('nennt Prüfwert statt Kennung, kein Beitrag, Wochenfrist, lit. f und die Art.-9-Einwilligung', () => {
      const text = abschnitt('Rückmeldung „Ja, gepostet“');

      expect(text).toContain('nur einen Prüfwert');
      expect(text).toContain('welchen Beitrag du gepostet hast, speichern wir nicht');
      expect(text).toContain('bis kurz nach Ende der Kalenderwoche');
      expect(text).toContain('Widerrufst du sie, erscheint die Frage nicht mehr');
      expect(text).toContain('Artikel 6 Absatz 1 Buchstabe f DSGVO');
      expect(text).toContain('Artikel 9 Absatz 2 Buchstabe a DSGVO');
    });
  });

  describe('Rückmeldung zur Nutzung (#349)', () => {
    it('nennt die gespeicherte Zahl ohne Zeitpunkt, lit. f und die Frist bis zur Kontolöschung', () => {
      const text = abschnitt('Rückmeldung zur Nutzung deiner Beiträge');

      expect(text).toContain('nennt dir die Startseite neue Nutzungen deiner Beiträge, wenn es welche gibt');
      // Die Meldung beim Öffnen gibt es seit 15.12.2026 nicht mehr
      expect(text).not.toContain('N-mal genutzt');
      expect(text).toContain('nur zwei Zahlen');
      expect(text).toContain('wie viele Einwürfe anderer es im Fangkorb gab');
      expect(text).toContain('Wann du da warst, speichern wir nicht');
      // Die zwei 7-Tage-Zahlen der Startseite (#741), Wortlaut freigegeben 20.11.
      expect(text).toContain(
        'Zwei weitere Zahlen auf der Startseite berechnen wir bei jedem Besuch neu und speichern sie nicht: ' +
          'wie viele deiner Einwürfe andere in den letzten sieben Tagen ausformuliert haben und wie viele neue ' +
          'Kommentare und Hintergrundinfos anderer es in dieser Zeit auf der Plattform gab.',
      );
      expect(text).toContain('Artikel 6 Absatz 1 Buchstabe f DSGVO');
      expect(text).toContain('bis zur Löschung deines Kontos');
    });
  });

  describe('Suchen ohne Treffer und „Antwort fehlt“ (#350, #370)', () => {
    it('nennt alle angemeldeten Mitwirkenden mit der Zahl der Personen, die Zahl der Suchen nur für Admins', () => {
      const text = abschnitt('Suchen ohne Treffer');

      expect(text).toContain('alle angemeldeten Mitwirkenden');
      expect(text).toContain('„Antwort fehlt“');
      expect(text).toContain('n Personen suchten das ohne Treffer');
      expect(text).toContain('die Zahl der Suchen sehen sie nicht');
      expect(text).toContain('das Moderationsteam, zusätzlich mit der Zahl der Suchen');
      expect(text).toContain('erst nach Prüfung durch das Moderationsteam');
    });

    it('bezieht die Zwei-Personen-Schwelle auf die Listen, nicht auf die Auffindbarkeit', () => {
      const text = abschnitt('Suchen ohne Treffer');

      expect(text).toContain('Auf die Listen der Suchen ohne Treffer kommt ein Eintrag erst');
      expect(text).not.toContain('Ein Eintrag wird erst sichtbar');
    });

    it('sagt, dass eine übernommene Suchanfrage die Kennung der anlegenden Person trägt', () => {
      const text = abschnitt('Suchen ohne Treffer');

      expect(text).toContain('Die Aussage gilt danach als von ihr angelegt und trägt ihre Kennung');
    });
  });

  describe('Wortlaut des CC0-Hinweises (#431)', () => {
    it('nennt die Kennung des Wortlauts an Beitrag, Satz und Einwurf mit Zweck und Rechtsgrundlage', () => {
      const text = abschnitt('Beiträge, die du einstellst');

      expect(text).toContain('An jedem Beitrag, jedem Satz und jedem Einwurf speichern wir außerdem');
      expect(text).toContain('welchen Wortlaut des Hinweises zur CC0-Freigabe');
      expect(text).toContain('die Freigabe nachweisen zu können');
    });
  });

  describe('Suchanfragen (#436)', () => {
    it('sagt, ab wann eine gespeicherte Suchanfrage für alle sichtbar ist', () => {
      const text = abschnitt('Deine Suchanfragen');

      expect(text).toContain('kann danach für alle auffindbar werden');
      expect(text).not.toContain('ist danach für alle auffindbar');
      expect(text).toContain('nur unserem Moderationsteam (unseren Administratorinnen und Administratoren)');
      expect(text).toContain('mindestens zwei verschiedene Personen innerhalb von vier Wochen');
      // Vormoderation (13.11.2026): erst nach Prüfung, auch nicht über eine gleichlautende Aussage.
      expect(text).toContain('Ein freigegebener Eintrag ist für alle sichtbar, solange in den letzten vier Wochen');
      expect(text).toContain('dauerhaft, sobald jemand einen Beitrag als Antwort darauf eingestellt hat');
      expect(text).toContain('Dafür entsteht eine eigene Aussage mit dem Wortlaut dieser Person');
      // Übernommen wird nur eine sichtbare Suchanfrage (freigegeben und über der Schwelle).
      expect(abschnitt('Suchen ohne Treffer')).toContain('einer für alle sichtbaren (freigegebenen), noch unbeantworteten Suchanfrage');
      // Keine Ausnahme für den Bestand (Entscheidung des Maintainers vom 13.11.2026).
      expect(text).toContain('nur wegen der Zahl der Suchen sichtbar waren, sind es erst nach dieser Prüfung wieder; hatte schon jemand darauf geantwortet, bleiben sie sichtbar');
      expect(text).toContain('Gib nichts in das Suchfeld ein, was nicht öffentlich werden soll');
    });
  });

  describe('Beitrag löschen durch den Autor (#250, #421)', () => {
    it('sagt, dass ein gelöschter Beitrag nach 30 Tagen samt Bewertungen endgültig entfernt wird', () => {
      const text = abschnitt('Beiträge, die du einstellst');

      expect(text).toContain('nicht sofort aus unseren Daten entfernt');
      expect(text).toContain('lässt sich nicht zurückholen');
      expect(text).toContain('Er bleibt noch 30 Tage mit deiner Kennung gespeichert');
      expect(text).toContain('Danach entfernen wir ihn endgültig, samt der Bewertungen daran');
      expect(text).toContain('spätestens 31 Tage nach dem Löschen');
      expect(text).not.toContain('Vollständig entfernt wird er nur');
      expect(abschnitt('Deine Rechte')).toContain('Das gilt auch für Beiträge, die du selbst gelöscht hast.');
    });
  });

  describe('Löschfristen (#421)', () => {
    it('Meldungen: 180 Tage nach der Bearbeitung, offene ohne Frist', () => {
      const text = abschnitt('Meldungen von Beiträgen');

      expect(text).toContain('180 Tage nach ihrer Bearbeitung automatisch');
      expect(text).toContain('Offene Meldungen haben keine Frist');
      expect(text).toContain('Artikel 20 DSA');
      expect(text).not.toContain('keine Löschfrist');
    });

    // PR #670 (freigegeben 13./14.11.2026): Kontoadresse mit Häkchen; geht mit dem Konto
    // (person_loeschen.sql loescht die Meldungen der Person samt Adresse)
    it('Meldungen Angemeldeter: Kontoadresse nur mit Häkchen, geht mit dem Konto', () => {
      const text = abschnitt('Meldungen von Beiträgen');

      expect(text).toContain('Häkchen „Bestätigung und Entscheidung per E-Mail“, nehmen wir dafür die');
      expect(text).toContain('ohne Häkchen speichern wir keine Adresse');
      expect(text).toContain('löschst du dein Konto, löschen wir deine Meldungen samt Adresse mit');
      expect(text).not.toContain('auch wenn du dein Konto vorher löschst');
      expect(abschnitt('Anmeldung und Zugang')).toContain('speichern wir die E-Mail-Adresse deines Kontos an dieser Meldung');
    });

    it('Art.-9-Einwilligung: „ohne Einwilligung weiter“ am Konto, Punkte gesondert (PR #670)', () => {
      const text = abschnitt('Rückschlüsse auf deine politische Haltung');

      expect(text).toContain('Gehst du ohne Einwilligung weiter, speichern wir das mit der Fassung des');
      expect(text).toContain('Punkte und Meilensteine gehören nicht zu dieser Einwilligung');
      expect(abschnitt('Punkte')).toContain('eine eigene, freiwillige Einwilligung');
    });

    it('Sperren: Kennung des Autors, Widerspruch, 180 Tage nach der Aufhebung (#448)', () => {
      const text = abschnitt('Sperren von Beiträgen und Widerspruch');

      expect(text).toContain('Kennung der Person, die den Beitrag eingestellt hat');
      expect(text).toContain('in „Meine Antworten“');
      expect(text).toContain('Eine E-Mail schicken wir dazu nicht');
      expect(text).toContain('Artikel 17 und 20 DSA');
      expect(text).toContain('180 Tage danach automatisch');
      expect(text).toContain('entfernen wir deine Kennung und deinen Widerspruchstext');
    });

    it('Einwürfe: 365 Tage nach der letzten Arbeit, ausformulierte so lange wie ihr Beitrag', () => {
      const text = abschnitt('Einwürfe in den Fangkorb');

      expect(text).toContain('365 Tage nach der letzten Arbeit daran');
      expect(text).toContain('das gilt auch für verworfene Einwürfe');
      expect(text).toContain('bleibt er so lange wie dieser Beitrag');
      expect(text).not.toContain('keine Löschfrist');
    });

    it('Bewertungen: gehen mit dem endgültig entfernten Beitrag', () => {
      const text = abschnitt('Bewertungen');

      expect(text).toContain('der bewertete Beitrag endgültig entfernt wird');
      expect(text).not.toContain('keine Löschfrist');
    });
  });

  describe('Fassungen (#355)', () => {
    it('nennt die kopierte Fassung eines Kommentars und den Zähler je Fassung', () => {
      const text = abschnitt('Verwendung von Beiträgen');

      expect(text).toContain('bei einem Kommentar auch welche Fassung (kurz, mittel oder lang)');
      expect(text).toContain('Zähler pro Beitrag (alle Kopien und die ersten Kopien je Person und Tag), bei Kommentaren auch je Fassung');
    });
  });

  describe('Konto löschen in der App (Löschantrag, Jura 10.12.2026)', () => {
    it('Frist unverzüglich, spätestens nach einem Monat; Nachweis nur mit Tagen, ohne Bezug, ein Jahr', () => {
      const text = abschnitt('Deine Rechte').replace(/\s+/g, ' ');

      expect(text).toContain('unter „Konto löschen“ oder per Mail an die Adresse oben');
      expect(text).toContain('führen die Löschung unverzüglich, spätestens nach einem Monat, von Hand aus.');
      expect(text).toContain(
        'Von deinem Antrag bleibt danach nur, ohne deine Kennung und ein Jahr lang als Nachweis: an welchem Tag du ihn ' +
          'gestellt hast, an welchem wir gelöscht haben, wie viele Texte wir ganz gelöscht haben und ob deine ' +
          'Bestätigung galt oder wir die Texte durchgesehen haben.'
      );
      expect(text).toContain('ein Jahr lang. Den Nachweis deiner Bestätigung zum Löschantrag löschen wir dann.');
      expect(text).not.toContain('innerhalb eines Monats');
    });

    it('nennt, was der Antrag speichert, und dass das Konto bei der Netzbegrünung bleibt (Jura 10.12.2026)', () => {
      const text = abschnitt('Deine Rechte').replace(/\s+/g, ' ');

      expect(text).toContain('Hast du dich über die Netzbegrünung angemeldet, bleibt dein Konto dort bestehen; das löschst du dort.');
      expect(text).not.toContain('Dein Konto bei der Netzbegrünung bleibt bestehen');
      expect(text).toContain('Wir speichern dafür nur deine Kennung, wann du es beantragt hast und bis wann wir löschen,');
      expect(text).not.toContain('nur, dass und wann');
    });

    it('Konten zusammenführen: auf Wunsch von beiden Adressen, Doppeltes aus dem bleibenden Konto, das andere abgeschaltet', () => {
      const text = abschnitt('Deine Rechte').replace(/\s+/g, ' ');

      expect(text).toContain('führen wir sie auf deinen Wunsch zusammen. Schreib uns dafür von beiden Adressen');
      expect(text).toContain('behalten wir nur aus dem Konto, das bleibt');
      expect(text).toContain('von deinen Einwilligungen gilt jeweils deine jüngste Antwort');
      expect(text).toContain('Das andere Konto schalten wir ab und tragen seine Kennung wie oben in die Liste gelöschter Konten ein;');
      expect(text).toContain('muss in beiden Konten gleich stehen, sofern beide Konten eine Entscheidung dazu haben, sonst entscheidest du vorher in einem Konto neu');
      expect(text).toContain('bleibt der des anderen Kontos dort stehen');
      expect(text).toContain('erscheinen danach unter dem Anzeigenamen des Kontos, das bleibt');
      expect(text).toContain('seine Adresse und sein Name bleiben im Anmeldedienst, bis wir es 14 Tage später löschen');
      // Jura 16.12.2026, Punkte 1 und 2
      expect(text).toContain('unter dessen bisherigem Anzeigenamen; wenn wir das andere Konto nach 14 Tagen löschen, steht er ohne Bezug zu dir als ‚ehemalige Person‘ da.');
      expect(text).toContain(
        'Rechtsgrundlage ist dein Nutzungsvertrag (Artikel 6 Absatz 1 Buchstabe b DSGVO); für Angaben, die auf deine politische Haltung schließen lassen, gilt weiter deine Einwilligung (Artikel 9 Absatz 2 Buchstabe a DSGVO).',
      );
    });

    it('nennt die Bestätigungsmail und den Rückzug ohne Bezug (Jura 10.12.2026)', () => {
      const text = abschnitt('Deine Rechte').replace(/\s+/g, ' ');

      expect(text).toContain(
        'Wenn wir gelöscht haben und eine bestätigte Adresse von dir haben, schicken wir dir eine kurze Mail; sie bewahren wir nicht auf.'
      );
      expect(text).toContain('Ziehst du deinen Antrag zurück, bleibt nur der Tag des Rückzugs, ohne Bezug zu dir, ein Jahr lang.');
    });
  });

  describe('Entdoppelte Nutzung, Punkte und Muster-Hinweise (#476, #499)', () => {
    it('Verwendung: Vermerk der ersten Kopie je Person und Tag, ablesbar „dieselbe Person“, nicht wer', () => {
      const text = abschnitt('Verwendung von Beiträgen');

      expect(text).toContain('ob es an diesem Tag die erste Kopie dieses Beitrags durch dieselbe Person war');
      expect(text).toContain('dass mehrere Vorgänge an einem Beitrag am selben Tag von derselben Person');
      expect(text).toContain('aber nicht, von wem');
      expect(text).not.toContain('noch ob mehrere Vorgänge vom selben Gerät kamen');
      expect(text).not.toContain('und ein Pseudonym werden dabei nicht gespeichert');
    });

    it('Verwendung: Prüfwert bis Tagesende mit einem täglichen Schlüssel nur im Arbeitsspeicher', () => {
      const text = abschnitt('Verwendung von Beiträgen');

      expect(text).toContain('bis zum Ende des Tages einen Prüfwert');
      expect(text).toContain('jeden Tag neu zufällig erzeugt, nur im Arbeitsspeicher hält und nirgends speichert');
      expect(text).toContain('Prüfwerte bleiben nur bis zum Ende ihres Tages');
    });

    it('Verwendung: ohne Anmeldung Prüfwert aus dem Anschluss für einen Tag, Deckel drei je Beitrag (Jura 27.11.)', () => {
      const text = abschnitt('Verwendung von Beiträgen');

      expect(text).toContain(
        'Ohne Anmeldung erkennen wir dich dabei nur für einen Tag an deinem Anschluss: Daraus bilden wir mit einem ' +
          'täglich wechselnden Schlüssel einen Prüfwert, den wir nach dem Tageswechsel verwerfen; deine Adresse ' +
          'speichern wir nicht. So zählt ohne Anmeldung höchstens eine erste Kopie je Anschluss, Beitrag und Tag, und ' +
          'insgesamt höchstens drei je Beitrag und Tag, egal von wem.',
      );
      expect(text).toContain('berechnet aus deiner Kennung, dem Beitrag und dem Datum.');
      expect(text).not.toContain('ohne Anmeldung aus deiner IP-Adresse');
    });

    it('Verwendung: Deckel-Plätze ohne Schlüssel, verworfen nach Mitternacht, über Neustart erhalten (Jura 27.11.)', () => {
      const text = abschnitt('Verwendung von Beiträgen');

      expect(text).toContain(
        'Auch wer die gespeicherten Daten hat, kann deshalb einen solchen Prüfwert weder auf dich noch auf den ' +
          'Beitrag zurückführen. Für den Deckel ohne Anmeldung merken wir uns zusätzlich bis zu drei Plätze je ' +
          'Beitrag und Tag; sie bestehen nur aus Beitrag, Tag und Platznummer und sagen nichts darüber, wer kopiert ' +
          'hat. Nach Mitternacht (UTC) verwirft der Server alle Prüfwerte und Plätze des Vortags. Startet er am ' +
          'selben Tag neu, passen die Prüfwerte nicht mehr und eine weitere Kopie zählt noch einmal; belegte Plätze ' +
          'bleiben belegt.',
      );
      expect(text).not.toContain('startet er neu, passt keiner mehr');
    });

    it('Verwendung: Kopien durch Startkonten zählen nicht', () => {
      expect(abschnitt('Verwendung von Beiträgen')).toContain('(Startkonten), zählen wir gar nicht');
    });

    it('Punkte: noch aus, nur für dich sichtbar, nicht gespeichert', () => {
      const text = abschnitt('Punkte');

      expect(text).toContain('Punkte sind noch nicht eingeschaltet');
      expect(text).toContain('siehst nur du');
      expect(text).toContain('Wir speichern ihn nicht, sondern berechnen ihn bei jedem Abruf');
    });

    it('Punkte: Paar-Prüfwert sieben Tage, Muster-Hinweis acht Wochen, nur für Admins, Einwilligung als Rechtsgrundlage', () => {
      const text = abschnitt('Punkte');

      expect(text).toContain('für sieben Tage einen Paar-Prüfwert');
      expect(text).toContain('ohne den Beitrag und ohne das Datum');
      expect(text).toContain('Muster-Hinweis');
      expect(text).toContain('nur unsere Administratorinnen und Administratoren');
      expect(text).toContain('Muster-Hinweise acht Wochen nach dem letzten auffälligen Tag');
      expect(text).toContain('Artikel 6 Absatz 1 Buchstabe a und Artikel 9 Absatz 2 Buchstabe a DSGVO');
    });

    it('Punkte: ohne Einwilligung keine Punkte, kein Paar-Prüfwert, kein Muster-Hinweis (#562)', () => {
      const text = abschnitt('Punkte');

      expect(text).toContain('Ohne sie (nie erteilt oder widerrufen) berechnen wir für dein Konto keine Punkte und keine Meilensteine');
      expect(text).toContain('weder ein Paar-Prüfwert noch ein Muster-Hinweis, der es nennt');
      expect(text).toContain('Kopien, die ein Konto ohne Einwilligung zu seiner Mitwirkung macht, bringen niemandem Punkte');
    });

    it('Punkte: eigene, freiwillige Einwilligung, getrennt von der zur Mitwirkung (#351)', () => {
      const text = abschnitt('Punkte');

      expect(text).toContain('deine eigene, freiwillige Einwilligung „Punkte und Meilensteine“');
      expect(text).toContain('nichts ist vorausgewählt');
      // Mit Schalter einwilligung_im_gewinn auch als Frage mit zwei Knöpfen (#788, Jura 25.11.)
      expect(text).toContain(
        'Du gibst sie selbst auf der Seite „Fortschritt“ (Häkchen oder Frage mit zwei gleichwertigen Knöpfen) ' +
          'oder mit einem eigenen Häkchen in den „Datenschutz-Einstellungen“',
      );
      expect(text).toContain('Ohne sie kannst du genauso beitragen und bewerten');
      expect(text).toContain('jederzeit in den „Datenschutz-Einstellungen“ widerrufen; danach wird nichts mehr berechnet');
      expect(text).not.toContain('Bevor wir Punkte einschalten');
    });

    it('Verwendung: Kopien ohne Einwilligung ohne Prüfwert, nur im Zähler aller Kopien (#562)', () => {
      const text = abschnitt('Verwendung von Beiträgen');

      expect(text).toContain('Kopien angemeldeter Konten ohne Einwilligung');
      expect(text).toContain('bekommen keinen Prüfwert');
      expect(text).toContain('nicht für „Diese Woche oft genutzt“ und nicht für Punkte');
    });

    it('Rückmeldung: Muster-Hinweise als einzige Ausnahme von „wer genutzt hat, zeigen wir nicht“', () => {
      const text = abschnitt('Rückmeldung zur Nutzung deiner Beiträge');

      expect(text).toContain('Wer deine Beiträge genutzt hat, wissen wir nicht und zeigen wir nicht');
      expect(text).toContain('Einzige Ausnahme, sobald Punkte eingeschaltet sind');
      expect(text).toContain('ohne die genutzten Beiträge (siehe „Punkte“)');
    });

    it('Profiling: nur mit eingeschalteten Punkten, keine allein automatisierte Entscheidung (Jura 26.11.)', () => {
      const text = abschnitt('Keine automatisierte Entscheidungsfindung');

      expect(text).toContain('solange Punkte ausgeschaltet sind');
      expect(text).toContain(
        'er wird automatisch berechnet. Deinen Punktestand zeigen wir nur dir. Eine Entscheidung, die allein ' +
          'automatisiert getroffen wird und dir gegenüber rechtliche oder ähnlich erhebliche Wirkung hat, gibt es nicht.',
      );
      expect(text).not.toContain('Saison-Rangliste');
    });
  });

  // Sprungziel des Hinweises unter dem Suchfeld (search.component.ts, SUCHANFRAGEN_ABSCHNITT)
  it('trägt am Abschnitt „Deine Suchanfragen“ die Sprungmarke des Suchfelds', () => {
    const ziel = seite.querySelector(`#${SUCHANFRAGEN_ABSCHNITT}`)!;
    expect(ziel.querySelector('h2')!.textContent!.trim()).toBe('Deine Suchanfragen');
  });

  // Sprungziel von „Datenschutz“ im Dialog „Hinweis geben“ (17.12.2026): Der Abschnitt nennt,
  // was der Dialog früher selbst sagte (Text, Inhalt, Tag, ohne Konto, nur Admins).
  it('trägt am Abschnitt „Feedback“ die Sprungmarke des Hinweis-Dialogs mit allen Angaben', () => {
    const ziel = seite.querySelector('#feedback')!;
    expect(ziel.querySelector('h2')!.textContent!.trim()).toBe('Feedback');
    const text = ziel.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Gespeichert werden nur dein Text');
    expect(text).toContain('um welchen Beitrag oder welche Aussage es geht');
    expect(text).toContain('der Tag des Eingangs');
    expect(text).toContain('weder deine Kennung noch eine Sitzungskennung');
    expect(text).toContain('Lesen können es nur Administratorinnen und Administratoren');
  });

  describe('Gegenlesen (#358)', () => {
    it('nennt feste Regeln ohne KI, keine Speicherung und die flüchtige Zählung', () => {
      const text = abschnitt('Gegenlesen beim Schreiben');

      expect(text).toContain('gegen feste Schreibregeln');
      expect(text).toContain('ohne KI');
      expect(text).toContain('wir speichern weder deinen Entwurf noch die Anmerkungen');
      expect(text).toContain('höchstens etwa elf Minuten');
      expect(text).toContain('Artikel 6 Absatz 1 Buchstabe b DSGVO');
      expect(text).toContain('Diese Hilfen gibt es nur, wenn du in die Verarbeitung deiner Mitwirkung eingewilligt hast');
    });

    it('nennt den Kürzungsvorschlag: ohne KI, nicht gespeichert, erst beim Übernehmen in der Kurzfassung (#403, #550)', () => {
      const text = abschnitt('Gegenlesen beim Schreiben');

      expect(text).toContain('Kürzungsvorschlag');
      expect(text).toContain('der Vorschlag entsteht ohne KI, wird nicht gespeichert');
      expect(text).toContain('erst in der Kurzfassung, wenn du ihn übernimmst');
      expect(text).toContain('oder einen Kürzungsvorschlag anfragt');
    });

    it('nennt die Spracherkennung für Beiträge und neue Aussagen, auch beim Vorab-Anlegen (#405, #550)', () => {
      const text = abschnitt('Gegenlesen beim Schreiben');

      expect(text).toContain('lokale Spracherkennung');
      expect(text).toContain('zeigt dir dann einen Sprachhinweis');
      expect(text).toContain('neue Aussage');
      expect(text).toContain('„Aussage vorab anlegen“');
      expect(text).toContain('Titel und Text des Beitrags (beim Bild die Unterschrift)');
      expect(text).toContain('auch davon speichern wir nichts');
      expect(text).toContain('wie oft dein Konto gegenlesen lässt, die Spracherkennung fragt');
    });
  });

  describe('Ändern eigener Beiträge (#299, #550)', () => {
    it('beschreibt den Änderungsverlauf mit Kennung und Zeitpunkt, ohne den alten Wortlaut', () => {
      const text = abschnitt('Beiträge, die du einstellst');

      expect(text).toContain('Kommentar oder deine Hintergrundinfo kannst du unter „Meine Antworten“ ändern');
      expect(text).toContain('Änderungsverlauf');
      expect(text).toContain('deine Kennung und den Zeitpunkt');
      expect(text).toContain('Den alten Wortlaut bewahren wir nicht auf');
      expect(text).not.toContain('Eine Bearbeitungsgeschichte führen wir nicht');
      expect(text).not.toContain('lassen sich derzeit gar nicht ändern');
      expect(text).not.toContain('Solange ein Beitrag nicht geändert werden kann');
    });

    it('nimmt die Kennung im Änderungsverlauf in die Anonymisierung bei Kontolöschung auf', () => {
      const text = abschnitt('Beiträge, die du einstellst');

      expect(text).toContain('an allen genannten Stellen, auch im Änderungsverlauf, durch einen Platzhalter');
    });

    it('stützt den Änderungsverlauf auch in der Zusammenfassung auf lit. f', () => {
      const text = abschnitt('Beiträge, die du einstellst');

      expect(text).toContain('für die Herkunftsangabe am Beitrag und den Änderungsverlauf');
    });

    it('sagt, dass eine entfernte Herkunft als Herkunft gespeichert bleibt', () => {
      const text = abschnitt('Beiträge, die du einstellst');

      expect(text).toContain('Eine Herkunft, die du dabei entfernst, verschwindet vom Beitrag, bleibt aber als Herkunft gespeichert');
    });

    it('nennt beim CC0-Wortlaut, dass Ändern die Kennung ersetzt', () => {
      const text = abschnitt('Beiträge, die du einstellst');

      expect(text).toContain('tritt die Kennung des Wortlauts, den dir das Formular zum Ändern gezeigt hat, an die Stelle der bisherigen');
      expect(text).toContain('Was du vor dem 29.10.2026 eingestellt und seither nicht geändert hast');
    });
  });

  describe('Kennung (#284, #333, #385)', () => {
    it('spricht von der Kennung, nicht von der Nutzerkennung', () => {
      expect(ganzerText()).not.toContain('Nutzerkennung');
      expect(abschnitt('Anmeldung über die Netzbegrünung')).toContain(
        'eine Kennung (eine feste Zeichenfolge, die dein Konto bezeichnet, kein Name)',
      );
    });

    it('behauptet nicht mehr, angemeldete Browser bekämen die Kennung', () => {
      expect(ganzerText()).not.toContain('Technisch übermitteln wir an angemeldete Browser auch die Kennung');
      expect(abschnitt('Beiträge, die du einstellst')).toContain(
        'Deine Kennung geben wir außer an deinen eigenen Browser nur an Administratorinnen und Administratoren heraus',
      );
    });
  });

  describe('Eigener Realm und Einladungen (#490)', () => {
    it('nennt den eigenen Realm als Anmeldedienst und keine Selbstregistrierung ohne Einladung', () => {
      const text = abschnitt('Anmeldung und Zugang');

      expect(text).toContain('Realm „gutgesagt“');
      expect(text).toContain('Ohne Einladung kann niemand selbst ein Konto anlegen');
      expect(text).not.toContain('eine Selbstregistrierung gibt es nicht');
      // Seit dem Realm-Umzug (20.11.) kein Übergangssatz mehr (#738)
      expect(text).not.toContain('Bis wir die Anmeldung umgestellt haben');
      expect(text).not.toContain('bis zur Umstellung vom');
    });

    it('Einladung: Mail-Adresse an den Anmeldedienst, Mail über dessen Mailserver, keine Adresse an der Einladung', () => {
      const text = abschnitt('Konto aus einer Einladung');

      expect(text).toContain('und eine E-Mail-Adresse ein');
      expect(text).toContain('über seinen Mailserver');
      expect(text).toContain('Die Plattform selbst speichert und protokolliert deine E-Mail-Adresse nicht');
      expect(text).toContain('An der Einladung selbst speichern wir nur, wie oft sie eingelöst wurde');
      expect(text.replace(/\s+/g, ' ')).toContain('Am Konto steht nicht, über welche Einladung es entstand, mit einer Ausnahme:');
      expect(text).toContain('Artikel 6 Absatz 1 Buchstabe b DSGVO');
    });

    it('Einladung: IP-Adresse nur flüchtig für die Begrenzung der Aufrufe', () => {
      const text = abschnitt('Konto aus einer Einladung');

      expect(text).toContain('deine IP-Adresse');
      expect(text).toContain('nur flüchtig im Arbeitsspeicher');
      expect(text).toContain('spätestens 16 Minuten');
      expect(text).toContain('Artikel 6 Absatz 1 Buchstabe f DSGVO');
    });

    it('Netzbegrünung: kein vorab angelegtes Konto, der Lauf auf Produktion war ohne (#738)', () => {
      const text = abschnitt('Anmeldung über die Netzbegrünung');

      expect(text).toContain('Bei deiner ersten Anmeldung legt der Anmeldedienst dafür ein Konto an');
      expect(text).not.toContain('vorab an');
    });

    it('kein Zugang, den wir selbst anlegen, seit dem Realm-Umzug (#738)', () => {
      expect(ganzerText()).not.toContain('Zugang, den wir selbst anlegen');
      expect(ganzerText()).not.toContain('einen Zugang von Hand anlegen');
    });

    it('Wo deine Daten liegen: Anmeldedienst samt Mailversand beim Auftragsverarbeiter (Entscheidung 03.11.2026)', () => {
      const text = abschnitt('Wo deine Daten liegen');

      expect(text).toContain(
        'Dazu gehört auch der Anmeldedienst samt Mailversand. Weitere Empfänger der Daten aus der App gibt es nicht.'
      );
    });

    it('Pflichtangaben: E-Mail-Adresse bei jeder Kontoart', () => {
      expect(abschnitt('Was du angeben musst und was freiwillig ist')).toContain(
        'Kennung und eine E-Mail-Adresse, bei jeder Kontoart',
      );
    });

    it('Einladung: Kennung, Mail-Adresse und Name beim Anmelden, Anzeigename aus dem Namen, nicht aus der Adresse (#730)', () => {
      const text = abschnitt('Konto aus einer Einladung');

      expect(text).toContain('erhält die Plattform vom Anmeldedienst deine Kennung und deine E-Mail-Adresse');
      expect(text).toContain('Außerdem erhält sie deinen Vor- und Nachnamen');
      expect(text).toContain('deinen Anzeigenamen, etwa „Anna B.“, und speichern nur diesen');
      expect(text).toContain('Aus deiner E-Mail-Adresse bilden wir keinen Anzeigenamen');
      expect(text).not.toContain('Einen Namen hat ein Konto aus einer Einladung nicht');
    });

    it('Einladung: Name und Mail-Adresse an den Anmeldedienst, Zweck mit Name (#730)', () => {
      const text = abschnitt('Konto aus einer Einladung');

      expect(text).toContain('gibst du deinen Vor- und Nachnamen und eine E-Mail-Adresse ein');
      expect(text).toContain('ohne es selbst zu speichern');
      expect(text).toContain('dein Vor- und Nachname und dein Passwort');
      expect(text).toContain('dich in E-Mails des Anmeldedienstes mit deinem Namen anzusprechen');
      expect(text).toContain('Deinen vollen Namen speichert nur der Anmeldedienst');
    });

    it('Einladung: Keycloak-Zeitpunkt der NB-Zustimmung nur bei alten Konten, archiviert, dann gelöscht (0.9.8)', () => {
      const text = abschnitt('Konto aus einer Einladung');

      expect(text).toContain('Bei Konten von vor dem 20. November 2026 außerdem der Zeitpunkt');
      expect(text).toContain('nachdem wir sie in der Plattform archiviert haben');
      expect(text).toContain('siehe „Deine Zustimmung und deine Einwilligung“');
      expect(text).not.toContain('[Datum der Umstellung]');
    });

    it('Einladung: Konto bleibt, bis wir es löschen; ohne Passwort 30 Tage nach Ablauf des Links (#538, #730)', () => {
      const text = abschnitt('Konto aus einer Einladung');

      expect(text).toContain('Das Konto im Anmeldedienst bleibt, bis wir es löschen');
      expect(text).toContain('Ein Konto, für das nie ein Passwort festgelegt wurde');
      expect(text).toContain('oder du nach dem Öffnen des Links abgebrochen hast');
      // NIE_BENUTZTES_KONTO_TAGE und MAIL_GUELTIG_SEKUNDEN im Semantic-Service
      expect(text).toContain('löschen wir automatisch 30 Tage nach Ablauf des Links, also etwa 33 Tage nach dem Einlösen');
      expect(text).not.toContain('bis du oder wir es löschen');
      expect(text).not.toContain('Es bleibt ohne Passwort stehen');
    });

    it('Netzbegrünung: Angaben vom Anmeldedienst', () => {
      const text = abschnitt('Anmeldung über die Netzbegrünung');

      expect(text).toContain('erhält diese Plattform vom Anmeldedienst eine Kennung');
      expect(text).toContain('Das gilt für alle Anmeldewege');
    });

    it('Anmelde-Cookie: beide Anmeldewege (#738)', () => {
      const text = abschnitt('Anmelde-Cookie');
      expect(text).toContain('Das gilt für beide Anmeldewege: über die Netzbegrünung und mit einem Konto aus einer Einladung.');
      expect(text).toContain('nur beim Abmelden an den Anmeldedienst zurück');
      expect(text).toContain('Zugangs-Tokens enthält das Cookie nicht.');
      expect(text).not.toContain('selbst anlegen');
    });
  });

  describe('Teams über Einladungen', () => {
    it('Einladung: das Team nur mit ausdrücklicher Zustimmung, nie die Einladung', () => {
      const text = abschnitt('Konto aus einer Einladung');

      expect(text).toContain('Am Konto steht nicht, über welche Einladung es entstand');
      expect(text).toContain(
        'Nur wenn eine Einladung zu einem Team gehört und du angemeldet ausdrücklich zustimmst, speichern wir dein Team (siehe „Teams“), nicht aber die Einladung.'
      );
    });

    it('offene Team-Einladung: nur neu angelegtes Konto, befristet, mit Rechtsgrundlage, ohne Zufallszeichen', () => {
      expect(abschnitt('Konto aus einer Einladung').replace(/\s+/g, ' ')).toContain(
        'Gehört die Einladung zu einem Team und wird dabei dein Konto neu angelegt, merken wir uns an deinem ' +
          'Konto den Code der Einladung und bis wann, damit wir dich nach der Anmeldung fragen können, ob du ins ' +
          'Team willst. Andere sehen den Eintrag nicht, und im Admin-Bereich wird er nicht angezeigt; wer die ' +
          'Datenbank betreibt, könnte ihn technisch lesen. Wir löschen ihn, sobald du geantwortet hast, oder ' +
          'beim nächsten Anmelden, wenn sich die Frage erübrigt hat, sonst spätestens am 15. Tag nach dem ' +
          'Einlösen oder mit deinem Konto (in Sicherungskopien bleibt er bis zu deren Ablauf). ' +
          'Rechtsgrundlage ist Artikel 6 Absatz 1 Buchstabe b DSGVO.',
      );
      expect(ganzerText()).not.toContain('Zufallszeichen');
      expect(ganzerText().replace(/\s+/g, ' ')).toContain(
        'Eine Antwort zum Team, den Namen des Teams oder deine Nummer enthält er nicht.',
      );
    });

    it('Teams: was gespeichert wird, ohne Einladung, nur für dich, Admins nur die Zahl', () => {
      const text = abschnitt('Teams');

      expect(text).toContain(
        'deine Kennung, den Namen des Teams, deine laufende Nummer im Team und den Tag, an dem du beigetreten bist'
      );
      expect(text.replace(/\s+/g, ' ')).toContain('Welche Einladung du genutzt hast, speichern wir dabei nicht.');
      expect(text.replace(/\s+/g, ' ')).toContain(
        'Sagst du nein, speichern wir nichts davon und löschen den Vermerk an deinem Konto (siehe „Konto aus einer ' +
          'Einladung“). An der Einladung zählen wir wie sonst nur, wie oft sie eingelöst wurde.',
      );
      expect(text).toContain('Deine Teams siehst nur du, auf der Seite „Fortschritt“ im Reiter „Teams“.');
      expect(text).toContain('sehen je Team nur, wie viele dabei sind, keine Namen und keine Liste');
    });

    it('Teams: Dauer nennt den Ort, Reiter „Teams“ auf „Fortschritt“ (juristische Prüfung 28.11. und 01.12.2026)', () => {
      const text = abschnitt('Teams').replace(/\s+/g, ' ');

      expect(text).toContain(
        '(auf „Fortschritt“ im Reiter „Teams“, „Team verlassen“; damit widerrufst du die Einwilligung für dieses Team, und wir löschen den Eintrag sofort)'
      );
    });

    it('Teams: auch nach einer Gruppe, die zugestimmt hat; die Gruppe bekommt keine Daten', () => {
      const text = abschnitt('Teams').replace(/\s+/g, ' ');

      expect(text).toContain(
        'Manche Einladungen gehören zu einem Team, etwa einem Treffen, einem Ort oder einer Gruppe, die zugestimmt hat. Die Gruppe bekommt keine Daten über dich.'
      );
      expect(text).not.toContain('etwa einem Treffen oder einem Ort.');
    });

    it('Teams: eigene Einwilligung nach Art. 6 Abs. 1 lit. a und Art. 9 Abs. 2 lit. a, getrennt von den anderen', () => {
      const text = abschnitt('Teams');

      expect(text).toContain('Artikel 6 Absatz 1 Buchstabe a und Artikel 9 Absatz 2 Buchstabe a DSGVO');
      expect(text).toContain('Du gibst sie mit dem Knopf „Ja, speichert …“, nichts ist vorausgewählt.');
      expect(text).toContain('getrennt von der Einwilligung zu deiner Mitwirkung und von „Punkte und Meilensteine“');
      expect(text).toContain('mit der Kennung des Wortlauts und dem Zeitpunkt als Nachweis');
    });

    it('Teams: der Nachweis bleibt, solange du im Team bist, nicht bis zur Kontolöschung (25.11.2026)', () => {
      const text = abschnitt('Teams').replace(/\s+/g, ' ');

      expect(text).toContain(
        'Deine Antwort speichern wir mit der Kennung des Wortlauts und dem Zeitpunkt als Nachweis, solange du im Team bist.'
      );
      expect(text).not.toContain('als Nachweis, bis dein Konto gelöscht wird');
    });

    it('Teams: Zweck mit der Summe des Teams (25.11.2026)', () => {
      const text = abschnitt('Teams').replace(/\s+/g, ' ');

      expect(text).toContain(
        'Zweck: dir zu zeigen, in welchen Teams du dabei bist, und die Nummer in deinem Team zu vergeben und die Summe deines Teams zu bilden.'
      );
    });

    it('Teams: die Team-Summe mit derselben Einwilligung, mit Kommentaren und „Ja, gepostet“, noch nicht eingeschaltet (26.11.2026)', () => {
      const text = abschnitt('Teams').replace(/\s+/g, ' ');

      expect(text).toContain(
        'Diese Anzeige am Namen ist noch nicht eingeschaltet. ' +
          'Mit derselben Einwilligung darf die Zahl deiner Beiträge, Bewertungen und Kommentare und deiner Meldungen „Ja, gepostet“ in eine Summe deines Teams eingehen. ' +
          'Diese Summe sehen nur Mitglieder des Teams, nur für abgeschlossene Wochen, erst wenn mindestens fünf ' +
          'Mitglieder eingewilligt haben, gerundet und nie mit einzelnen Namen. ' +
          'Was schon in die Summe deines Teams eingegangen ist, bleibt nach ‚Team verlassen‘ als Zahl ohne Namen ' +
          'stehen; wir können es dir dann nicht mehr zuordnen. Die Team-Summe ist noch nicht eingeschaltet.'
      );
    });

    it('Teams: „Team verlassen“ löscht sofort, Nummer nicht neu, Sicherungskopien bis zum Ablauf', () => {
      const text = abschnitt('Teams');

      expect(text).toContain('„Team verlassen“');
      expect(text).toContain('wir löschen den Eintrag sofort');
      expect(text).toContain('Deine Nummer vergeben wir nicht neu.');
      expect(text).toContain('siehe „Sicherungskopien“');
    });

    it('Teams: die Anzeige am Namen ist noch nicht eingeschaltet und braucht eine eigene Frage', () => {
      const text = abschnitt('Teams');

      expect(text).toContain('fragen wir dich vorher gesondert');
      expect(text).toContain('Diese Anzeige am Namen ist noch nicht eingeschaltet.');
    });
  });

  describe('Suchvorgänge (#239, #289, #495)', () => {
    it('nennt den Tag statt eines Zeitpunkts und das Ende des Tages als Frist mit Tageszähler', () => {
      const text = abschnitt('Suchvorgänge');

      expect(text).toContain('den Tag (keine Uhrzeit)');
      expect(text).toContain('dieses nur bis zum Ende des Tages');
      expect(text).toContain('automatisch nach Ablauf ihres Tages');
      expect(text).not.toContain('nach 90 Tagen');
      expect(text).toContain(
        'je Tag nur, wie oft gesucht wurde, wie oft davon ohne Treffer und von wie vielen verschiedenen Pseudonymen',
      );
      expect(text).not.toContain('keine Löschfrist');
    });
  });

  describe('Tagespseudonym statt Kennung im Browser (#446)', () => {
    it('Suchvorgänge: Besucher über die IP-Adresse allein und einen täglich neuen, nicht gespeicherten Schlüssel', () => {
      const text = abschnitt('Suchvorgänge');

      expect(text).toContain('nichts in deinem Browser ab');
      expect(text).toContain('nur aus dem heutigen Datum und deiner IP-Adresse');
      // #495: kein User-Agent mehr im Pseudonym.
      expect(text).toContain('Die Bezeichnung deines Browsers (User-Agent) und andere Merkmale deines Geräts gehen nicht ein.');
      expect(text).toContain('hat deshalb an einem Tag dasselbe Pseudonym');
      expect(text).toContain('im Mobilfunknetz teilen sich oft viele Menschen eine Adresse');
      expect(text).toContain('wenige Minuten später noch einmal');
      expect(text).toContain('jeden Tag neu zufällig erzeugt, nur im Arbeitsspeicher hält und nirgends speichert');
      expect(text).toContain('Die IP-Adresse wird dabei weder gespeichert noch protokolliert');
      expect(text).not.toContain('Sitzungskennung');
      // Der Schlüssel wechselt mit der ersten Suche des neuen Tages, nicht um Mitternacht.
      expect(text).toContain('Mit der ersten Suche eines neuen Tages ersetzt er ihn');
      expect(text).not.toContain('mit dem Tag ist auch der Schlüssel weg');
      // "Kennung" ist im Glossar die Kontokennung, nicht der User-Agent.
      expect(text).not.toContain('Kennung deines Browsers');
      expect(text).toContain('siehe „Protokolldateien“');
    });

    it('Suchen ohne Treffer: Netzwechsel zählt neu, je Anschluss höchstens eine Person, auch mit anderem Browser', () => {
      const text = abschnitt('Suchen ohne Treffer');

      expect(text).toContain('anderes Netz');
      // #495: das Pseudonym selbst steht für den Anschluss; ein anderer Browser zählt nicht neu.
      expect(text).toContain('nur aus deinem Anschluss entsteht');
      expect(text).toContain('je Anschluss höchstens eine Person');
      expect(text).not.toContain('Zusätzlich merken wir uns');
      expect(text).toContain('Summe der Personen der einzelnen Tage');
      expect(text).toContain('als eine, auch mit verschiedenen Browsern');
      expect(text).not.toContain('anderen Browser</strong>');
      expect(text).not.toContain('anderen Browser oder');
      expect(text).not.toContain('neue Sitzungskennung');
    });

    it('Verwendung von Beiträgen: kein Pseudonym und kein Kontobezug', () => {
      const text = abschnitt('Verwendung von Beiträgen');

      expect(text).toContain('nicht ablesen, welches Konto einen Beitrag verwendet hat');
      expect(text).not.toContain('höchstens 30 Tage');
      // #495: der Prüfwert ohne Anmeldung nur aus dem Anschluss.
      expect(text).toContain('(ohne Anmeldung: vom selben Anschluss)');
      expect(text).not.toContain('mit demselben Browser');
      expect(text).not.toContain('und der Bezeichnung deines');
    });

    it('Meldungen: ohne Konto das Tagespseudonym, nur bis zum Abschluss', () => {
      const text = abschnitt('Meldungen von Beiträgen');

      expect(text).toContain('tritt an ihre Stelle dein Tagespseudonym');
      expect(text).toContain('Es bleibt nur, solange die Meldung offen ist');
      expect(text).toContain('mit dem Abschluss der Bearbeitung löschen wir es');
      expect(text).not.toContain('stehen also beide nebeneinander');
    });

    it('Speicherung auf deinem Gerät: keine Kennung zum Wiedererkennen, alte wird entfernt', () => {
      const text = abschnitt('Keine Kennung zum Wiedererkennen');

      expect(text).toContain('keine Kennung in deinem Browser ab');
      expect(text).toContain('aus deinem Browser entfernt');
    });
  });

  describe('Feedback (#343)', () => {
    it('nennt „Woher kennst du uns?“ am Einladungswunsch: Zweck und Einwilligung, Wortlaut Jura 23.12.2026', () => {
      const text = abschnitt('Feedback');

      expect(text).toContain(
        'Zweck: die Plattform verbessern, Rückfragen beantworten und, wenn du es uns bei einem Einladungswunsch ' +
          'freiwillig sagst, sehen, woher du uns kennst.',
      );
      expect(text).toContain(
        'daran, dir auf Wunsch zu antworten. Zeigt deine freiwillige Antwort beim Einladungswunsch deine politische ' +
          'Meinung oder Nähe, ist es deine ausdrückliche Einwilligung (Art. 9 Abs. 2 Buchst. a DSGVO); du kannst sie ' +
          'jederzeit widerrufen, dann löschen wir die Nachricht.',
      );
    });

    it('beschreibt Feedback ohne Kennung, nur für Admins, mit 180 Tagen Frist', () => {
      const text = abschnitt('Feedback');

      expect(text).toContain('auch ohne Konto');
      // „Hinweis geben“ mit „Fehler oder Idee“ geht ins Feedback, ohne Kontaktangabe (Jura 17.12.2026)
      expect(text).toContain(
        'Über den Knopf „Feedback“ oder über „Melden“ im Menü „⋮“ einer Karte (Wahl „Fehler oder Idee zur Verbesserung“) ' +
          'kannst du uns, auch ohne Konto, eine Nachricht zur Plattform schicken. Über „Feedback“ kannst du außerdem ' +
          'eine Kontaktangabe hinterlassen, wenn du eine Antwort möchtest.',
      );
      expect(text).toContain('Wir speichern dazu weder deine Kennung noch eine Sitzungskennung');
      expect(text).toContain('der Tag des Eingangs');
      expect(text).toContain('nur Administratorinnen und Administratoren');
      expect(text).toContain('nach 180 Tagen automatisch');
    });
  });

  describe('Einwürfe in den Fangkorb', () => {
    it('nennt keine Screenshots und statt „verarbeitende Person“ die Person, die den Einwurf verknüpft hat', () => {
      const text = abschnitt('Einwürfe in den Fangkorb');

      expect(ganzerText()).not.toContain('Screenshot');
      expect(ganzerText()).not.toContain('verarbeitenden Person');
      expect(text).toContain('die Kennung der Person, die den Einwurf mit einem Beitrag verknüpft hat');
    });

    it('sagt, dass der Fangkorb ohne Anmeldung nicht erreichbar ist und die Startseite nur grobe Wochenzahlen zeigt', () => {
      const text = abschnitt('Einwürfe in den Fangkorb').replace(/\s+/g, ' ');

      expect(text).toContain(
        'Ohne Anmeldung ist der Fangkorb nicht erreichbar; die Startseite zeigt nur grobe Wochenzahlen (siehe ‚Startseite‘).',
      );
    });

    it('nennt die Zeitpunkte an Sätzen und an der Verknüpfung', () => {
      const text = abschnitt('Einwürfe in den Fangkorb');

      expect(text).toContain('mit der Kennung der Person, die sie gespeichert hat, und dem Zeitpunkt');
      expect(text).toContain('der Zeitpunkt dieser Verknüpfung');
    });

    it('sagt, dass Sätze an fremden Einwürfen nach einer Kontolöschung bleiben und „ehemalige Person“ zeigen', () => {
      const text = abschnitt('Einwürfe in den Fangkorb');

      expect(text).toContain('Deine Sätze an Einwürfen anderer bleiben stehen');
      expect(text).toContain('„ehemalige Person“');
    });

    /** Kette am fertigen Beitrag (seit v0.9.17): Wortlaut der juristischen Prüfung, zeichengenau. */
    it('nennt die Kette am Beitrag direkt nach den Anzeigenamen an den Sätzen', () => {
      const text = abschnitt('Einwürfe in den Fangkorb').replace(/\s+/g, ' ');

      expect(text).toContain(
        'jeweils mit dem Anzeigenamen der Person, die sie gespeichert hat. ' +
          'Ist aus einem Einwurf ein Beitrag entstanden, zeigt die Seite dieses Beitrags angemeldeten ' +
          'Mitwirkenden dieselben Anzeigenamen als Kette: wer den Einwurf gefunden, wer ihn auf den Punkt ' +
          'gebracht und wer ihn ausformuliert hat (Artikel 9 Absatz 2 Buchstabe a DSGVO, deine Einwilligung). ' +
          'Die Kennungen sehen nur Administratorinnen und Administratoren.',
      );
    });
  });

  describe('Kontolöschung (#278)', () => {
    it('nennt die Liste gelöschter Konten für Netzbegrünung-Login und Konto aus einer Einladung, von Hand gepflegt', () => {
      const text = abschnitt('Deine Rechte');

      expect(text).toContain('Hast du dich über die Netzbegrünung oder mit einem Konto aus einer Einladung angemeldet');
      expect(text).toContain('Liste gelöschter Konten');
      expect(text).toContain('von Hand wieder aus');
      expect(text).toContain('in der Regel 14 Tage nach der Kontolöschung');
      expect(ganzerText()).not.toContain('Sperrliste');
    });

    it('zählt die gespeicherte Zahl der Rückmeldung zu dem, was mit dem Konto geht', () => {
      expect(abschnitt('Deine Rechte')).toContain('die gespeicherte Zahl für die Rückmeldung zur Nutzung');
    });
  });

  describe('Protokolldateien (#275)', () => {
    it('nennt für die Anwendung den Pfad ohne Suchtext und keine verweisende Seite', () => {
      const text = abschnitt('Zugriffe innerhalb der Anwendung');

      expect(text).toContain('ohne Suchtext und sonstige Zusätze in der Adresse');
      expect(text).toContain('aber nicht die verweisende Seite');
      expect(text).toContain('Für Suchen und für Aufrufe der Ergebnisseite schreibt er gar keine Zeile');
    });

    it('nimmt ältere Zeilen von der Zusage aus, dass keine Suchtexte darin stehen', () => {
      expect(abschnitt('Protokolle der Anwendung')).toContain('Ausnahme');
    });
  });

  describe('Rückschlüsse auf die politische Haltung (Art. 9, Entscheidung 29.10.2026)', () => {
    it('nennt Art. 9 und keine Auswertung nach politischer Haltung', () => {
      const text = abschnitt('Rückschlüsse auf deine politische Haltung');

      expect(text).toContain('Artikel 9 DSGVO');
      expect(text).toContain('Wir werten deine Mitwirkung nicht danach aus, welche politische Haltung du hast');
    });

    it('Art.-9-Einwilligung: Rechtsgrundlage lit. a, Zeitpunkt und Kennung des Wortlauts (#557)', () => {
      const text = abschnitt('Rückschlüsse auf deine politische Haltung');

      expect(text).toContain('Artikel 9 Absatz 2 Buchstabe a DSGVO');
      expect(text).toContain('eigenes Häkchen, getrennt von den Nutzungsbedingungen und nicht vorbelegt');
      expect(text).toContain('den Zeitpunkt und die Kennung des Wortlauts');
      expect(text).toContain('sein Stand-Datum, bei einem zweiten Wortlaut vom selben Tag mit einem Buchstaben dahinter');
      expect(text).toContain('Ohne Einwilligung kannst du suchen und lesen, aber nichts beitragen und nichts bewerten');
    });

    it('Zustimmung zu den NB: eigenes Häkchen, Vertrag lit. b, Nachweis lit. f, bis zur Kontolöschung (0.9.8)', () => {
      const text = abschnitt('Rückschlüsse auf deine politische Haltung');

      expect(text).toContain('Deine Zustimmung und deine Einwilligung');
      expect(text).toContain('zwei Dinge, getrennt und mit je einem eigenen Häkchen, keins vorbelegt');
      expect(text).toContain('Die Zustimmung zu den Nutzungsbedingungen ist ein Vertrag (Rechtsgrundlage Art. 6 Abs. 1 lit. b DSGVO)');
      expect(text).toContain('den Zeitpunkt und den Stand der Nutzungsbedingungen, dem du zugestimmt hast');
      expect(text).toContain('(Art. 6 Abs. 1 lit. f DSGVO)');
      expect(text).toContain('Deine Zustimmungen zu den Nutzungsbedingungen bleiben ebenso bis zur Löschung deines Kontos');
      expect(normalisiert(seite.textContent)).not.toContain('(siehe „Deine Einwilligung“)');
    });

    it('Art.-9-Einwilligung: Widerruf im Profilmenü, Folgen und Dauer bis zur Kontolöschung (#557)', () => {
      const text = abschnitt('Rückschlüsse auf deine politische Haltung');

      expect(text).toContain('Widerrufen kannst du jederzeit im Profilmenü unter „Datenschutz-Einstellungen“');
      expect(text).toContain('nichts mehr beitragen und nichts bewerten, und deine Bewertungen löschen wir');
      expect(text).not.toContain('Was du sonst gespeichert hast, bleibt, bis du es löschst');
      expect(text).not.toContain('Was du schon gespeichert hast, bleibt');
      expect(text).toContain('was bis zum Widerruf geschehen ist, bleibt rechtmäßig');
      expect(text).toContain('Deine Einwilligungen, auch widerrufene, bleiben bis zur Löschung deines Kontos');
      expect(abschnitt('Deine Rechte')).toContain('deine Einwilligungen samt Widerrufen und die Muster-Hinweise, die dein Konto nennen');
    });

    it('Art.-9-Einwilligung: der Widerruf legt einen Löschauftrag an, binnen sieben Tagen (DSFA R9b)', () => {
      const text = abschnitt('Rückschlüsse auf deine politische Haltung');

      expect(text).toContain('Innerhalb von sieben Tagen lösen wir auch deine Beiträge, Einwürfe und Sätze von dir');
      // Widerrufe vor dem Einspielen: Frist ab dem Einspielen. Bis zum Release steht der Platzhalter,
      // danach ein Datum (docs/DEPLOYMENT.md, Releases); bei Tags prüft scripts/release_platzhalter.py,
      // dass der Platzhalter ersetzt ist.
      expect(text).toMatch(WIDERRUF_VOR_DEM_EINSPIELEN);
      expect(text).toContain('zeigen statt deines Namens „ehemalige Person“, deine Einwürfe löschen wir');
      expect(text).toContain('Dafür legen wir einen Löschauftrag an: deine Kennung, der Zeitpunkt deines Widerrufs und die Frist');
      expect(text).toContain('Einen erledigten Löschauftrag löschen wir ein Jahr nach der Erledigung, mit deinem Konto sofort');
      expect(text).toContain('Dein Konto bleibt');
      expect(text).toContain('fragen wir dich beim nächsten Besuch neu; deine frühere Einwilligung zählt dann nicht mehr');
      // Neue Einwilligung vor der Ausfuehrung (Entscheidung Maintainer, 13.11.2026)
      expect(text).toContain('was du danach beiträgst, erfasst ein noch offener Löschauftrag nicht');
      expect(abschnitt('Beiträge, die du einstellst')).toContain('Widerrufst du deine Art.-9-Einwilligung, ersetzen wir deine Kennung ebenso, innerhalb von sieben Tagen');
      expect(abschnitt('Einwürfe in den Fangkorb')).toContain('Widerrufst du deine Art.-9-Einwilligung, tun wir dasselbe innerhalb von sieben Tagen');
    });

    it('Satz zu Widerrufen vor dem Einspielen: Platzhalter oder echtes Datum, sonst nichts', () => {
      const satz = (tag: string) =>
        `Wer vor dem ${tag} widerrufen hat, dessen Beiträge, Einwürfe und Sätze lösen wir innerhalb von sieben Tagen ab diesem Tag von ihm.`;

      expect(satz('[Datum des Einspielens]')).toMatch(WIDERRUF_VOR_DEM_EINSPIELEN);
      expect(satz('1. Dezember 2026')).toMatch(WIDERRUF_VOR_DEM_EINSPIELEN);
      expect(satz('[Datum]')).not.toMatch(WIDERRUF_VOR_DEM_EINSPIELEN);
      expect(satz('Dezember 2026')).not.toMatch(WIDERRUF_VOR_DEM_EINSPIELEN);
    });
  });

  describe('Weitere Korrekturen am Ist-Stand', () => {
    it('Verwendung: nicht gespeichert wird der User-Agent', () => {
      expect(abschnitt('Verwendung von Beiträgen')).toContain('die genaue Bezeichnung deines Browsers (User-Agent)');
    });

    it('Gerätespeicher: kein Kennzahlen-Eintrag, dafür Fangkorb-Filter, Teilen-Menü und Service Worker', () => {
      const text = abschnitt('Weitere Einträge');

      expect(text).not.toContain('Kennzahlen');
      expect(text).toContain('deine Filter im Fangkorb');
      expect(text).toContain('Teilen-Menü');
      expect(text).toContain('Service Worker');
    });

    it('Gerätespeicher: der Merker für das Neuladen nach einer neuen Version (neue-version.ts)', () => {
      const text = abschnitt('Weitere Einträge').replace(/\s+/g, ' ');

      expect(text).toContain(
        'den Zeitpunkt, zu dem die Seite wegen einer neuen Version von Gut gesagt von selbst neu geladen hat ' +
          '(nur ein Merker, damit das nicht in einer Schleife geschieht; er gilt nur zehn Minuten)',
      );
    });

    it('Gerätespeicher: der angefangene Kommentar bis zum Tabschluss, höchstens eine Stunde (E1, 14.11.2026), mit Schlüssel (Jura 09.12.)', () => {
      const text = abschnitt('Im Browser gespeichert').replace(/\s+/g, ' ');

      expect(text).toContain(
        'Schreibst du einen Kommentar und wechselst kurz in eine andere App oder auf eine andere Seite, merkt sich ' +
          'dein Browser unter dem festen Schlüssel „gutgesagt-kommentar-entwurf“ im Speicher dieses Tabs (sessionStorage) den ' +
          'angefangenen Kommentar bis zum Schließen des Tabs, höchstens eine Stunde lang: Titel, Text, Kurz- und ' +
          'Langfassung, Zweck und Stil, die Aussage, auf die er antwortet, und einen Prüfwert, der ihn deinem Konto ' +
          'zuordnet, nicht deinen Namen. Wir löschen ihn, sobald du den Kommentar speicherst, das Formular leerst, ' +
          'dich abmeldest oder deine Einwilligung widerrufst. Er verlässt dein Gerät nicht von selbst.',
      );
    });

    it('Gerätespeicher: das Profilbild liegt nur nach eigener Wahl im Browser, bis zum Zurücksetzen (#437)', () => {
      const text = abschnitt('Weitere Einträge');

      expect(text).not.toContain('das Profilbild, das dir angezeigt wird');
      expect(text).toContain('wenn du es selbst wählst');
      expect(text).toContain('bis du die Wahl zurücksetzt');
      expect(text).toContain('Ohne eigene Wahl speichern wir nichts');
    });

    it('Gerätespeicher: der Merker einer Einladung mit Team, höchstens drei Tage, ohne Antwort (team-merker.ts)', () => {
      const text = abschnitt('Weitere Einträge').replace(/\s+/g, ' ');

      expect(text).toContain(
        'Schickst du das Formular einer Einladung zu einem Team ab, merkt sich dein Browser, auch über das Schließen ' +
          'des Tabs hinaus, den Code der Einladung und bis wann der Eintrag gilt. ' +
          'So können wir dich nach der Anmeldung auch dann fragen, wenn es zu deiner Adresse schon ein Konto gab.'
      );
      expect(text).toContain('Eine Antwort zum Team, den Namen des Teams oder deine Nummer enthält er nicht.');
      expect(text).toContain('Ebenso merkt er sich den Code, wenn du dich zum Beitreten erst anmelden willst.');
      expect(text).toContain('Er gilt höchstens drei Tage, so lange wie der Link in der Mail.');
      expect(text).toContain(
        'Wir löschen ihn, sobald du zum Team nein gesagt hast oder dein Beitritt gespeichert ist, ' +
          'wir dich aus dem Vermerk an deinem Konto fragen, wir sehen, dass du schon im Team bist, oder wir dir angemeldet sagen, dass die Einladung nicht mehr gilt, ' +
          'und einen abgelaufenen Eintrag beim nächsten Aufruf der Einladung (§ 25 Abs. 2 Nr. 2 TDDDG).'
      );
      expect(text).toContain(
        'Wir löschen ihn auch, wenn du dich abmeldest oder sich in diesem Browser ein anderes Konto anmeldet.'
      );
      expect(text).toContain(
        'Öffnest du eine Einladung, steht ihr Code außerdem im Verlaufseintrag dieses Tabs, damit er beim Neuladen ' +
          'und bei „Zurück“ nicht verloren geht. Sagst du zum Team nein oder fügst du einen anderen Link ein, ' +
          'nehmen wir ihn aus dem gerade geöffneten Verlaufseintrag; sonst, auch in früheren Einträgen dieses Tabs, ' +
          'bleibt er, solange dein Browser den Verlauf dieses Tabs behält, ' +
          'also auch, wenn du den Tab wiederherstellst (§ 25 Abs. 2 Nr. 2 TDDDG).'
      );
    });

    it('Gerätespeicher: Willkommen und Punkt am Plus als zwei Vermerke ohne Übertragung (#516, Entwurf Jura 16.12.2026)', () => {
      const text = abschnitt('Weitere Einträge');

      expect(text.replace(/\s+/g, ' ')).toContain('Damit das Willkommen beim ersten Besuch und der Punkt am Plus nicht jedes Mal wiederkommen, merkt sich dein Browser, ob du das Willkommen beantwortet und „Beitragen“ schon geöffnet hast. Hast du das Willkommen gesehen, gilt es auch mit deiner ersten Suche oder deinem ersten Kopieren als beantwortet. Das sind zwei Vermerke ohne Angaben über dich. Aus früheren Versionen können vier weitere Vermerke zu früheren Rundgängen und Hinweisen in deinem Browser stehen; die App schreibt und liest sie nicht mehr. Sie bleiben auch über das Schließen hinaus, bis du die Websitedaten dieser Seite löschst. Sie gehen nicht an uns und werden nicht gezählt.');
    });


    it('kein KI-Vorschlag für Bildunterschriften mehr, also auch kein Anbieter in den USA (#393)', () => {
      const text = abschnitt('Keine Übermittlung außerhalb der EU');

      expect(text).toContain('Wir setzen keinen Sprach- oder Bilderkennungsdienst eines Anbieters außerhalb der EU ein.');
      expect(text).not.toContain('Vorschlag für die Unterschrift');
      expect(text).not.toContain('KI-Anbieter');
    });
  });

  describe('Meldungen nach Art. 16 DSA (#438)', () => {
    it('nennt Name, E-Mail-Adresse und Erklärung guten Glaubens und wofür die Adresse dient', () => {
      const text = abschnitt('Meldungen von Beiträgen');

      expect(text).toContain('deine Erklärung, in gutem Glauben zu melden');
      expect(text).toContain('dein Name und deine E-Mail-Adresse, falls du sie angibst');
      expect(text).toContain('Name und E-Mail-Adresse sind freiwillig');
      expect(text).toContain('teilen wir dir unsere Entscheidung über die Meldung mit');
      expect(text).toContain('Artikel 16 Absatz 5 DSA');
      // #493: die Adresse dient auch der Eingangsbestätigung per Mail (Art. 16 Abs. 4 DSA).
      expect(text).toContain('Gleich nach der Meldung bestätigen wir dir den Eingang');
      expect(text).toContain('Artikel 16 Absatz 4 DSA');
      expect(text).not.toContain('nur, um dir unsere Entscheidung');
      // Der Satz zu Name und E-Mail-Adresse steht hinter dem zu den Kennungen, damit
      // sich „beide“ nicht auf sie beziehen lässt.
      expect(text).not.toContain('stehen also beide nebeneinander');
    });
  });

  describe('Bilder von fremden Servern (#447)', () => {
    it('sagt, dass der Browser ein fremdes Bild erst auf Klick lädt und ohne Klick nichts an den Server geht', () => {
      const text = abschnitt('Bilder von fremden Servern');

      expect(text).toContain('Platzhalter „Bild laden“');
      expect(text).toContain('Erst wenn du darauf klickst, lädt dein Browser dieses eine Bild');
      expect(text).toContain('Ohne deinen Klick erfährt der fremde Server nichts von dir');
      expect(text).toContain('Den Klick merken wir uns nicht');
      expect(text).toContain('ohne Konto');
      expect(text).toContain('Artikel 6 Absatz 1 Buchstabe f DSGVO');
      expect(text).not.toContain('Dein Browser lädt sie direkt von dem fremden Server');
    });

    it('nennt den Klick auch beim Abruf außerhalb der EU', () => {
      expect(abschnitt('Keine Übermittlung außerhalb der EU')).toContain('erst nach deinem Klick auf „Bild laden“');
    });

    it('nennt die Mitverantwortung für die Übermittlung an den fremden Server (EuGH C-40/17)', () => {
      const text = abschnitt('Keine Übermittlung außerhalb der EU');
      expect(text).toContain('Für das Einbinden und damit für die Übermittlung deiner IP-Adresse an den fremden Server sind wir mitverantwortlich');
      expect(text).toContain('was der fremde Server danach mit den Daten macht, verantwortet sein Betreiber');
      expect(ganzerText()).not.toContain('Diesen Abruf richtet dein Browser aus, nicht wir');
    });
  });

  describe('Zuletzt von dir genutzt (Jura 28.11.2026, ohne Schalter)', () => {
    const WORTLAUT =
      'Kopierst oder teilst du eine Antwort, während du angemeldet bist, merkt sich dein Browser unter dem festen Schlüssel „gutgesagt-zuletzt-genutzt“, welche Antworten das waren, höchstens die letzten zehn, damit du sie unter „Meine Antworten“ in der Liste „Zuletzt von dir genutzt“ wiederfindest (§ 25 Abs. 2 Nr. 2 TDDDG, für diese von dir genutzte Funktion). Der Eintrag enthält nur die Nummern der Antworten und den Tag, keine Kennung von dir und keinen Prüfwert, und geht nicht an uns. Um die Liste anzuzeigen, ruft dein Browser die Antworten bei uns ab wie beim normalen Lesen; welche Antworten auf deiner Liste stehen, speichern wir dabei nicht. Wir löschen ihn beim Abmelden, beim nächsten Anmelden und wenn du deine Einwilligung widerrufst, Einträge älter als 14 Tage verwerfen wir von selbst. Unter „Meine Antworten“ kannst du die Liste mit „Liste leeren“ jederzeit selbst leeren; alles zusammen löschst du auch mit den Websitedaten dieser Seite. Ohne Anmeldung speichern wir dafür nichts.';

    function mitMerker(aktiv: boolean): string {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [DatenschutzComponent],
        providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: ZULETZT_GENUTZT_MERKER, useValue: aktiv }],
      });
      const fixture = TestBed.createComponent(DatenschutzComponent);
      fixture.detectChanges();
      return normalisiert((fixture.nativeElement as HTMLElement).textContent);
    }

    it('nennt mit Merker den Absatz im Wortlaut von Jura', () => {
      expect(mitMerker(true)).toContain(WORTLAUT);
    });

    it('lässt ihn mit Not-Aus weg', () => {
      expect(mitMerker(false)).not.toContain('gutgesagt-zuletzt-genutzt');
    });
  });

  describe('Themen gemeinsam zuordnen (Jura 23.12.2026)', () => {
    let seiteThemen: ComponentFixture<DatenschutzComponent>;

    function mit(an: string[]): HTMLElement {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [DatenschutzComponent],
        providers: [
          provideRouter([]),
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(an.includes(name)) }) },
        ],
      });
      seiteThemen = TestBed.createComponent(DatenschutzComponent);
      seiteThemen.detectChanges();
      return seiteThemen.nativeElement as HTMLElement;
    }
    const text = (e: HTMLElement, id: string) => e.querySelector(`[data-testid="${id}"]`)?.textContent ?? null;

    it('mit Schalter: eigener Absatz, und die Themen-Runde verweist auf ihn statt „nicht, wer sie gewählt hat“', () => {
      const e = mit(['themen_gemeinsam', 'sortierrunde', 'spielgefuehl_buehne']);

      expect(text(e, 'dse-themen-gemeinsam')).toContain('speichern wir zu deinem Konto');
      expect(text(e, 'dse-themen-gemeinsam')).toContain('nach 400 Tagen');
      expect(text(e, 'dse-sortierrunde')).toContain('Themen zu Aussagen');
      expect(text(e, 'dse-sortierrunde')).not.toContain('nicht, wer');
      expect(text(e, 'dse-themen-punkte')).toContain('nur deine erste Wahl');
      expect(text(e, 'dse-themen-gemeinsam')).toContain('deine erste Wahl und ob die Aussage da noch kein Thema hatte');
      expect(text(e, 'dse-themen-punkte')).toContain('fällt der Punkt wieder weg');
      expect(text(e, 'dse-themen-aus')).toBeNull();
      expect(e.textContent).toContain('und deinen Themen-Wahlen');
    });

    it('nach dem Ausschalten bleibt der Absatz, solange Wahlen gespeichert sind', () => {
      for (const gespeichert of [true, false]) {
        const e = mit([]);
        TestBed.inject(HttpTestingController).expectOne(THEMEN_DATENSCHUTZ_URL).flush({ gespeichert });
        seiteThemen.detectChanges();
        expect(text(e, 'dse-themen-gemeinsam') !== null).toBe(gespeichert);
        expect(text(e, 'dse-themen-aus')?.includes('Zurzeit kann niemand Themen wählen') ?? false).toBe(gespeichert);
      }
    });

    it('ohne Schalter wie bisher', () => {
      const e = mit(['sortierrunde', 'spielgefuehl_buehne']);

      expect(text(e, 'dse-themen-gemeinsam')).toBeNull();
      expect(text(e, 'dse-themen-punkte')).toBeNull();
      expect(text(e, 'dse-sortierrunde')).not.toContain('Themen zu Aussagen');
    });
  });

  describe('Merker der Meilensteine (#351, § 25 TDDDG geprüft 13.11.2026)', () => {
    function mitMerker(aktiv: boolean): string {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [DatenschutzComponent],
        providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: MEILENSTEIN_MERKER, useValue: aktiv }],
      });
      const fixture = TestBed.createComponent(DatenschutzComponent);
      fixture.detectChanges();
      return normalisiert((fixture.nativeElement as HTMLElement).textContent);
    }

    it('beschreibt mit Merker Hinweis und Browser-Vermerk im freigegebenen Wortlaut', () => {
      const text = mitMerker(true);

      expect(text).toContain('nach dem Anmelden gilt, was du bis dahin erreicht hast, still als gesehen');
      expect(text).toContain(
        'Damit ein Hinweis zu deinen Meilensteinen nur einmal erscheint, merkt sich dein Browser, welche du schon gesehen hast. ' +
          'Der Vermerk enthält keine Angaben über dich, geht nicht an uns und wird beim Abmelden und beim nächsten Anmelden gelöscht.',
      );
      expect(text).not.toContain('Prüfwert deiner Kennung');
    });

    it('lässt beides weg, wenn der Merker ausgeschaltet ist', () => {
      const text = mitMerker(false);

      expect(text).not.toContain('merkt sich nur dein Browser');
      expect(text).not.toContain('Damit ein Hinweis zu deinen Meilensteinen nur einmal erscheint');
    });
  });

  describe('Wegmarken auf dem Gerät (Jura-Endfassung 28.11.2026)', () => {
    const ABSATZ =
      'Spielst du beim Spielgefühl mit (ab ‚Nur für mich‘), merkt sich dein Browser unter dem festen Schlüssel ' +
      '„gutgesagt-wegmarken-geraet“, ob du die Momente ‚Erste Antwort gepostet‘ (nach deinem ersten ‚Ja, gepostet‘, ' +
      'während du angemeldet bist) und ‚Neugier befriedigt‘ (nach dem letzten Schritt eines Rundgangs) erreicht hast, ' +
      'damit sie dir als Medaillon bleiben. Der Eintrag enthält nur das, keine Kennung und keinen Prüfwert, und geht ' +
      'nicht an uns. Wir löschen ihn beim An- und Abmelden, wenn du das Spielgefühl ausschaltest und wenn du deine ' +
      'Einwilligung widerrufst. Gleich löschen kannst du ihn mit den Websitedaten dieser Seite. Ohne Anmeldung oder ' +
      'ohne Spielgefühl speichern wir dafür nichts.';

    function mitSchalter(aktiv: boolean): HTMLElement {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [DatenschutzComponent],
        providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: WEGMARKEN_GERAET, useValue: aktiv }],
      });
      const fixture = TestBed.createComponent(DatenschutzComponent);
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    it('Not-Aus an: der Absatz wörtlich, vor dem Absatz zum Meilenstein-Merker', () => {
      const element = mitSchalter(true);
      const absatz = element.querySelector('[data-testid="dse-wegmarken-geraet"]');
      expect(normalisiert(absatz?.textContent ?? '')).toBe(ABSATZ);
      expect(normalisiert(absatz?.nextElementSibling?.textContent ?? '')).toContain(
        'Damit ein Hinweis zu deinen Meilensteinen nur einmal erscheint',
      );
    });

    it('Not-Aus aus: kein Absatz, kein Schlüssel in der Erklärung', () => {
      const element = mitSchalter(false);
      expect(element.querySelector('[data-testid="dse-wegmarken-geraet"]')).toBeNull();
      expect(element.textContent).not.toContain('gutgesagt-wegmarken-geraet');
      expect(element.textContent).not.toContain('Neugier befriedigt');
    });
  });

  describe('Merker des Hinweises zum Home-Bildschirm (14.11.2026)', () => {
    const ABSATZ =
      'Auf iPhone und iPad zeigen wir einen Hinweis, wie du Gut gesagt auf deinen Home-Bildschirm legst, ' +
      'und in Browsern, die das Installieren als App anbieten (etwa Chrome oder Edge), beim Angebot, Gut gesagt als App zu installieren. ' +
      'Blendest du ihn aus, merkt sich dein Browser das, damit er nicht wiederkommt. Der Vermerk enthält ' +
      'keine Angaben über dich, bleibt auch über das Schließen hinaus, bis du die Websitedaten dieser Seite ' +
      'löschst, und geht nicht an uns.';

    function mitMerker(aktiv: boolean): string {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [DatenschutzComponent],
        providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: HOME_HINWEIS_MERKER, useValue: aktiv }],
      });
      const fixture = TestBed.createComponent(DatenschutzComponent);
      fixture.detectChanges();
      return normalisiert((fixture.nativeElement as HTMLElement).textContent);
    }

    it('Schalter aus: kein Absatz, die zwei Vermerke wie bisher', () => {
      const text = mitMerker(false);
      expect(text).not.toContain('Auf iPhone und iPad zeigen wir einen Hinweis');
      expect(text).toContain('schon geöffnet hast. Hast du das Willkommen gesehen, gilt es auch mit deiner ersten Suche oder deinem ersten Kopieren als beantwortet. Das sind zwei Vermerke ohne Angaben über dich.');
    });

    it('Schalter an: der Absatz im freigegebenen Wortlaut, der Satz zu den zwei Vermerken bleibt', () => {
      const text = mitMerker(true);
      expect(text).toContain(ABSATZ);
      expect(text).toContain('schon geöffnet hast. Hast du das Willkommen gesehen, gilt es auch mit deiner ersten Suche oder deinem ersten Kopieren als beantwortet. Das sind zwei Vermerke ohne Angaben über dich.');
    });
  });

  describe('Ton bei Erfolgen (#787)', () => {
    it('steht immer unter „Speicherung auf deinem Gerät“, unabhängig von Schalter und Browserzustand', () => {
      localStorage.removeItem(FEIER_TON_SCHLUESSEL);
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ imports: [DatenschutzComponent], providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
      const fixture = TestBed.createComponent(DatenschutzComponent);
      fixture.detectChanges();
      const text = abschnittIn(fixture.nativeElement as HTMLElement, 'Weitere Einträge');
      expect(text).toContain(`unter dem Schlüssel „${FEIER_TON_SCHLUESSEL}“`);
      expect(text).toContain('Der Eintrag enthält nur, dass der Ton an ist, und keine Angaben über dich');
      expect(text).toContain('schaltest du ihn wieder aus, löschen wir den Eintrag');
      expect(text).toContain('bis du ihn änderst');
    });
  });
});

/**
 * Paket Spielgefühl (spielgefuehl_buehne: Punkte, Spielgefühl als eine Frage, Rangliste;
 * Schalter-Umbau 27.11.): ersetzt die Einwilligungsteile.
 */
describe('DatenschutzComponent: Spielgefühl', () => {
  const ALLE = ['spielgefuehl_buehne'];
  function seiteMit(an: boolean | string[], wegmarkenGeraet = true): HTMLElement {
    const namen = an === true ? ALLE : an === false ? [] : an;
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(namen.includes(name)) }) },
        { provide: WEGMARKEN_GERAET, useValue: wegmarkenGeraet },
      ],
    });
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('Spielgefühl an, Not-Aus Gerätespeicher aus: Abzeichen-Satz ohne die beiden auf dem Gerät', () => {
    const punkte = abschnittIn(seiteMit(true, false), 'Punkte');

    expect(punkte).toContain(
      'deine Abzeichen zeigen wir nur in der Rangliste, wenn du mitspielst, als Zahl aller deiner erreichten Meilensteine, ' +
        'auch der für dein eigenes Tun.',
    );
    expect(punkte).not.toContain('ohne die beiden auf deinem Gerät');
    expect(punkte).not.toContain('Dazu kommen');
  });

  it('Schalter aus: bisherige Einwilligungen, kein Absatz „Spielgefühl“', () => {
    const seite = seiteMit(false);

    expect(seite.querySelector('[data-testid="dse-spielgefuehl"]')).toBeNull();
    expect(abschnittIn(seite, 'Punkte')).toContain('Abzeichen an deinem Namen.');
    // Jura 09.12.: der richtige Ort, nicht „Meine Beiträge“
    expect(abschnittIn(seite, 'Punkte')).toContain(
      'ändern kannst du deine Antwort jederzeit auf der Seite „Fortschritt“ im Reiter „Meilensteine“, ' +
        'ausschalten auch im Profilmenü unter „Datenschutz-Einstellungen“',
    );
    expect(abschnittIn(seite, 'Punkte')).toContain('ohne deine Einwilligung „Punkte und Meilensteine“ gibt es keine, auch keine für dein eigenes Tun');
    expect(abschnittIn(seite, 'Punkte')).toContain('nur diese Zahl und ohne die Meilensteine für dein eigenes Tun');
    expect(abschnittIn(seite, 'Punkte')).not.toContain('Wegmarke');
    expect(seite.querySelector('[data-testid="dse-rangliste-platzhalter"]')).not.toBeNull();
    expect(abschnittIn(seite, 'Punkte')).toContain('deine eigene, freiwillige Einwilligung „Punkte und Meilensteine“');
  });

  it('Schalter an: Absatz „Spielgefühl“ statt Abzeichen am Namen, Rangliste und Einwilligung „Punkte“', () => {
    const seite = seiteMit(true);
    const punkte = abschnittIn(seite, 'Punkte');

    expect(seite.querySelector('#spielgefuehl')).not.toBeNull();
    expect(punkte).toContain('Spielgefühl. Du wählst selbst, ob und wie du mitspielst:');
    expect(punkte).not.toContain('in drei Stufen');
    expect(punkte).toContain('also deinem Anzeigenamen oder einem zufällig vergebenen Ranglistennamen');
    expect(punkte).toContain('Abzeichen zeigen wir nirgends sonst');
    expect(punkte).toContain('Rechtsgrundlage: siehe „Spielgefühl“ oben');
    expect(punkte).not.toContain('Abzeichen an deinem Namen.');
    expect(punkte).toContain('und mit deiner Stufe gilt auch der Schutz gegen Absprachen (unten)');
    expect(punkte).toContain(
      'deine Abzeichen zeigen wir nur in der Rangliste, wenn du mitspielst, als Zahl aller deiner erreichten Meilensteine, ' +
        'auch der für dein eigenes Tun, ohne die beiden auf deinem Gerät. Dazu kommen die Meilensteine „Erste Antwort gepostet“ ' +
        'und „Neugier befriedigt“ (diese beiden nur auf deinem Gerät, siehe ‚Speicherung auf deinem Gerät‘).',
    );
    expect(punkte).toContain('Für dein eigenes Tun: dein erster Einwurf,');
    expect(punkte).toContain(
      'ohne die Stufe ‚Nur für mich‘ oder ‚In der Saison-Rangliste mitspielen‘ beim Spielgefühl gibt es keine, auch keine für dein eigenes Tun',
    );
    expect(punkte).not.toContain('Wegmarke');
    expect(punkte).not.toContain('ohne deine Einwilligung „Punkte und Meilensteine“ gibt es keine');
    expect(punkte).toContain('Muster-Hinweis');
    expect(seite.querySelector('[data-testid="dse-rangliste-platzhalter"]')).toBeNull();
    expect(punkte).not.toContain('deine eigene, freiwillige Einwilligung „Punkte und Meilensteine“');
    // Die Rechenregeln bleiben
    expect(punkte).toContain('Paar-Prüfwert');
  });

  it('Paket an: die angebotenen Stufen als Liste, die Rangliste gehört zum Paket', () => {
    const mit = Array.from(seiteMit(ALLE).querySelectorAll('[data-testid="dse-spielgefuehl"] li')).map((li) =>
      normalisiert(li.textContent),
    );
    expect(mit.length).toBe(3);
    expect(mit[0]).toBe('‚Aus‘: Wir berechnen nichts.');
    expect(mit[1]).toContain('‚Nur für mich‘: Wir berechnen Punkte und Meilensteine, die nur du siehst');
    expect(mit[2]).toContain('‚In der Saison-Rangliste mitspielen‘: Zusätzlich stehst du in der Rangliste');
  });

  it('mit Rangliste: kein Satz, dass wir die Stufe gerade nicht anbieten', () => {
    const absatz = normalisiert(seiteMit(ALLE).querySelector('[data-testid="dse-spielgefuehl"]')!.textContent);
    expect(absatz).not.toContain('bieten wir gerade nicht an');
  });

  // Jura zum Gamification-Gegencheck (26.11.), Wortlaut nach der Sammelrunde 27.11.
  const SOCKEL =
    'Hast du beim Spielgefühl eine Stufe gewählt, speichern wir deine Wahl, deine Namenswahl, gegebenenfalls deinen ' +
    'Zufallsnamen, die Fassung des Einwilligungstexts und den Zeitpunkt. Ausschalten kannst du das jederzeit in deinen ' +
    'Datenschutz-Einstellungen, auch wenn wir die Funktion gerade nicht anbieten.';

  it('der Sockelsatz steht immer, auch ohne Schalter', () => {
    for (const namen of [[], ['punkte', 'rangliste'], ALLE]) {
      TestBed.resetTestingModule();
      expect(normalisiert(seiteMit(namen).querySelector('[data-testid="dse-spielgefuehl-sockel"]')!.textContent)).toBe(SOCKEL);
    }
  });

  it('die früheren Schalter punkte und rangliste bringen allein keinen Absatz „Spielgefühl“', () => {
    const seite = seiteMit(['punkte', 'rangliste']);
    expect(seite.querySelector('[data-testid="dse-spielgefuehl"]')).toBeNull();
    expect(seite.querySelector('[data-testid="dse-rangliste-platzhalter"]')).not.toBeNull();
    expect(seite.querySelector('[data-testid="dse-punkte-vorbehalt"]')).not.toBeNull();
  });

  it('Punkte: Bewertungen, Nutzung ohne Anmeldung und die Wegmarke „Erste 10 Bewertungen“', () => {
    const punkte = abschnittIn(seiteMit(false), 'Punkte');
    expect(punkte).toContain(
      'und einen kleinen Punkt je Zustimmen oder Ablehnen bei einem fremden Beitrag, höchstens drei am Tag; ob du zustimmst oder ablehnst, zählt nicht',
    );
    expect(punkte).toContain(
      'Kopiert oder nutzt jemand ohne Anmeldung deinen Beitrag, zählen wir das für deine Punkte höchstens dreimal je ' +
        'Beitrag und Tag; wer das war, wissen und speichern wir nicht.',
    );
    expect(punkte).toContain('und „Erste 10 Bewertungen“');
  });

  // Jura 28.11.: Punkte fürs Tun und die Wegmarke ohne Wartezeit (ADR 0004, Ergänzung 28.11.2026)
  it('Punkte: keine drei Tage Wartezeit mehr, eine Sperre nimmt die Punkte wieder', () => {
    const punkte = abschnittIn(seiteMit(false), 'Punkte');
    expect(punkte).toContain('dein erster Beitrag, der heute sichtbar ist,');
    expect(punkte).not.toContain('mindestens drei Tage alt');
    expect(punkte).toContain('Wird ein Beitrag gesperrt oder gelöscht, fallen seine Punkte wieder weg.');
  });
});

/**
 * „Danach wurde schon N-mal gesucht“ (#362, Jura vorläufig 26.11.): Basisfunktion mit Not-Aus;
 * der Absatz steht seit dem Schalter-Umbau (27.11.) ohne Bedingung.
 */
describe('DatenschutzComponent: Suchen ohne Treffer, Anzahl auf der Ergebnisseite', () => {
  function seiteMit(an: boolean): HTMLElement {
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(an && name === 'null_treffer_anzahl') }) },
      ],
    });
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('nennt „n-mal gesucht“ ab drei, je Pseudonym und Tag, nicht „Personen“', () => {
    const text = abschnittIn(seiteMit(true), 'Suchen ohne Treffer');

    expect(text).toContain('„Danach wurde in den letzten vier Wochen schon n-mal gesucht.“');
    expect(text).toContain('erst ab drei');
    expect(text).toContain('je Pseudonym und Tag');
    expect(text).toContain('nicht, wie viele verschiedene Menschen gesucht haben');
    expect(text).not.toContain('schon n Personen gesucht');
  });

  it('nennt die Seite der Aussage nur mit dem Paket detail_netz (früher detail_netz_gesucht, Jura 08.12.)', () => {
    function mit(schalter: string[]): string {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [DatenschutzComponent],
        providers: [
          provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
          { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(schalter.includes(name)) }) },
        ],
      });
      const fixture = TestBed.createComponent(DatenschutzComponent);
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ') ?? '';
    }

    const an = mit(['null_treffer_anzahl', 'detail_netz']);
    expect(an).toContain('auf der Seite ohne Treffer und auf der Seite der Aussage');
    expect(an).toContain('„rund n-mal ohne Antwort gesucht“');

    const aus = mit(['null_treffer_anzahl']);
    expect(aus).toContain('sobald es mindestens dreimal war. Die Zahl');
    expect(aus).not.toContain('auf der Seite der Aussage');
  });

  it('steht auch, wenn der Dienst null_treffer_anzahl als aus meldet (Not-Aus)', () => {
    const text = abschnittIn(seiteMit(false), 'Suchen ohne Treffer');

    expect(text).toContain('„Danach wurde in den letzten vier Wochen schon n-mal gesucht.“');
    expect(text).toContain('Auf die Listen der Suchen ohne Treffer kommt ein Eintrag erst');
  });
});

/** Halbsatz zum Stimmenverfall bei ganz anderem Text (#636): Basisfunktion, steht ohne Schalter. */
describe('DatenschutzComponent - Stimmenverfall bei ganz anderem Text (#636)', () => {
  // Wortlaut Jura vorläufig 26.11.2026
  const HALBSATZ =
    'sagt der Text einer Aussage unter gleichem Titel später etwas ganz anderes, verfallen die Bewertungen dazu und werden gelöscht';

  function bewertungen(): string {
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    return abschnittIn(fixture.nativeElement as HTMLElement, 'Bewertungen');
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        // Alle Schalter aus
        { provide: FunktionenService, useValue: mitLaeuft({ an: () => signal(false) }) },
      ],
    }).compileComponents();
  });

  it('ohne Schalter: der Halbsatz steht im Satz zum Titel', () => {
    const text = bewertungen();

    expect(text).toContain(`dass er etwas anderes behauptet, löschen wir die Bewertungen dazu; ${HALBSATZ}.`);
  });
});

/**
 * Absätze an Schaltern (vorläufige juristische Einschätzung 26.11.2026, interner Test):
 * Grundsatz „kein Schalter ohne seinen Absatz“. Jeder Absatz steht wortgleich, sobald sein
 * Schalter wirkt, und fehlt sonst; „noch nicht eingeschaltet“ entfällt mit dem Schalter.
 * Seit dem Schalter-Umbau (27.11.) hängen die Absätze an den vier Paketen und den
 * Einzelschaltern; die Absätze der Basisfunktionen stehen immer.
 */
describe('DatenschutzComponent: Absätze an Schaltern (Jura vorläufig 26.11.2026)', () => {
  const RANGLISTE =
    'Rangliste. Wenn du Punkten zugestimmt hast, kannst du zusätzlich ausdrücklich einwilligen, in der ' +
    'Rangliste der laufenden Saison zu erscheinen, mit Ranglistenname, Platz und deinen Punkten der Saison. ' +
    'Den Ranglistennamen würfeln wir beim ersten Ja zufällig; deinen Anzeigenamen zeigen wir dort nur, wenn ' +
    'du ihn selbst wählst. Sehen kann die Rangliste nur, wer selbst darin steht, und erst ab zehn ' +
    'Teilnehmenden: die ersten zehn und dein eigener Platz. Jede Antwort auf diese Frage speichern wir mit ' +
    'Zeitpunkt, Kennung des Wortlauts, deiner Namenswahl und deinem Ranglistennamen als Nachweis; Plätze ' +
    'und Punkte speichern wir nicht, wir berechnen sie bei jedem Abruf. Widerrufst du in den ' +
    'Datenschutz-Einstellungen, stehst du ab dem nächsten Abruf nicht mehr darin. Zweck: dir zeigen, wo du in der Saison ' +
    'stehst. Rechtsgrundlage: deine ausdrückliche Einwilligung (Art. 6 Abs. 1 lit. a, Art. 9 Abs. 2 lit. a ' +
    'DSGVO). Dauer: die Antworten bis zur Löschung deines Kontos.';
  const ECHO_DANKE =
    'An deinen Beiträgen zeigen wir dir, wie oft andere sie verwendet und sich dafür bedankt haben. Hast du ' +
    'einen fremden Beitrag kopiert, kannst du mit „Danke“ der Person danken, die ihn geschrieben hat; sie ' +
    'sieht nur die Summe, nie, wer gedankt hat. Dafür speichern wir je Beitrag nur zwei Summen, ohne ' +
    'Kennung und ohne Zeitpunkt. Damit dein Danke je Beitrag und Tag nur einmal zählt, nutzen wir einen ' +
    'eigenen Tages-Prüfwert, gebildet wie beim Kopieren und wie dieser mit dem Tageswechsel gelöscht. Was ' +
    'seit deinem letzten Besuch an Echo und an Danke dazukam, merken wir uns als zwei weitere Zählerstände zu deiner Kennung.';
  const GEPOSTET_OHNE_KONTO =
    'Auch ohne Anmeldung kannst du nach dem Kopieren „Ja, gepostet“ tippen. Dann zählen wir für die laufende ' +
    'Kalenderwoche nur eins dazu, ohne Kennung, ohne Prüfwert und ohne etwas in deinem Browser zu ' +
    'speichern; danach steht dort nur noch „Gepostet“. Gegen Missbrauch begrenzen wir, wie viele solcher Meldungen ' +
    'insgesamt in wenigen Sekunden zählen; eine Adresse verwenden wir dafür nicht. Diese Meldungen weisen wir ' +
    'getrennt von denen Angemeldeter ' +
    'aus. Zweck: sehen, wie oft Gut gesagt beim Widersprechen hilft. Rechtsgrundlage: Art. 6 Abs. 1 lit. f ' +
    'DSGVO. Dauer: Die Wochensumme hat keinen Personenbezug.';
  const ANTWORTEN =
    'Hat jemand auf eine deiner Aussagen geantwortet, zeigen wir dir auf der Startseite, wie viele Antworten ' +
    'anderer in den letzten sieben Tagen dazugekommen sind, und im Reiter „Meine Aussagen“ deine Aussagen ' +
    'mit ihren Antworten. Dafür lesen wir beim Aufruf deine Aussagen, die Antworten daran und den Tag, an ' +
    'dem sie als Antwort verknüpft wurden. Ob eine Antwort von dir ist, zeigen wir dir; wer sie sonst ' +
    'geschrieben hat, nennen wir dort nicht. Auch das speichern wir nicht.';
  const MELDEN =
    'Über „Melden“ im Menü „⋮“ einer Karte und dort „Verstößt gegen Regeln oder Recht“ kannst du uns auf rechtswidrige oder regelwidrige Beiträge, Aussagen und Sätze auf der ' +
    'Startseite hinweisen (bei Sätzen auf der Startseite über „Melden“); im Fuß ' +
    'jeder Seite findest du dazu „Kontakt“. Was wir mit einer Meldung speichern, steht in diesem ' +
    'Abschnitt.';
  const GESTOERT =
    'In der Startphase kannst du uns über „Was hat dich gestört?“ kurz schreiben, was dich gestört hat. Wir ' +
    'speichern nur deinen Text und den Tag, ohne deine Kennung und ohne Kontaktmöglichkeit; schreib ' +
    'bitte keine Namen oder Daten anderer hinein. Wir nutzen die Rückmeldungen, um Gut gesagt zu ' +
    'verbessern, und löschen alle spätestens am 31. Dezember 2026. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO.';
  const NULL_TREFFER =
    'Findest du zu einer Aussage keine Antwort, zeigen wir, wie oft schon danach gesucht wurde, sobald es ' +
    'mindestens dreimal war. Die Zahl führen wir an der Aussage mit; wer gesucht hat, zeigen wir nicht ' +
    '(Einzelheiten im Absatz darunter).';
  const KAMPAGNENWORT =
    'Öffnest du Gut gesagt über einen Link oder QR-Code mit einem Kampagnenwort, etwa von einem Sticker, ' +
    'begrüßen wir dich passend dazu; das geschieht nur in deinem Browser.';
  // Wörtlich aus der Jura-Akte 08.12.2026, J4 (Entscheidung Maintainer 08.12.: zählen)
  const ANKUENFTE =
    'Steht das Kampagnenwort auf unserer Liste, zählen wir außerdem einmal je geöffneter Seite eins zur Zahl ' +
    'dieses Worts an diesem Tag, ohne Kennung, ohne Adresse und ohne Bezug zu dir. ' +
    'So sehen wir, welche Wege zu Gut gesagt führen (Art. 6 Abs. 1 lit. f DSGVO). Die Zahlen löschen wir nach ' +
    'zwölf Monaten.';
  // Wortlaut der Jura-Kurzprüfung 19.12.2026 mit „je Tag“ (Maintainer 19.12.2026)
  const ERSTER_WEG =
    'Ebenso zählen wir je Wort und Tag, womit eine solche Seite beginnt: ob zuerst eine Richtung gewählt, ' +
    'gesucht, eine Antwort kopiert oder geteilt oder „Ja, gepostet“ gemeldet wird. Es zählt nur der erste ' +
    'dieser Schritte, als Zahl ohne Kennung, ohne Adresse und ohne Bezug zu dir; was du suchst oder kopierst, ' +
    'gehört nicht dazu. So sehen wir, ob Wege über Sticker, Flyer oder Gruppen unterschiedlich beginnen ' +
    '(Art. 6 Abs. 1 lit. f DSGVO). Die Zahlen sehen nur Admins, und erst ab fünf; wir löschen sie nach zwölf Monaten.';

  // Wörtlich von Jura 08.12.2026 (Kurzadresse der Sticker-QRs), erste Fassung
  const KURZADRESSE =
    'QR-Codes auf unseren Stickern führen über die Kurzadresse gutgesagt.net, die nur auf diese Seite ' +
    'weiterleitet. Dabei verarbeitet der Server dieser Adresse kurz deine IP-Adresse und deinen Browsertyp, ' +
    'um die Weiterleitung auszuliefern; gespeichert wird dort nichts.';
  const BESTANDSZAHL =
    'Wie viele Antworten es gibt und wie viele in den letzten sieben Tagen dazukamen, berechnen wir beim ' +
    'Aufruf aus den öffentlichen Beiträgen; dafür speichern wir nichts.';
  /** Fangkorb diese Woche auf der Startseite (Wortlaut Jura 08.12.2026, zeichengenau). */
  const FANGKORB_WOCHE =
    'Außerdem zeigt die Startseite auch ohne Anmeldung grob, wie viele Einwürfe in den letzten sieben Tagen ' +
    'in den Fangkorb kamen und wie viele davon noch auf eine Antwort warten, dazu Themen mit mindestens drei ' +
    'Einwürfen. Einzelne Einwürfe, Sätze, Links oder Namen erscheinen dort nicht; auch dafür speichern wir nichts.';

  function seiteMit(...namen: string[]): HTMLElement {
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(namen.includes(name)) }) },
      ],
    });
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  // Aufrufe zählen ohne Besucher (Jura 09.12.2026)
  const AUFRUFE =
    'Wie oft die Startseite, die Suche, Themen und einzelne Beiträge aufgerufen werden, zählen wir am Server je ' +
    'Seite und Tag. Dafür speichern wir nichts in deinem Browser und nichts zu dir: keine Kennung, keine Adresse, ' +
    'keinen Prüfwert und nicht, wonach du suchst. Besucherinnen und Besucher zählen wir nicht. Gegen Überlast ' +
    'begrenzen wir nur im Arbeitsspeicher und für wenige Minuten, wie oft von einer Adresse aus gezählt wird, ohne ' +
    'die Seite. So sehen wir, was ' +
    'gelesen wird (Art. 6 Abs. 1 lit. f DSGVO).';

  it('aufrufe_zaehlen: der Satz steht mit dem Schalter', () => {
    expect(normalisiert(seiteMit('aufrufe_zaehlen').textContent)).toContain(AUFRUFE);
  });

  it('aufrufe_zaehlen: der Satz zu den Vorgängen nennt nur die Anmeldung mit Einladung (Jura 23.12.2026)', () => {
    expect(normalisiert(seiteMit('aufrufe_zaehlen').textContent)).toContain(
      'Außerdem zählen wir am Server je Tag, wie oft eine gültige Einladung ohne Anmeldung geöffnet und wie oft die ' +
        'Anmeldung damit erfolgreich abgeschickt wird. Dafür speichern wir nichts in deinem Browser und nichts zu ' +
        'dir. Gegen Überlast begrenzen wir nur im Arbeitsspeicher und höchstens etwa eine Viertelstunde lang, wie ' +
        'oft von einer Adresse aus eine Einladung geprüft oder eingelöst werden kann; die Zahlen selbst hängen ' +
        'nicht an der Adresse. So sehen wir, wo Leute abbrechen (Art. 6 Abs. 1 lit. f DSGVO). Die Zahlen löschen ' +
        'wir nach zwölf Monaten.',
    );
  });

  it('mehr_auswertung: die Sätze zur Einstiegs-Auswertung stehen mit dem Schalter (Jura 23.12.2026)', () => {
    const ganz = normalisiert(seiteMit('mehr_auswertung').textContent);
    expect(ganz).toContain('Wie weit kommen Leute? Um zu sehen, wo der Einstieg hakt');
    expect(ganz).toContain('Aus den Zeitpunkten zählen wir außerdem in Summen');
    expect(ganz).toContain('wir zählen dein Konto dann in keiner davon mit.');
  });

  it('Einwilligung: ein weiterer Zweck fragt nicht neu und nutzt erst nach Zustimmung (Jura 23.12.2026)', () => {
    const ganz = normalisiert(seiteMit().textContent);
    expect(ganz).toContain(
      'Ändern wir den Wortlaut so, dass ein Widerruf weiter reicht oder wir Zwecke daraus streichen, fragen wir ' +
        'dich beim nächsten Besuch neu; deine frühere Einwilligung zählt dann nicht mehr, du kannst sie aber ' +
        'weiter widerrufen. Kommt ein weiterer Zweck dazu, nutzen wir deine Mitwirkung dafür erst, wenn du dem ' +
        'neuen Wortlaut zugestimmt hast; bis dahin gilt dein bisheriger Wortlaut unverändert.',
    );
    expect(ganz).not.toContain('dass er mehr umfasst');
  });

  it('mehr_auswertung: Wochenzählung, Median und Frist des Tageszählers (Jura 23.12.2026)', () => {
    const ganz = normalisiert(seiteMit('mehr_auswertung', 'haeppchen').textContent);
    expect(ganz).toContain(
      'in der dritten oder vierten Woche (die Woche der ersten Zustimmung als erste gezählt) wieder aktiv waren',
    );
    expect(ganz).toContain(
      'und, wenn auf 5 gerundet mindestens fünfzehn Konten etwas beigetragen haben, nach wie vielen Tagen ' +
        'typischerweise (Median) der erste Beitrag kam.',
    );
    expect(ganz).toContain('ob er passte. Die Zahlen je Tag löschen wir nach zwölf Monaten.');
  });

  it('Häppchen-Zähler: mit mehr_auswertung je Tag und je Woche, sonst nur je Woche', () => {
    expect(normalisiert(seiteMit('mehr_auswertung', 'haeppchen').textContent)).toContain(
      'zählen wir auf unserem Server nur eins dazu, je Tag und je Woche und Art, ohne Kennung',
    );
    TestBed.resetTestingModule();
    expect(normalisiert(seiteMit('haeppchen').textContent)).toContain(
      'zählen wir auf unserem Server nur eins dazu, je Woche und Art, ohne Kennung',
    );
  });

  it('ohne mehr_auswertung keine Frist am Häppchen-Absatz', () => {
    expect(normalisiert(seiteMit('haeppchen').textContent)).not.toContain(
      'ob er passte. Die Zahlen je Tag',
    );
  });

  it('ohne mehr_auswertung kein Satz zur Einstiegs-Auswertung', () => {
    expect(normalisiert(seiteMit().textContent)).not.toContain('Wie weit kommen Leute?');
  });

  it('ohne aufrufe_zaehlen kein Satz dazu', () => {
    expect(normalisiert(seiteMit().textContent)).not.toContain(AUFRUFE.slice(0, 60));
  });

  it('alle Schalter aus: die Absätze der Basisfunktionen stehen, keiner der Pakete, die Vorbehalte stehen', () => {
    const seite = seiteMit();
    const ganz = normalisiert(seite.textContent);

    for (const text of [RANGLISTE, ECHO_DANKE, KAMPAGNENWORT]) {
      expect(ganz).not.toContain(text.slice(0, 60));
    }
    for (const text of [GEPOSTET_OHNE_KONTO, ANTWORTEN, MELDEN, GESTOERT, NULL_TREFFER, BESTANDSZAHL]) {
      expect(ganz).toContain(text);
    }
    expect(ganz).toContain('Punkte sind noch nicht eingeschaltet.');
    expect(ganz).toContain('Die Team-Summe ist noch nicht eingeschaltet.');
    expect(ganz).toContain('Eine Rangliste je Saison ist noch nicht eingeschaltet');
    expect(ganz).toContain('Einzige Ausnahme, sobald Punkte eingeschaltet sind:');
    expect(ganz).toContain('Auch Abzeichen sind noch nicht eingeschaltet');
    expect(ganz).toContain('nur zwei Zahlen');
    expect(seite.querySelectorAll('#rangliste').length).toBe(1);
  });

  it('spielgefuehl_buehne: der Vorbehalt entfällt, die Muster-Hinweise gelten ohne „sobald“', () => {
    const ganz = normalisiert(seiteMit('spielgefuehl_buehne').textContent);

    expect(ganz).not.toContain('Punkte sind noch nicht eingeschaltet');
    expect(ganz).toContain('Einzige Ausnahme: Nutzen sich zwei Konten gegenseitig');
    expect(ganz).not.toContain('sobald Punkte eingeschaltet sind');
    // Abzeichen am Namen gibt es nicht mehr, nur in der Rangliste
    expect(ganz).not.toContain('Abzeichen an deinem Namen.');
    expect(ganz).toContain('deine Abzeichen zeigen wir nur in der Rangliste, wenn du mitspielst');
  });

  it('die früheren Teil-Schalter punkte, rangliste, team_fortschritt und danke_knopf bringen allein nichts', () => {
    const alt = normalisiert(seiteMit('punkte', 'rangliste', 'team_fortschritt', 'danke_knopf').textContent);
    TestBed.resetTestingModule();
    const aus = normalisiert(seiteMit().textContent);

    expect(alt).toBe(aus);
  });

  it('teams: „Die Team-Summe ist noch nicht eingeschaltet“ entfällt, die Anzeige am Namen bleibt aus', () => {
    const text = abschnittIn(seiteMit('teams'), 'Teams');

    expect(text).not.toContain('Die Team-Summe ist noch nicht eingeschaltet');
    expect(text).toContain('erst wenn mindestens fünf Mitglieder eingewilligt haben, gerundet und nie mit einzelnen Namen.');
    expect(text).toContain('Diese Anzeige am Namen ist noch nicht eingeschaltet.');
  });

  it('merkliste: ein Absatz unter „Bewertungen“ (Jura 09.12.2026), ohne Schalter keiner', () => {
    const mit = seiteMit('merkliste').querySelector('[data-testid="dse-merkliste"]')?.textContent?.replace(/\s+/g, ' ').trim();
    expect(mit).toBe(
      'Du kannst Beiträge auch merken und unter „Meine Antworten“ im Reiter „Gemerkt“ wiederfinden; dafür speichern ' +
        'wir deine Kennung, den Beitrag und den Zeitpunkt. Deine Merkliste siehst nur du, und es gibt sie nur mit deiner ' +
        'Einwilligung nach Artikel 9 (siehe „Deine Zustimmung und deine Einwilligung“). Widerrufst du sie, löschen wir ' +
        'die Merkliste; einzelne Beiträge kannst du jederzeit wieder entfernen. Sonst löschen wir einen Eintrag mit ' +
        'deinem Konto oder wenn der Beitrag endgültig entfernt wird. Wird er beim Widerruf oder bei der Kontolöschung der Person, ' +
        'die ihn geschrieben hat, ganz gelöscht, bleibt dein Eintrag als „nicht mehr da“ stehen, bis du ' +
        'ihn entfernst.',
    );
  });

  it('ohne merkliste: kein Absatz zur Merkliste', () => {
    expect(seiteMit('teams').querySelector('[data-testid="dse-merkliste"]')).toBeNull();
  });

  it('ohne blockieren: kein Absatz zum Blockieren', () => {
    expect(seiteMit('teams').querySelector('[data-testid="dse-blockieren"]')).toBeNull();
  });

  it('blockieren mit Übungen einreichen: nennt die erschienenen Übungen als Ausnahme (Jura 23.12.2026)', () => {
    expect(abschnittIn(seiteMit('blockieren', 'uebung_einreichen'), 'Meldungen von Beiträgen')).toContain(
      'ihre Posts und Bilder bleiben sichtbar, ebenso ihre erschienenen Übungen, die wir ohne Namen zeigen. Öffnest du',
    );
  });

  it('blockieren: Absatz unter „Meldungen von Beiträgen“ im Wortlaut von Jura (23.12.2026)', () => {
    expect(abschnittIn(seiteMit('blockieren'), 'Meldungen von Beiträgen')).toContain(
      'Blockieren. Blockierst du jemanden, speichern wir, wen und seit wann, damit du Kommentare, Hintergrundinfos, ' +
        'Einwürfe und Sätze dieser Person nicht mehr siehst; ihre Posts und Bilder bleiben sichtbar. Öffnest du einen Beitrag oder ein Fundstück ' +
        'direkt, bleibt er oder es sichtbar; Sätze dieser Person blenden wir auch am Fundstück aus. ' +
        'Die Person erfährt davon nichts, und außer dir sieht niemand die ' +
        'Liste. Du hebst es in „Meine Antworten“ unter „Blockiert“ auf. Mit deinem oder ihrem Konto wird der Eintrag ' +
        'gelöscht, ebenso, wenn wir die Funktion drei Monate lang ausgeschaltet haben. Grundlage ist der ' +
        'Nutzungsvertrag (Art. 6 Abs. 1 lit. b DSGVO), für die blockierte Person unser und dein berechtigtes ' +
        'Interesse an einer Plattform ohne unerwünschte Inhalte (lit. f). Blockieren ersetzt keine Meldung: ' +
        'Verstößt ein Beitrag gegen die Regeln, melde ihn.',
    );
  });

  const TEAMS_OEFFENTLICH =
    'Andere sehen deine Teams nur, wenn du es selbst wählst: Dann sehen andere Angemeldete an deinem Namen, in ' +
    'welchen Teams der aktuellen Saison du bist. Besucherinnen und Besucher ohne Anmeldung sehen es nie. Den Teamnamen ' +
    'wählt, wer das Team anlegt; schau ihn dir an, bevor du die Teams an deinem Namen zeigst. Dafür ' +
    'fragen wir dich gesondert, nichts ist vorausgewählt; deine Antwort speichern wir mit der Fassung des Wortlauts ' +
    'und dem Zeitpunkt. Weil ein Team auf deine politische Meinung schließen lassen kann, ist Rechtsgrundlage deine ' +
    'ausdrückliche Einwilligung (Art. 6 Abs. 1 lit. a und Art. 9 Abs. 2 lit. a DSGVO). Du kannst sie jederzeit im ' +
    'Profilmenü unter „Datenschutz-Einstellungen“ zurücknehmen; dann verschwinden die Teams sofort von deinem Namen. ' +
    'Diese Antwort bewahren wir als Nachweis auf, bis dein Konto gelöscht wird.';

  it('teams_oeffentlich: eigener Absatz zur Anzeige am Namen (Jura 09.12.2026), „nur du“ entfällt', () => {
    const text = abschnittIn(seiteMit('teams', 'teams_oeffentlich'), 'Teams');

    expect(text).toContain('Deine Teams findest du auf der Seite „Fortschritt“');
    expect(text).not.toContain('Deine Teams siehst nur du');
    expect(text).not.toContain('Diese Anzeige am Namen ist noch nicht eingeschaltet.');
    expect(text).toContain(TEAMS_OEFFENTLICH);
    expect(text).toContain('die Summe deines Teams zu bilden, und, wenn du es wählst, sie an deinem Namen zu zeigen.');
  });

  it('ohne teams_oeffentlich: kein Absatz zur Anzeige am Namen', () => {
    const text = abschnittIn(seiteMit('teams'), 'Teams');

    expect(text).toContain('Deine Teams siehst nur du, auf der Seite „Fortschritt“');
    expect(text).not.toContain('Andere sehen deine Teams nur, wenn du es selbst wählst');
  });

  const QUESTS =
    'In Teams gibt es gemeinsame Wochenaufgaben (Quests). Am Team speichern wir je Woche nur Thema und Ziel der ' +
    'Quest, ohne Namen. Ob das Team sie schafft, berechnen wir bei jedem Abruf aus der Mitwirkung der Mitglieder; ' +
    'die Mitglieder sehen nur die Summe des Teams, und erst ab fünf Mitgliedern.';
  // Juristische Vorgabe vom 27.11.: nur mit spielgefuehl_buehne (Quest-Punkte trägt nur Wortlaut -28)
  const QUEST_PUNKTE =
    'Hast du beim Spielgefühl ‚Nur für mich‘ oder ‚In der Saison-Rangliste mitspielen‘ gewählt und dabei auch ' +
    'den Quest-Punkten zugestimmt, bringen dir erfüllte Quests auch Punkte, für Beiträge, die du ab dieser ' +
    'Zustimmung speicherst.';

  it('team_quests mit spielgefuehl_buehne: der Absatz unter „Teams“ mit dem Satz zu Quest-Punkten', () => {
    expect(abschnittIn(seiteMit('teams', 'team_quests', 'spielgefuehl_buehne'), 'Teams')).toContain(
      QUESTS + ' ' + QUEST_PUNKTE,
    );
  });

  it('team_quests ohne spielgefuehl_buehne: der Absatz ohne Quest-Punkte', () => {
    const text = abschnittIn(seiteMit('teams', 'team_quests'), 'Teams');

    expect(text).toContain(QUESTS);
    expect(text).not.toContain('bringen dir erfüllte Quests auch Punkte');
  });

  it('ohne team_quests: kein Absatz zu Quests', () => {
    expect(abschnittIn(seiteMit('teams'), 'Teams')).not.toContain('Quests');
  });

  // Themen-Runde: Wortlaut der Jura-Kurzprüfung vom 01.12.2026, nur mit dem Schalter
  const SORTIERRUNDE =
    'Ordnest du in der Themen-Runde Aussagen Themen zu, speichern wir nur die Zuordnung, nicht, wer sie gewählt hat.';

  it('sortierrunde an: der Satz unter „Beiträge, die du einstellst“', () => {
    expect(normalisiert(abschnittIn(seiteMit('sortierrunde'), 'Beiträge, die du einstellst'))).toContain(SORTIERRUNDE);
  });

  it('ohne sortierrunde: kein Satz zur Themen-Runde', () => {
    expect(normalisiert(seiteMit().textContent)).not.toContain('Themen-Runde');
  });

  // Satz-Feed: Wortlaut der Jura-Akte vom 08.12.2026, nur mit satz_feed
  it('satz_feed an: Sätze ohne Namen unter „Einwürfe in den Fangkorb“ und Halbsatz unter „Startseite“', () => {
    const seite = seiteMit('satz_feed');
    const fangkorb = normalisiert(abschnittIn(seite, 'Einwürfe in den Fangkorb'));
    expect(fangkorb).toContain('‚Ja, ohne Namen auf die Startseite‘ gewählt hat');
    expect(fangkorb).toContain('Die Startseite zeigt einen Satz nach jeder Freigabe höchstens sieben Tage.');
    // Dritte: zwei Sätze, der Widerspruch getrennt als eigener Absatz (Art. 21 Abs. 4 DSGVO)
    const dritte = normalisiert(seite.querySelector('[data-testid="dse-satz-feed-dritte"]')!.textContent);
    expect(dritte).toBe(
      'Greift ein Satz die öffentliche Aussage eines anderen Menschen auf, zeigen wir weder seinen Namen noch einen Link; ' +
        'Sätze, die ihn erkennbar machen oder seine Worte wörtlich wiedergeben, nehmen wir vor dem Erscheinen heraus. ' +
        'Grundlage ist unser berechtigtes Interesse, auf öffentliche Aussagen zu antworten (Art. 6 Abs. 1 lit. f DSGVO), ' +
        'und bei politischen Aussagen, dass sie selbst öffentlich gemacht wurden (Art. 9 Abs. 2 lit. e DSGVO).',
    );
    const widerspruch = seite.querySelector('[data-testid="dse-satz-feed-widerspruch"]')!;
    expect(widerspruch.tagName).toBe('P');
    expect(normalisiert(widerspruch.textContent)).toMatch(
      /^Du kannst dieser Verarbeitung jederzeit widersprechen \(Art\. 21 DSGVO\): Schreib an \S+@\S+, dann nehmen wir den Satz herunter\.$/,
    );
    expect(fangkorb).toContain('Artikel 9 Absatz 2 Buchstabe a DSGVO');
    expect(fangkorb).not.toContain('die Startseite zeigt nur grobe Wochenzahlen');
    expect(normalisiert(seite.textContent)).toContain('und einzelne Sätze (siehe „Einwürfe in den Fangkorb“)');
  });

  it('ohne satz_feed: Text wie bisher, kein Satz-Feed', () => {
    const text = normalisiert(seiteMit().textContent);
    expect(text).toContain('die Startseite zeigt nur grobe Wochenzahlen');
    expect(text).not.toContain('Ja, ohne Namen auf die Startseite');
    // Der Widerspruch des Satz-Feeds; der zu Braunbrocken (Fundstück-Feature) steht immer da
    expect(text).not.toContain('dann nehmen wir den Satz herunter');
  });

  // Team live als Basisfunktion: Wortlaut der Jura-Kurzprüfung 19.12.2026 (Weg A), vorher Akte 28.11.2026
  const TEAM_LIVE =
    'Diese Summe sehen nur Mitglieder des Teams, erst wenn mindestens fünf Mitglieder eingewilligt haben, ' +
    'gerundet und nie mit einzelnen Namen: für abgeschlossene Wochen und, in Teams mit mindestens 20 Mitgliedern ' +
    'mit Einwilligung, auch für einzelne Tage. In diesen Teams zeigen wir außerdem den Stand des Vortags, sobald ' +
    'an diesem Tag mindestens zehn verschiedene Mitglieder beigetragen haben, auf zehn abgerundet. Nur an Tagen ' +
    'einer Veranstaltung, die wir vorher ankündigen, zeigen wir den laufenden Tag bis zur letzten vollen Stunde; ' +
    'eine Stunde zählt dort erst mit, wenn in ihr mindestens zehn verschiedene Mitglieder beigetragen haben, sonst ' +
    'kommt sie mit der nächsten dazu. Die Tages- und Stundenzahlen löschen wir mit Ende der Woche, danach bleibt ' +
    'nur die Wochensumme.';
  const TEAM_LIVE_MITGLIEDER =
    'In diesen Teams sehen Mitglieder auch, wie viele dabei sind, auf zehn gerundet und täglich aktualisiert, an ' +
    'Veranstaltungstagen zur vollen Stunde.';
  const TEAM_LIVE_QUEST =
    'Wie weit das Team mit seiner Quest ist, zeigen wir in Dritteln, täglich aktualisiert, an Veranstaltungstagen zur vollen Stunde.';

  it('team_live: ersetzt den Satz zur Summe durch den Wortlaut der Akte, samt Mitgliederzahl', () => {
    const text = abschnittIn(seiteMit('teams', 'team_live'), 'Teams');

    expect(text).toContain(
      'in eine Summe deines Teams eingehen. ' + TEAM_LIVE + ' ' + TEAM_LIVE_MITGLIEDER +
        ' Was schon in die Summe deines Teams eingegangen ist',
    );
    expect(text).not.toContain('Diese Summe sehen nur Mitglieder des Teams, nur für abgeschlossene Wochen');
  });

  it('team_live mit team_quests: der Quest-Satz im Absatz zu Quests', () => {
    const text = abschnittIn(seiteMit('teams', 'team_quests', 'team_live'), 'Teams');

    expect(text).toContain('erst ab fünf Mitgliedern. ' + TEAM_LIVE_QUEST);
  });

  it('ohne team_live: der bisherige Satz, kein Wort zu Tagen, Stunden oder Dritteln', () => {
    const text = abschnittIn(seiteMit('teams', 'team_quests'), 'Teams');

    expect(text).toContain(
      'Diese Summe sehen nur Mitglieder des Teams, nur für abgeschlossene Wochen, erst wenn mindestens fünf ' +
        'Mitglieder eingewilligt haben, gerundet und nie mit einzelnen Namen.',
    );
    expect(text).not.toContain('laufenden Tag');
    expect(text).not.toContain('Stunde');
    expect(text).not.toContain('Dritteln');
  });

  // Duell der Woche (Jura 10.12.2026): Absatz wörtlich und Zusatz zur Team-Summe, nur mit team_duelle
  const DUELL_ANFANG =
    'Duell der Woche. Hast du für ein Team eingewilligt, zählt deine Wirkung bei anderen für das Duell der Woche:';
  const DUELL_WIDERRUF =
    'Du widerrufst sie unter „Fortschritt“, Reiter „Teams“ oder in den Datenschutz-Einstellungen; „Team verlassen“ nimmt sie mit. Der Widerruf gilt ' +
    'sofort, schon Gezähltes bleibt im Wert dieser Woche; frühere Verarbeitung bleibt davon unberührt.';
  const DUELL_ENDE =
    'wird ein Team gelöscht, gehen seine Zeilen sofort, und beim gepaarten Team leeren wir den Namen. Teams nach ' +
    'Gruppe können mitmachen; die Gruppe selbst bekommt keine Zahlen.';

  it('team_duelle: Absatz zum Duell und „außer dem gepaarten Team“ an der Team-Summe', () => {
    const text = abschnittIn(seiteMit('teams', 'team_duelle'), 'Teams');

    expect(text).toContain(DUELL_ANFANG);
    expect(text).toContain(DUELL_WIDERRUF);
    expect(text).toContain(DUELL_ENDE);
    expect(text).toContain(
      'Diese Summe sehen nur Mitglieder des Teams, außer dem gepaarten Team im Duell der Woche (siehe dort), ' +
        'nur für abgeschlossene Wochen',
    );
  });

  it('team_duelle mit team_live: der Zusatz auch im Wortlaut der Akte', () => {
    const text = abschnittIn(seiteMit('teams', 'team_duelle', 'team_live'), 'Teams');

    expect(text).toContain(
      'Diese Summe sehen nur Mitglieder des Teams, außer dem gepaarten Team im Duell der Woche (siehe dort), ' +
        'erst wenn mindestens fünf',
    );
  });

  it('ohne team_duelle: kein Wort zum Duell', () => {
    const text = abschnittIn(seiteMit('teams', 'team_quests'), 'Teams');

    expect(text).not.toContain('Duell');
  });

  // Juristische Vorgabe vom 27.11.: Quest-Punkte im Absatz „Mit Punkten zeigen wir dir …“, nur mit
  // team_quests und spielgefuehl_buehne
  const PUNKTE_QUESTS =
    'Bist du in einem Team und hast beim Spielgefühl auch den Quest-Punkten zugestimmt, bekommst du Punkte für ' +
    'jede Quest deines Teams, die in einer Woche erfüllt ist, in der du ab deiner Zustimmung selbst einen Beitrag ' +
    'gespeichert hast (siehe ‚Teams‘).';

  it('team_quests und spielgefuehl_buehne: „Punkte“ nennt Quest-Punkte und die Wochensummen der Teams', () => {
    const text = abschnittIn(
      seiteMit('teams', 'team_quests', 'spielgefuehl_buehne'),
      'Punkte',
    );

    expect(text).toContain('und ihnen zustimmen. ' + PUNKTE_QUESTS + ' Kopiert oder nutzt jemand');
    expect(text).toContain(
      'aus deinen sichtbaren Beiträgen und den Zählern daran und aus den Wochensummen deiner Teams. Wird ein Beitrag gesperrt oder gelöscht, fallen seine Punkte wieder weg. Eigene Kopien',
    );
  });

  for (const [titel, namen] of [
    ['nur team_quests', ['teams', 'team_quests']],
    ['nur spielgefuehl_buehne', ['spielgefuehl_buehne']],
    ['keiner von beiden', []],
  ] as const) {
    it(`${titel}: „Punkte“ ohne Quest-Punkte, die übrigen Sätze unverändert`, () => {
      const text = abschnittIn(seiteMit(...namen), 'Punkte');

      expect(text).not.toContain('Quest-Punkten zugestimmt');
      expect(text).not.toContain('Wochensummen deiner Teams');
      expect(text).toContain('und ihnen zustimmen. Kopiert oder nutzt jemand');
      // Jura 28.11.: Punkte fürs Tun ohne Wartezeit, eine Sperre nimmt sie wieder
      expect(text).toContain('aus deinen sichtbaren Beiträgen und den Zählern daran. Wird ein Beitrag gesperrt oder gelöscht, fallen seine Punkte wieder weg. Eigene Kopien');
    });
  }

  it('spielgefuehl_buehne (Rangliste im Paket): im Abschnitt „Punkte“ sehen Mitspielende den Punktestand', () => {
    expect(abschnittIn(seiteMit('spielgefuehl_buehne'), 'Punkte')).toContain(
      'Deinen Punktestand siehst nur du, außer du spielst in der Rangliste mit; dann sehen ihn auch die anderen ' +
        'Mitspielenden (siehe unten). Wir speichern ihn nicht,',
    );
  });

  it('ohne Paket Spielgefühl: im Abschnitt „Punkte“ der alte Satz', () => {
    expect(abschnittIn(seiteMit(), 'Punkte')).toContain('Deinen Punktestand siehst nur du. Wir speichern ihn nicht,');
  });

  // Fortschritt bis zur Rangliste (Paket spielgefuehl_buehne, früher rangliste_fortschritt), Wortlaut Jura 08.12.2026, seit 22.12.2026 ab fünf
  const RANGLISTE_FORTSCHRITT =
    'Solange weniger als zehn mitspielen, sehen Angemeldete in der Rangliste auf der Seite ‚Fortschritt‘ von anderen nur, wie viele schon mitmachen, ab fünf und ohne Namen; spielst du mit, siehst du dort außerdem deine eigenen Punkte.';

  it('Fortschritt bis zur Rangliste: der Satz von Jura an der Stufe Rangliste, nur mit dem Paket', () => {
    const mit = seiteMit('spielgefuehl_buehne');
    expect(normalisiert(mit.querySelector('[data-testid="dse-spielgefuehl-stufe-rangliste"]')!.textContent)).toContain(RANGLISTE_FORTSCHRITT);
    TestBed.resetTestingModule();

    const ohne = seiteMit();
    expect(normalisiert(ohne.textContent)).not.toContain('wie viele schon mitmachen');
  });

  // Im alten Modell stand mit dem Schalter rangliste ohne spielgefuehl_buehne ein eigener Absatz
  // „Rangliste.“; seit dem Umbau beschreibt das Paket die Rangliste im Absatz „Spielgefühl“.
  it('spielgefuehl_buehne: Rangliste als Stufe im Absatz „Spielgefühl“, ohne Platzhalter', () => {
    const seite = seiteMit('spielgefuehl_buehne');

    expect(seite.querySelector('[data-testid="dse-spielgefuehl-stufe-rangliste"]')).not.toBeNull();
    expect(abschnittIn(seite, 'Punkte')).not.toContain('Eine Rangliste je Saison ist noch nicht eingeschaltet');
    expect(abschnittIn(seite, 'Punkte')).not.toContain(RANGLISTE);
  });

  it('wirkungs_echo: der ganze Absatz mit den Sätzen zum Danke und „nur drei Zahlen“ mit der dritten', () => {
    const text = abschnittIn(seiteMit('wirkungs_echo'), 'Rückmeldung zur Nutzung deiner Beiträge');

    expect(text).toContain(ECHO_DANKE);
    expect(text).toContain(
      'speichern wir zu deiner Kennung nur drei Zahlen: wie oft deine Beiträge insgesamt genutzt waren, wie viele ' +
        'Einwürfe anderer es im Fangkorb gab, als du zuletzt da warst, und wie viel Echo deine Beiträge beim letzten ' +
        'Besuch hatten. Mit der zweiten kann dir die App am Ziel „Mitschreiben“ zeigen, wie viele Einwürfe seitdem dazugekommen sind.',
    );
    expect(text).not.toContain('nur zwei Zahlen');
  });

  it('ohne wirkungs_echo: kein Absatz zum Echo, zwei Zahlen', () => {
    const text = abschnittIn(seiteMit(), 'Rückmeldung zur Nutzung deiner Beiträge');

    expect(text).not.toContain('kannst du mit „Danke“ der Person danken');
    expect(text).not.toContain('an Echo und an Danke dazukam');
    expect(text).toContain(
      'nur zwei Zahlen: wie oft deine Beiträge insgesamt genutzt waren und wie viele Einwürfe anderer es im ' +
        'Fangkorb gab, als du zuletzt da warst.',
    );
  });

  // Juristische Vorgabe vom 27.11. (vorläufig): DSE-Satz 1, mit dem Danke-Knopf (Paket wirkungs_echo)
  const DANKE_EINWILLIGUNG =
    'Wenn du selbst ‚Danke‘ sagst, verarbeiten wir das mit deiner Einwilligung nach Artikel 9 Absatz 2 ' +
    'Buchstabe a DSGVO (siehe ‚Deine Zustimmung und deine Einwilligung‘); ohne diese Einwilligung gibt es den ' +
    'Knopf nicht.';

  it('wirkungs_echo: der Satz zur Einwilligung steht im Block Zweck/Rechtsgrundlage nach lit. f', () => {
    const text = abschnittIn(seiteMit('wirkungs_echo'), 'Rückmeldung zur Nutzung deiner Beiträge');

    expect(text).toContain(
      'Rechtsgrundlage: Artikel 6 Absatz 1 Buchstabe f DSGVO — unser berechtigtes Interesse ist, Mitwirkende über ' +
        'die Wirkung ihrer Beiträge zu informieren. ' + DANKE_EINWILLIGUNG,
    );
  });

  it('ohne wirkungs_echo kein Satz zur Einwilligung ins Danke, auch nicht mit dem früheren Schalter danke_knopf', () => {
    const ganz = normalisiert(seiteMit('danke_knopf').textContent);

    expect(ganz).not.toContain('Wenn du selbst ‚Danke‘ sagst');
  });

  // Danke ohne Konto, Variante B (Jura 09.12.2026); der Server meldet den Schalter nur mit wirkungs_echo
  const DANKE_OHNE_KONTO =
    'Auch ohne Anmeldung kannst du danken. Dann zählen wir an dem Beitrag nur eins dazu, ohne Kennung, ohne ' +
    'Prüfwert und ohne etwas in deinem Browser zu speichern; klickst du mehrmals, zählt jeder Klick. Gegen ' +
    'Missbrauch begrenzen wir nur im Arbeitsspeicher und für wenige Minuten, wie oft von einer Adresse aus gedankt wird, ohne ' +
    'festzuhalten, welchem Beitrag; welcher Beitrag es ist, steht nicht in der Adresse der Anfrage. ' +
    'Rechtsgrundlage dafür ist Artikel 6 Absatz 1 Buchstabe f DSGVO.';

  it('danke_ohne_konto: der Satz zu Variante B und die Einwilligung nur für Angemeldete', () => {
    const text = abschnittIn(seiteMit('wirkungs_echo', 'danke_ohne_konto'), 'Rückmeldung zur Nutzung deiner Beiträge');

    expect(text).toContain('mit dem Tageswechsel gelöscht. ' + DANKE_OHNE_KONTO + ' Was seit');
    expect(text).toContain(
      'Wenn du angemeldet ‚Danke‘ sagst, verarbeiten wir das mit deiner Einwilligung nach Artikel 9 Absatz 2 ' +
        'Buchstabe a DSGVO (siehe ‚Deine Zustimmung und deine Einwilligung‘); ohne diese Einwilligung gibt es den ' +
        'Knopf für Angemeldete nicht.',
    );
    expect(text).not.toContain(DANKE_EINWILLIGUNG);
  });

  it('ohne danke_ohne_konto kein Satz dazu, die Einwilligung bleibt wörtlich', () => {
    const text = abschnittIn(seiteMit('wirkungs_echo'), 'Rückmeldung zur Nutzung deiner Beiträge');

    expect(text).not.toContain('Auch ohne Anmeldung kannst du danken');
    expect(text).toContain(DANKE_EINWILLIGUNG);
  });

  it('wirkungs_echo: „Ja, gepostet“ nennt die Summe je Beitrag statt „welchen Beitrag … speichern wir nicht“ allein', () => {
    const an = abschnittIn(seiteMit('wirkungs_echo'), 'Rückmeldung „Ja, gepostet“');

    expect(an).toContain(
      'Personen dieser Woche. Welchen Beitrag du gepostet hast, speichern wir nicht; an jedem Beitrag zählen wir ' +
        'nur mit, wie oft er insgesamt als gepostet gemeldet wurde, ohne Kennung (siehe ‚Rückmeldung zur Nutzung deiner Beiträge‘). ' +
        'Einen Link',
    );
    expect(an).not.toContain('Deine Kennung und welchen Beitrag');
  });

  it('ohne wirkungs_echo: „Ja, gepostet“ behält den alten Satz', () => {
    expect(abschnittIn(seiteMit(), 'Rückmeldung „Ja, gepostet“')).toContain(
      'Deine Kennung und welchen Beitrag du gepostet hast, speichern wir nicht. Einen Link',
    );
  });

  it('spielgefuehl_buehne: der Punktestand ist für Mitspielende der Rangliste sichtbar (Keine automatisierte Entscheidungsfindung)', () => {
    const text = abschnittIn(seiteMit('spielgefuehl_buehne'), 'Keine automatisierte Entscheidungsfindung');

    expect(text).toContain(
      'Deinen Punktestand zeigen wir nur dir, außer du spielst in der Saison-Rangliste mit; dann sehen ihn auch die ' +
        'anderen Mitspielenden. Eine Entscheidung, die allein automatisiert getroffen wird',
    );
  });

  it('gepostet_ohne_konto (Not-Aus): der Absatz unter „Rückmeldung „Ja, gepostet““ steht ohne Schalter', () => {
    expect(abschnittIn(seiteMit(), 'Rückmeldung „Ja, gepostet“')).toContain(GEPOSTET_OHNE_KONTO);
  });

  it('antworten_hinweis: der Satz vom 25.11. unter „Rückmeldung zur Nutzung“ steht ohne Schalter', () => {
    expect(abschnittIn(seiteMit(), 'Rückmeldung zur Nutzung deiner Beiträge')).toContain(ANTWORTEN);
  });

  it('meldeweg_sichtbar: der Satz im Abschnitt „Meldungen von Beiträgen“ steht ohne Schalter', () => {
    expect(abschnittIn(seiteMit(), 'Meldungen von Beiträgen')).toContain(MELDEN);
  });

  // Jura 16.12.2026, Punkte 5–7: „Hinweis geben“, eigene Nachricht an die meldende Person, Hinweis als Feedback
  it('„Hinweis geben“: Nachricht an die meldende Person, Inhalt am Feedback, „direkt auf der Ergebnisseite“', () => {
    const seite = seiteMit();
    expect(abschnittIn(seite, 'Meldungen von Beiträgen')).toContain(
      'Beide Mails verschickt der Dienst automatisch. Aus deiner Meldung enthalten sie nur den Titel des Beitrags. ' +
        'Bei der Entscheidung kann eine Administratorin oder ein Administrator eine eigene Nachricht an dich anfügen; ' +
        'wir speichern sie an der Meldung und löschen sie mit ihr.',
    );
    expect(abschnittIn(seite, 'Feedback')).toContain(
      'Kommt dein Text über „Melden“ an einer Karte, speichern wir dazu, um welchen Beitrag oder welche Aussage es geht.',
    );
    expect(seite.textContent!.replace(/\s+/g, ' ')).toContain('kannst du uns das direkt auf der Ergebnisseite sagen, auch ohne Konto.');
  });

  it('feedback_gestoert (Not-Aus): der Absatz unter „Feedback“ steht ohne Schalter', () => {
    expect(abschnittIn(seiteMit(), 'Feedback')).toContain(GESTOERT);
  });

  it('null_treffer_anzahl (Not-Aus): der kurze Absatz unter „Suchen ohne Treffer“ steht ohne Schalter', () => {
    expect(abschnittIn(seiteMit(), 'Suchen ohne Treffer')).toContain(NULL_TREFFER);
  });

  it('k_begruessung: nur der Begrüßungssatz unter „Messung der Nutzung“', () => {
    const text = abschnittIn(seiteMit('k_begruessung'), 'Messung der Nutzung');
    expect(text).toContain(KAMPAGNENWORT);
    expect(text).not.toContain(ANKUENFTE.slice(0, 40));
  });

  it('k_ankuenfte: der Satz der Jura-Akte 08.12. wörtlich, nach dem Begrüßungssatz, dann die Kurzadresse', () => {
    const text = abschnittIn(seiteMit('k_begruessung', 'k_ankuenfte'), 'Messung der Nutzung');
    expect(text).toContain(`${KAMPAGNENWORT} ${ANKUENFTE} ${KURZADRESSE}`);
  });

  it('erster Weg per Not-Aus aus: kein Satz, der sein Zählen behauptet', () => {
    const text = abschnittIn(seiteMit('k_ankuenfte'), 'Messung der Nutzung');
    expect(text).toContain(`${ANKUENFTE} ${KURZADRESSE}`);
    expect(text).not.toContain(ERSTER_WEG.slice(0, 40));
  });

  it('erster Weg an: die Ankunft, dann der Satz zum ersten Weg, dann die Kurzadresse', () => {
    const text = abschnittIn(seiteMit('k_ankuenfte', 'k_erster_weg'), 'Messung der Nutzung');
    expect(text).toContain(`${ANKUENFTE} ${ERSTER_WEG} ${KURZADRESSE}`);
    expect(text).not.toContain('was du danach tust');
  });

  it('der Monatsdeckel der Braunbrocken-Wege steht fest am Ende des Drossel-Absatzes (Jura 23.12.2026)', () => {
    const absatz = seiteMit().querySelector('[data-testid="dse-braunbrocken-drossel"]');
    expect(normalisiert(absatz?.textContent ?? null)).toMatch(
      /Damit niemand allein die Zahlen bestimmt, merken wir uns bis zum Monatsende nur im Arbeitsspeicher zu deiner Kennung, wie oft wir dich mitgezählt haben \(höchstens neunmal\), nicht bei welchem Weg und nicht bei welchem Fund \(Art\. 6 Abs\. 1 lit\. f DSGVO\)\.$/,
    );
  });

  it('k_ankuenfte aus: kein Satz zum Zählen und keiner zur Kurzadresse, auch mit Begrüßung', () => {
    const ganz = normalisiert(seiteMit('k_begruessung').textContent);
    expect(ganz).not.toContain(ANKUENFTE.slice(0, 40));
    expect(ganz).not.toContain(KURZADRESSE.slice(0, 40));
  });

  it('Protokolldateien nennen die aufgerufene Adresse (Jura-Akte 08.12., Bedingung c)', () => {
    expect(abschnittIn(seiteMit(), 'Zugriffe auf den vorgelagerten Webserver')).toContain('die aufgerufene Adresse');
  });

  it('bestandszahl_zuwachs: eigener Unterabschnitt „Startseite“ ohne Schalter', () => {
    expect(abschnittIn(seiteMit(), 'Startseite')).toBe(`${BESTANDSZAHL} ${FANGKORB_WOCHE}`);
  });
});

/**
 * Weg zum Widerruf (Art. 7 Abs. 3 DSGVO, Go-Bedingung Jura): Sprunglink beim Sockelsatz zum
 * Kasten „Einwilligung widerrufen“; Angemeldete sehen die Knöpfe, alle anderen den Weg zur
 * Anmeldung. Das gilt auch, wenn die Schalter aus sind.
 */
describe('DatenschutzComponent: Einwilligung widerrufen', () => {
  const WIDERRUFBAR = `${environment.baseUrl}/api/v1/usage/users/me/widerrufbar`;
  let info: BehaviorSubject<UserInfo | null>;
  let http: HttpTestingController;

  function anmeldung(angemeldet: boolean): UserInfo {
    return { isAuthenticated: angemeldet, userId: angemeldet ? 'u1' : null, userName: null, claims: null };
  }

  function seite(stand: UserInfo | null) {
    info = new BehaviorSubject<UserInfo | null>(stand);
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        // Alle Schalter aus: der Weg zum Widerruf steht trotzdem.
        { provide: FunktionenService, useValue: mitLaeuft({ an: () => signal(false) }) },
        { provide: AuthService, useValue: { userInfo$: info } },
      ],
    });
    const fixture = TestBed.createComponent(DatenschutzComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    return fixture;
  }

  function el(fixture: { nativeElement: unknown }): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => {
    http.match(UPDATE_MAIL_DATENSCHUTZ_URL);
    http.match(MERKLISTE_DATENSCHUTZ_URL);
    http.match(SPICKZETTEL_DATENSCHUTZ_URL);
    http.match(BLOCKIEREN_DATENSCHUTZ_URL);
    http.match(THEMEN_DATENSCHUTZ_URL);
    http.match(UEBUNG_WUNSCH_DATENSCHUTZ_URL);
    http.match(UEBUNG_EINREICHEN_DATENSCHUTZ_URL);
    http.verify();
  });

  it('verweist beim Sockelsatz zum Spielgefühl mit „Einwilligung widerrufen“ auf den Kasten', () => {
    const fixture = seite(null);

    const sockel = el(fixture).querySelector('[data-testid="dse-spielgefuehl-sockel"]') as HTMLElement;
    const verweis = sockel.nextElementSibling as HTMLElement;
    expect(verweis.getAttribute('data-testid')).toBe('dse-widerruf-verweis');
    const link = verweis.querySelector('a') as HTMLAnchorElement;
    expect(link.textContent?.trim()).toBe('Einwilligung widerrufen');
    expect(link.getAttribute('href')).toBe('#einwilligung-widerrufen');
    const kasten = el(fixture).querySelector('#einwilligung-widerrufen') as HTMLElement;
    expect(kasten.querySelector('h3')?.textContent?.trim()).toBe('Einwilligung widerrufen');
    // Fokusziel des Sprungs (WCAG 2.4.3)
    expect(kasten.getAttribute('tabindex')).toBe('-1');
  });

  it('steht unter „Deine Rechte“', () => {
    const fixture = seite(null);

    const kasten = el(fixture).querySelector('#einwilligung-widerrufen') as HTMLElement;
    expect(kasten.closest('#deine-rechte')).not.toBeNull();
  });

  it('zeigt nicht Angemeldeten den Weg zur Anmeldung, zurück zum Kasten, und fragt nichts', () => {
    const fixture = seite(anmeldung(false));

    const hinweis = el(fixture).querySelector('[data-testid="dse-widerruf-anmelden"]') as HTMLElement;
    expect(hinweis.textContent).toContain('sobald du angemeldet bist');
    const link = hinweis.querySelector('a') as HTMLAnchorElement;
    expect(link.textContent?.trim()).toBe('Anmelden');
    expect(link.getAttribute('href')).toBe('/login?returnUrl=%2Fdatenschutz%23einwilligung-widerrufen');
    expect(el(fixture).querySelector('app-widerrufbar')).toBeNull();
    http.expectNone(WIDERRUFBAR);
  });

  it('zeigt Angemeldeten die Knöpfe direkt, auch bei ausgeschalteten Schaltern', () => {
    const fixture = seite(anmeldung(true));

    http.expectOne({ method: 'GET', url: WIDERRUFBAR }).flush({
      spielgefuehl: { stufe: 'fuer_mich', titel: 'Nur für mich', wortlaut: 'spielgefuehl-2026-11-26' },
      punkte: null,
      rangliste: null,
      abzeichen: null,
    });
    fixture.detectChanges();

    const kasten = el(fixture).querySelector('#einwilligung-widerrufen') as HTMLElement;
    expect(kasten.querySelector('[data-testid="widerruf-spielgefuehl"]')?.textContent).toContain('Spielgefühl: Nur für mich');
    expect(kasten.querySelector('h4[id^="widerrufbar-titel"]')).not.toBeNull();
    expect(kasten.querySelector('button')?.textContent?.trim()).toBe('Ausschalten');
    expect(kasten.querySelector('a[href="/einwilligung"]')?.textContent?.trim()).toBe('Datenschutz-Einstellungen');
    expect(normalisiert(kasten.querySelector('[data-testid="dse-widerruf-einleitung"]')?.textContent ?? null)).toBe(
      'Was du hier ausschaltest, wirkt sofort. Deine Einwilligung zur Mitwirkung widerrufst du unter Datenschutz-Einstellungen.'
    );
    expect(el(fixture).querySelector('[data-testid="dse-widerruf-anmelden"]')).toBeNull();
    fixture.destroy();
  });

  it('sagt Angemeldeten ohne gespeichertes Ja, dass nichts zu widerrufen ist', () => {
    const fixture = seite(anmeldung(true));

    http.expectOne({ method: 'GET', url: WIDERRUFBAR }).flush({ spielgefuehl: null, punkte: null, rangliste: null, abzeichen: null });
    fixture.detectChanges();

    // Wortlaut Jura 27.11.: ohne „am Namen“, und ohne den Satz „Was du hier ausschaltest, wirkt sofort.“
    expect(normalisiert(el(fixture).querySelector('[data-testid="widerrufbar-leer"]')?.textContent ?? null)).toBe(
      'Spielgefühl, Punkte, Rangliste und Abzeichen sind bei dir aus; hier gibt es nichts zu widerrufen.'
    );
    expect(normalisiert(el(fixture).querySelector('[data-testid="dse-widerruf-einleitung"]')?.textContent ?? null)).toBe(
      'Deine Einwilligung zur Mitwirkung widerrufst du unter Datenschutz-Einstellungen.'
    );
    fixture.destroy();
  });

  it('zeigt weder Knöpfe noch Anmeldehinweis, solange die Anmeldung unbekannt ist', () => {
    const fixture = seite(null);

    expect(el(fixture).querySelector('app-widerrufbar')).toBeNull();
    expect(el(fixture).querySelector('[data-testid="dse-widerruf-anmelden"]')).toBeNull();
  });

  it('folgt der Anmeldung ohne Neuladen der Seite', () => {
    const fixture = seite(anmeldung(false));

    info.next(anmeldung(true));
    fixture.detectChanges();

    expect(el(fixture).querySelector('[data-testid="dse-widerruf-anmelden"]')).toBeNull();
    http.expectOne({ method: 'GET', url: WIDERRUFBAR }).flush({ spielgefuehl: null, punkte: null, rangliste: null, abzeichen: null });
    fixture.destroy();
  });
  it('springt nach der Rückkehr vom Anmelden auf den Kasten und setzt den Fokus dorthin', fakeAsync(() => {
    const vorher = `${location.pathname}${location.search}${location.hash}`;
    history.replaceState(history.state, '', `${location.pathname}${location.search}#einwilligung-widerrufen`);
    try {
      const fixture = seite(anmeldung(false));
      document.body.appendChild(el(fixture));
      tick();

      expect(document.activeElement?.id).toBe('einwilligung-widerrufen');
      el(fixture).remove();
    } finally {
      history.replaceState(history.state, '', vorher);
    }
  }));
});

/** Anker hinter einem Schalter (Gamification-Check 26.11., Befund 19): Sprung, sobald die Schalter da sind. */
describe('DatenschutzComponent: Anker hinter einem Schalter', () => {
  it('springt zu #spielgefuehl, wenn der Absatz erst nach GET /api/v1/funktionen erscheint', async () => {
    const spielgefuehl = signal(false);
    const antwort = new Subject<boolean | null>();
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { fragment: 'spielgefuehl' } } },
        {
          provide: FunktionenService,
          useValue: mitLaeuft({
            // Den Absatz gibt es nur mit Punkten (#855): Punkte an, Bühne kommt erst mit der Antwort.
            an: (name: string) =>
              name === 'spielgefuehl_buehne' ? spielgefuehl : signal(name === 'punkte'),
            stand$: () => antwort.asObservable(),
          }),
        },
      ],
    });
    const springen = spyOn(Element.prototype, 'scrollIntoView');
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(springen).not.toHaveBeenCalled();

    spielgefuehl.set(true);
    antwort.next(true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(springen).toHaveBeenCalledTimes(1);
    expect(springen.calls.mostRecent().object).toBe(fixture.nativeElement.querySelector('#spielgefuehl'));
  });

  it('wirft nichts, wenn die Seite vor der Antwort verlassen wird (Review, NG0911)', async () => {
    const antwort = new Subject<boolean | null>();
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { fragment: 'spielgefuehl' } } },
        { provide: FunktionenService, useValue: mitLaeuft({ an: () => signal(false), stand$: () => antwort.asObservable() }) },
      ],
    });
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.destroy();

    expect(() => antwort.next(true)).not.toThrow();
    expect(antwort.observed).toBeFalse();
  });

  it('fragt nichts nach, wenn der Anker schon beim ersten Zeichnen steht', async () => {
    const stand$ = jasmine.createSpy('stand$').and.returnValue(new Subject<boolean | null>());
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { fragment: 'spielgefuehl' } } },
        { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(name === 'spielgefuehl_buehne' || name === 'punkte'), stand$ }) },
      ],
    });
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(stand$).not.toHaveBeenCalled();
  });
});

/** Zustimmungen in den Muster-Hinweisen (Schalter muster_stimmen, Wortlaut Jura 27.11.). */
describe('DatenschutzComponent: Zustimmungen in den Muster-Hinweisen', () => {
  const SEIT = `${environment.baseUrl}/api/v1/funktionen/muster_stimmen/seit`;
  let http: HttpTestingController | undefined;

  beforeEach(() => (http = undefined));

  function seiteMit(an: boolean) {
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(an && name === 'muster_stimmen') }) },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    return fixture;
  }

  const satz = (f: { nativeElement: HTMLElement }) =>
    f.nativeElement.querySelector('[data-testid="dse-muster-stimmen"]')?.textContent?.trim() ?? null;

  afterEach(() => {
    http?.match(UPDATE_MAIL_DATENSCHUTZ_URL);
    http?.match(MERKLISTE_DATENSCHUTZ_URL);
    http?.match(SPICKZETTEL_DATENSCHUTZ_URL);
    http?.match(BLOCKIEREN_DATENSCHUTZ_URL);
    http?.match(THEMEN_DATENSCHUTZ_URL);
    http?.match(UEBUNG_WUNSCH_DATENSCHUTZ_URL);
    http?.match(UEBUNG_EINREICHEN_DATENSCHUTZ_URL);
    http?.verify();
  });

  it('Schalter aus: kein Satz und keine Abfrage', () => {
    const fixture = seiteMit(false);

    expect(satz(fixture)).toBeNull();
    http!.expectNone(SEIT);
  });

  it('Schalter an: der Satz von Jura mit dem Tag des Einschaltens', () => {
    const fixture = seiteMit(true);
    http!.expectOne(SEIT).flush({ seit: '2026-11-28' });
    fixture.detectChanges();

    expect(satz(fixture)).toBe(
      'Seit dem 28. November 2026 fließt auch ein, wessen Beiträgen du zustimmst, wenn du dafür ' +
        'eingewilligt hast. Die Hinweise bleiben höchstens 56 Tage und werden gelöscht, sobald einer ' +
        'von euch widerruft.',
    );
  });

  it('ohne lesbaren Tag: „Seit dem Einschalten“', () => {
    const fixture = seiteMit(true);
    http!.expectOne(SEIT).flush('weg', { status: 500, statusText: 'Fehler' });
    fixture.detectChanges();

    expect(satz(fixture)).toMatch(/^Seit dem Einschalten fließt auch ein, wessen Beiträgen du zustimmst/);
  });

  it('Datum: nur echte Tage', () => {
    expect(dseDatum('2026-01-05')).toBe('5. Januar 2026');
    expect(dseDatum('2026-13-01')).toBeNull();
    expect(dseDatum(null)).toBeNull();
    expect(dseMusterStimmen('kein Datum')).toContain('Seit dem Einschalten');
  });
});

/**
 * Antworten außerhalb der App: Wortlaut der juristischen Prüfung vom 30.11.2026 (Stand-Fotos
 * gestrichen, die Erklärung beschreibt die App), ohne Schalter. Geprüft wird der Wortlaut
 * zeichengenau.
 */
describe('DatenschutzComponent: Antworten außerhalb der App, ohne Stand-Fotos (Jura 30.11.2026)', () => {
  const AUSSERHALB =
    'Öffentliche Antworten zeigen wir manchmal auch außerhalb der App, etwa als Antwort des Tages am Stand, ' +
    'auf gruene.social (Mastodon) oder in den Signal-Gruppen Netzfeuerwehr und Erste Entdecker. Das ' +
    'geschieht immer ohne deinen Namen (Art. 6 Abs. 1 lit. f DSGVO, unser Interesse: zeigen, was die ' +
    'Community schreibt).';

  /** Alle Schalter aus: beide Texte stehen trotzdem (Basis, kein Schalter). */
  function seite(): HTMLElement {
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: FunktionenService, useValue: mitLaeuft({ an: () => signal(false), stand$: () => new Subject<boolean | null>() }) },
      ],
    });
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('kein Abschnitt „Fotos am Stand“ und kein Anker #fotos mehr: die Erklärung beschreibt die App (30.11.2026)', () => {
    const el = seite();
    const text = normalisiert(el.textContent);

    expect(el.querySelector('#fotos')).toBeNull();
    expect(el.querySelector('[data-testid="dse-fotos"]')).toBeNull();
    expect(el.querySelector('a[href*="#fotos"]')).toBeNull();
    expect(text).not.toContain('Fotos am Stand');
    expect(text).not.toContain('Fotos vom Stand');
    expect(text).not.toContain('Kärtchen');
  });

  it('Antworten außerhalb der App: Wortlaut im Abschnitt zu den Beiträgen (CC0), ohne Schalter', () => {
    const el = seite();
    const satz = el.querySelector('[data-testid="dse-antworten-ausserhalb"]');

    expect(normalisiert(satz?.textContent ?? null)).toBe(AUSSERHALB);
    expect(satz?.id).toBe('antworten-ausserhalb');
    expect(satz?.getAttribute('tabindex')).toBe('-1');
    expect(abschnittIn(el, 'Beiträge, die du einstellst')).toContain(AUSSERHALB);
  });

  it('Stand: 1. Januar 2027', () => {
    expect(stand(seite())).toBe('1. Januar 2027');
  });

  it('Löschablauf: Wortlaut der juristischen Kurzprüfung (24.12.2026)', () => {
    const text = normalisiert(seite().textContent);
    const texte =
      'die Texte, die ohne deinen Namen stehen bleiben können: Beiträge, Aussagen, Herkünfte, Sätze und erschienene Übungen, und ';

    expect(text).toContain('Kontolöschung ' + texte + 'du hakst an, was wir ganz löschen.');
    expect(text).toContain('Vorher siehst du ' + texte + 'wählst, was wir ganz löschen.');
    expect(text).not.toContain('alle deine Texte');
    expect(text).toContain('und bis wann wir löschen, und bis zur Löschung deine Bestätigung, und führen die');
    expect(text).not.toContain('deine Auswahl und Bestätigung');
    expect(text).toContain('Deshalb zeigen wir dir direkt nach dem Widerruf oder vor dem Antrag auf Kontolöschung die Texte');
    expect(text).not.toContain('vor dem Widerruf oder der Kontolöschung');
    expect(text).not.toContain('Vorher kannst du wählen');
    expect(text).toContain('Nennen auch andere dieselbe Herkunft, bleibt der Link stehen, ohne deine Kennung und deine Notiz.');
    expect(text).toContain('etwa weil du nach dem Widerruf abbrichst, beim Konto „Ohne Auswahl weiter“ wählst oder uns schreibst');
    expect(text).toContain(
      'Ohne deine Bestätigung sehen wir sie selbst durch. Das gilt auch für Beiträge, die du selbst gelöscht hast. ' +
        'Fällt dir später noch einer auf, schreib uns.'
    );
    expect(text).toContain('außer denen, die du anhakst, und, wenn du nichts bestätigst, denen, die dich erkennbar machen');
    expect(text).toContain(
      'Bis wir deine Löschung ausgeführt haben, speichern wir dazu zu jedem Text, den du behältst, einen Prüfwert, ' +
        'damit wir neue oder geänderte Texte erkennen. Bis dein Konto gelöscht ist, behalten wir als Nachweis deiner ' +
        'letzten Bestätigung (je beim Widerruf und beim Löschantrag) den Zeitpunkt, die Fassung deiner Zustimmung und ' +
        'wie viele Texte gelöscht oder behalten wurden. Ist die Löschung ausgeführt, halten wir außerdem ein Jahr lang ' +
        'fest, an welchem Tag das war, wie viele Texte ganz gelöscht wurden und ob deine Bestätigung galt oder wir die ' +
        'Texte durchgesehen haben, ohne deine Kennung. Nach einem Widerruf kann dieser Tag über den Löschauftrag noch ' +
        'auf dich hinweisen; beides löschen wir spätestens nach einem Jahr.'
    );
    expect(text).toContain(
      'Müssen wir eine Sicherung einspielen, wiederholen wir zuvor durchgeführte Löschungen, soweit wir sie noch ' +
        'nachvollziehen können.'
    );
  });

  it('erklärt das schrittweise Freischalten und den Widerspruch als eigenen Absatz (Jura 19.12.2026)', () => {
    const el = seite();
    const absatz = normalisiert(el.querySelector('[data-testid="dse-anteils-schalter"]')?.textContent ?? null);
    const widerspruch = normalisiert(el.querySelector('[data-testid="dse-anteils-widerspruch"]')?.textContent ?? null);

    expect(absatz).toContain('Konten, die zugestimmt haben, dass ein Admin sie einträgt');
    expect(absatz).toContain('sobald sie für irgendwen freigeschaltet ist');
    expect(absatz).toContain('Art. 6 Abs. 1 lit. f DSGVO');
    // Der Zählsatz kommt erst mit dem Folgeschritt
    expect(absatz).not.toContain('zählen wir je Gruppe');
    expect(widerspruch).toContain('Du kannst dieser Zuordnung widersprechen');
    expect(widerspruch).toContain('mit dem Tag des Eingangs');
  });

  it('nennt für die Summe der Saison die Seite „Fortschritt“, nicht die Startseite (nur mit Konto seit 13.12.2026)', () => {
    const absatz = Array.from(seite().querySelectorAll('p')).map((p) => normalisiert(p.textContent)).find((s) => s.includes('Saison mit Gemeinschaftsziel'));

    expect(absatz).toContain('zeigen wir allen Angemeldeten auf der Seite „Fortschritt“ die Summe');
    expect(absatz).not.toContain('Startseite');
  });

  /** Auflösung des Widerspruchs zu „Keine Übermittlung außerhalb der EU“ u. a. (Jura 28./30.11.2026). */
  const ABDECKUNG =
    'Diese Erklärung beschreibt die Verarbeitungen auf dieser Plattform.';
  const EMPFAENGER =
    'Weitere Empfänger der Daten aus der App gibt es nicht. Öffentliche Antworten, die wir ohne Namen ' +
    'außerhalb der App zeigen, sehen die Mitglieder der Signal-Gruppen Netzfeuerwehr und Erste Entdecker ' +
    'und die Öffentlichkeit auf gruene.social (siehe ‚Antworten außerhalb der App‘).';
  const EU =
    'Das gilt für die Verarbeitung in der App. Öffentliche Antworten, die wir ohne Namen auf gruene.social ' +
    'zeigen, sind öffentlich; Mastodon verteilt sie auch an Server außerhalb der EU (siehe ‚Antworten ' +
    'außerhalb der App‘).';

  function absatz(el: HTMLElement, testid: string): HTMLElement {
    return el.querySelector(`[data-testid="${testid}"]`) as HTMLElement;
  }

  it('Was diese Erklärung abdeckt: erster Satz nach Jura, der Satz zu fremden Websites bleibt dahinter, ohne Link', () => {
    const satz = absatz(seite(), 'dse-abdeckung');
    expect(normalisiert(satz.textContent)).toBe(
      ABDECKUNG + ' Sie beschreibt nicht, was auf anderen Websites geschieht, auf die von hier aus verlinkt wird.',
    );
    expect(satz.querySelector('a')).toBeNull();
  });

  it('Wo deine Daten liegen: Empfänger der Daten aus der App und was wir außerhalb zeigen', () => {
    const el = seite();
    expect(normalisiert(absatz(el, 'dse-empfaenger').textContent)).toBe(
      EMPFAENGER + ' Wir geben keine Daten zu Werbezwecken weiter, wir setzen keine Analysedienste Dritter ein, und wir verkaufen nichts.',
    );
    expect(abschnittIn(el, 'Wo deine Daten liegen')).not.toContain('Weitere Empfänger gibt es nicht.');
  });

  it('Keine Übermittlung außerhalb der EU: Absatz zu gruene.social direkt hinter dem fett gesetzten Absatz', () => {
    const el = seite();
    const neu = absatz(el, 'dse-eu-gruene-social');

    expect(normalisiert(neu.textContent)).toBe(EU);
    expect(normalisiert(neu.previousElementSibling?.querySelector('strong')?.textContent ?? null)).toMatch(
      /^Beiträge, Suchanfragen und verlinkte Bilder werden nicht/,
    );
    expect(abschnittIn(el, 'Keine Übermittlung außerhalb der EU')).toContain(EU);
  });

  it('„‚Antworten außerhalb der App‘“ verlinkt in beiden Sätzen auf #antworten-ausserhalb', () => {
    const el = seite();
    for (const testid of ['dse-empfaenger', 'dse-eu-gruene-social']) {
      const link = absatz(el, testid).querySelector('a') as HTMLAnchorElement;
      expect(link.getAttribute('href')).withContext(testid).toBe('/datenschutz#antworten-ausserhalb');
      expect(link.textContent?.trim()).withContext(testid).toBe('‚Antworten außerhalb der App‘');
    }
  });
});

/**
 * /datenschutz#antworten-ausserhalb (Anker ohne Schalter): Am Handy klebt der Kopf oben; der Anker muss
 * darunter landen, nicht dahinter (WCAG 2.4.11). Der Kopf greift die echte Regel
 * html:has(app-mobile-header) aus styles.css. Den Sprung des Routers (anchorScrolling in
 * app.config.ts: ein Takt nach NavigationEnd, window.scrollTo ohne scroll-padding) spielt der
 * Test nach, weil RouterTestingHarness den RouterScroller nicht startet.
 */
describe('DatenschutzComponent: Anker #antworten-ausserhalb unter dem klebenden Kopf', () => {
  let kopf: HTMLElement;

  beforeEach(() => {
    window.scrollTo(0, 0);
    kopf = document.createElement('app-mobile-header');
    kopf.style.cssText = 'position: fixed; top: 0; left: 0; right: 0; height: 57px; z-index: 10';
    document.body.prepend(kopf);
    // Bis 450 px Höhe klebt der Kopf nicht (styles.css), und so niedrig ist das Testfenster oft
    document.documentElement.style.setProperty('--kopf-klebt', '57px');
  });

  afterEach(() => {
    kopf.remove();
    document.documentElement.style.removeProperty('--kopf-klebt');
    window.scrollTo(0, 0);
  });

  it('landet nach dem Router-Sprung direkt unter dem Kopf, mit Fokus auf dem Absatz', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'datenschutz', component: DatenschutzComponent }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FunktionenService, useValue: mitLaeuft({ an: () => signal(false), stand$: () => new Subject<boolean | null>() }) },
      ],
    });
    const scroller = TestBed.inject(ViewportScroller);
    const routerSprung = jasmine.createSpy('routerSprung');
    TestBed.inject(Router)
      .events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe(() =>
        setTimeout(() => {
          // Wie scrollToAnchor ohne den anschließenden Fokus: Chrome rückt ein fokussierbares
          // Ziel beim Fokus selbst unter scroll-padding, andere Browser nicht verlässlich.
          const ziel = document.getElementById('antworten-ausserhalb')!;
          scroller.scrollToPosition([0, ziel.getBoundingClientRect().top + window.scrollY]);
          routerSprung();
        }),
      );

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/datenschutz#antworten-ausserhalb');
    await new Promise((fertig) => setTimeout(fertig, 50));

    const abstand = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
    const ziel = harness.routeNativeElement!.querySelector('#antworten-ausserhalb') as HTMLElement;
    const oben = ziel.getBoundingClientRect().top;

    expect(routerSprung).toHaveBeenCalledTimes(1);
    expect(abstand).withContext('scroll-padding-top der Regel für den klebenden Kopf').toBeGreaterThanOrEqual(57);
    expect(window.scrollY).withContext('die Seite ist gescrollt').toBeGreaterThan(0);
    expect(oben).withContext('Absatz nicht unter dem Kopf').toBeGreaterThanOrEqual(kopf.getBoundingClientRect().bottom);
    expect(Math.abs(oben - abstand)).withContext(`oben=${oben}, scroll-padding-top=${abstand}`).toBeLessThan(2);
    expect(document.activeElement).toBe(ziel);
  });

  it('springt selbst mit scrollIntoView, wenn das Ziel schon beim ersten Zeichnen steht', async () => {
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { fragment: 'antworten-ausserhalb' } } },
        { provide: FunktionenService, useValue: mitLaeuft({ an: () => signal(false), stand$: () => new Subject<boolean | null>() }) },
      ],
    });
    const springen = spyOn(Element.prototype, 'scrollIntoView');
    const fixture = TestBed.createComponent(DatenschutzComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((fertig) => setTimeout(fertig));

    expect(springen).toHaveBeenCalledOnceWith({ block: 'start' });
    expect(springen.calls.mostRecent().object).toBe(fixture.nativeElement.querySelector('#antworten-ausserhalb'));
    fixture.nativeElement.remove();
  });
});

/** Kontern-Häppchen (Schalter haeppchen, Jura-Akte 08.12.2026): der Browser-Speicher. */
describe('DatenschutzComponent: Kontern-Häppchen im Browser', () => {
  function seiteMit(an: boolean): HTMLElement {
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(an && name === 'haeppchen') }) },
      ],
    });
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('an: Schlüssel, acht Wochen, nichts an uns, nicht für Punkte, Löschen beim Abmelden', () => {
    const absatz = seiteMit(true).querySelector('[data-testid="dse-haeppchen-geraet"]')?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(absatz).toContain('Übst du eine Kontern-Übung (in dieser Erklärung auch „Kontern-Häppchen“), merkt sich dein Browser');
    expect(absatz).toContain('„gutgesagt-haeppchen“');
    expect(absatz).toContain('acht Wochen');
    // Jura 08.12.2026 (#945): „Später“ merkt auch den ersten Tipp
    expect(absatz).toContain('wenn du „Später“ wählst, an welcher Stelle du warst und was du schon getippt hast.');
    expect(absatz).toContain('geht nicht an uns und zählt nicht für Punkte, Rangliste oder Team');
    expect(absatz).toContain('den ganzen Eintrag löschen wir beim Abmelden');
  });

  it('mit Spickzettel im Konto: „außer du nutzt den Spickzettel im Konto (siehe unten)“ (Jura 10.12.2026)', () => {
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(name === 'haeppchen' || name === 'spickzettel_konto') }) },
      ],
    });
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    const absatz = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="dse-haeppchen-geraet"]')?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(absatz).toContain('geht nicht an uns, außer du nutzt den Spickzettel im Konto (siehe unten), und zählt nicht für Punkte');
  });

  it('stille Zeile (Schalter fortschritt_zeile): Satz zur ersten Übung nur mit Schalter (Jura 23.12.2026)', () => {
    expect(seiteMit(true).querySelector('[data-testid="dse-fortschritt-zeile"]')).toBeNull();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(name === 'haeppchen' || name === 'fortschritt_zeile') }) },
      ],
    });
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    const absatz = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="dse-haeppchen-geraet"]')?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(absatz).toContain(
      'Daraus zählt das Häppchen auch, wie viele Häppchen du geübt hast. War es deine erste Übung, bieten wir dir danach an, Punkte zu sammeln. Welche Antwort',
    );
  });

  it('stille Zeile: der Satz steht auch mit dem Schalter nach_und_nach', () => {
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(name === 'haeppchen' || name === 'nach_und_nach') }) },
      ],
    });
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="dse-fortschritt-zeile"]')).not.toBeNull();
  });

  it('nach_und_nach: Satz zu „Meine Antworten“ nur mit diesem Schalter (Jura 27.12.2026)', () => {
    const mit = (schalter: string): HTMLElement => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [DatenschutzComponent],
        providers: [
          provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
          { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(name === 'haeppchen' || name === schalter) }) },
        ],
      });
      const fixture = TestBed.createComponent(DatenschutzComponent);
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    };
    expect(mit('fortschritt_zeile').querySelector('[data-testid="dse-nach-und-nach"]')).toBeNull();
    const absatz = mit('nach_und_nach').querySelector('[data-testid="dse-haeppchen-geraet"]')?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(absatz).toContain(
      'Punkte zu sammeln. Zeigt „Meine Antworten“ keine Antwort von dir und spielst du beim Spielgefühl nicht mit, schaut auch diese Seite darin nach, ob du schon geübt hast, und lädt dich nur dann zum Spielgefühl ein. Welche Antwort',
    );
  });

  it('ohne Spickzettel im Konto: kein Zusatz', () => {
    const seite = seiteMit(true);
    expect(seite.querySelector('[data-testid="dse-haeppchen-geraet-konto"]')).toBeNull();
  });

  it('helle oder dunkle Darstellung im Browser, für alle (Jura 22.12.2026)', () => {
    const absatz = seiteMit(false).querySelector('[data-testid="dse-farbschema"]')?.textContent?.replace(/\s+/g, ' ').trim();
    expect(absatz).toBe(
      'Wählst du selbst die helle oder dunkle Darstellung, merkt sich dein Browser das unter dem Schlüssel „gutgesagt-farbschema“, ' +
        'damit die Seite so bleibt (§ 25 Abs. 2 Nr. 2 TDDDG). Der Eintrag geht nicht an uns. ' +
        'Folgt die Seite wieder deinem Gerät (Automatisch), löschen wir ihn.',
    );
  });

  it('aus: kein Absatz', () => {
    expect(seiteMit(false).querySelector('[data-testid="dse-haeppchen-geraet"]')).toBeNull();
    TestBed.resetTestingModule();
    const ohnePunkte = seiteMit(true);
    expect(ohnePunkte.querySelector('[data-testid="dse-haeppchen-punkte"]')).toBeNull();
    expect(ohnePunkte.querySelector('[data-testid="dse-widerspruch-statistik"]')).toBeNull();
    expect(ohnePunkte.querySelector('[data-testid="dse-team-haeppchen"]')).toBeNull();
  });

  it('Punkte (Schalter haeppchen_punkte): Woche, Art, Punkte, 400 Tage, Tipp nicht, Rückschluss genannt', () => {
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(name === 'haeppchen' || name === 'haeppchen_punkte') }) },
      ],
    });
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    const absatz = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="dse-haeppchen-punkte"]')?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(absatz).toContain('die Woche, die Art und die Punkte');
    expect(absatz).toContain('Deinen Tipp speichern wir nicht; an den Punkten lässt sich aber ablesen, ob er passte.');
    expect(absatz).toContain('400 Tagen');
    expect(absatz).toContain('erst ab 5 Mitgliedern');
    // Admin-Auswertung (#1019), Wortlaut Jura 13.12.2026 mit Rechtsgrundlage und Widerspruch
    expect(absatz).toContain(
      'Um zu sehen, ob Leute wiederkommen, zählen wir aus diesen Zeilen außerdem je abgeschlossener Woche (Montag bis Sonntag), wie viele Konten ein Häppchen geübt haben, und über die letzten sechs abgeschlossenen Wochen, wie viele Konten in mindestens zwei dieser Wochen geübt haben. Das sehen nur Admins, nur als Summe ohne Kennung; Werte unter 5 zeigen wir ohne Zahl. Gespeichert wird dafür nichts zusätzlich, außer bei einem Widerspruch: Dann merken wir uns die Kennung deines Kontos und den Tag des Eingangs, bis dein Konto gelöscht ist, und zählen dein Konto ab dann nicht mehr mit (Art. 6 Abs. 1 lit. c DSGVO in Verbindung mit Art. 21 Abs. 6 DSGVO). Rechtsgrundlage: Art. 9 Abs. 2 lit. j DSGVO in Verbindung mit § 27 BDSG (Statistik). Du kannst dem nach Art. 21 Abs. 6 DSGVO widersprechen, etwa per E-Mail.',
    );
    const widerspruchMail = (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>(
      '[data-testid="dse-haeppchen-punkte"] a[href^="mailto:"]',
    );
    expect(widerspruchMail?.textContent?.trim()).toBe('E-Mail');
    // Allgemeiner Abschnitt Widerspruchsrecht: Art. 21 Abs. 6 mit Verweis (Jura 13.12.2026)
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="dse-widerspruch-statistik"]')?.textContent?.replace(/\s+/g, ' ').trim(),
    ).toBe(
      'Der Auswertung der geübten Häppchen zu Statistikzwecken (siehe ‚Kontern-Häppchen‘) kannst du nach Artikel 21 Absatz 6 DSGVO jederzeit widersprechen; wir zählen dein Konto dann nicht mehr mit.',
    );
    // Verweis im Abschnitt „Teams“ (Jura SOLL 08.12.2026)
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="dse-team-haeppchen"]')?.textContent?.trim()).toBe(
      'Geübte Kontern-Häppchen zählen in einer eigenen Wochenzahl deines Teams mit (siehe ‚Kontern-Häppchen‘).',
    );
  });

  it('Wochen-Serie (Schalter wochen_serie): Juras Satz wörtlich im Punkte-Absatz, nur mit dem Schalter', () => {
    const seite = (schalter: string[]) => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [DatenschutzComponent],
        providers: [
          provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
          { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(schalter.includes(name)) }) },
        ],
      });
      const fixture = TestBed.createComponent(DatenschutzComponent);
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    };
    const mit = seite(['haeppchen', 'haeppchen_punkte', 'wochen_serie']);
    const satz = mit.querySelector('[data-testid="dse-haeppchen-punkte"] [data-testid="dse-wochen-serie"]')?.textContent?.replace(/\s+/g, ' ').trim();
    // Jura: Entwurf 16.12.2026 bis „unterbricht die Serie nicht.“, danach Wortlaut 09.12.2026
    expect(satz).toBe(
      'Aus diesen Zeilen errechnet der Dienst, ob du diese Woche ein Häppchen zu Ende geübt hast, wie viele Wochen in Folge und deinen längsten Lauf; das ist nur für dich abrufbar. Angezeigt wird höchstens, dass du diese Woche dabei bist. Eine Woche Pause im Monat unterbricht die Serie nicht. Es zählt nicht für Punkte, Rangliste oder Team, und Erinnerungen per Mail oder Push schicken wir dafür nicht. Weil wir die Zeilen nach 400 Tagen löschen, reicht auch der Rekord höchstens so weit zurück.',
    );
    expect(seite(['haeppchen', 'haeppchen_punkte']).querySelector('[data-testid="dse-wochen-serie"]')).toBeNull();
  });

  it('Punkteflug (Schalter punkteflug, #564): Level-Satz von Jura (10.12.2026) im Punkte-Absatz nur mit Schalter und Spielgefühl', () => {
    const seite = (schalter: string[]) => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [DatenschutzComponent],
        providers: [
          provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
          { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(schalter.includes(name)) }) },
        ],
      });
      const fixture = TestBed.createComponent(DatenschutzComponent);
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    };
    const satz = seite(['spielgefuehl_buehne', 'punkteflug'])
      .querySelector('[data-testid="dse-punkteflug"]')?.textContent?.replace(/\s+/g, ' ').trim();
    expect(satz).toBe('Aus deinen Punkten berechnen wir eine Stufe (Level), die nur du siehst; gespeichert wird sie nicht, sie kann also auch sinken.');
    expect(seite(['spielgefuehl_buehne']).querySelector('[data-testid="dse-punkteflug"]')).toBeNull();
    expect(seite(['punkteflug']).querySelector('[data-testid="dse-punkteflug"]')).toBeNull();
  });
});

/** Anregungen (#804): Absatz nach der Jura-Ampel vom 09.12.2026, Bedingung 7, nur mit dem Schalter. */
describe('DatenschutzComponent - Anregungen', () => {
  function seiteMit(an: boolean, startEinfach = false): HTMLElement {
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: FunktionenService,
          useValue: mitLaeuft({ an: (name: string) => signal((an && name === 'anregungen') || (startEinfach && name === 'start_einfach')) }),
        },
      ],
    });
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function text(seite: HTMLElement, testid: string): string {
    return (seite.querySelector(`[data-testid="${testid}"]`)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  it('ohne Schalter weder Absatz noch erweiterter Zweck', () => {
    const seite = seiteMit(false);
    expect(seite.querySelector('[data-testid="dse-anregungen"]')).toBeNull();
    expect(seite.querySelector('[data-testid="dse-gepostet-von-anregung"]')).toBeNull();
  });

  it('mit Schalter: Anregung, Zweck, Widerspruch über Melden, Link erst auf Klick, Kopieren', () => {
    const seite = seiteMit(true);
    const absatz = text(seite, 'dse-anregungen');

    expect(absatz).toContain('Posts, zu denen beim Einstellen ein Kniff angegeben ist, erscheinen zusätzlich auf der Seite „Anregungen“ als Anregung');
    expect(absatz).toContain('mit dem Kniff und dem Feld „Darum wirkt’s“');
    expect(absatz).not.toContain('Lernpunkt');
    expect(absatz).toContain('widersprechen, indem du den Post meldest');
    expect(absatz).toContain('erfasst alle Posts mit demselben Link oder demselben „Gepostet von“');
    expect(absatz).toContain('Der Link öffnet die Plattform erst, wenn du darauf klickst');
    expect(absatz).toContain('„Mach ich auch“ kopiert die Vorlage wie „Kopieren“');
    expect(absatz).toContain('eine eigene Zählung gibt es nicht');
    expect(text(seite, 'dse-gepostet-von-anregung')).toBe(', und ihn als Anregung vorzustellen');
    expect(absatz).not.toContain('Startseite');
  });

  it('auch mit der einfachen Startseite nennt der Absatz sie nicht: Sie zeigt keine Anregungen mehr (Startseite ruhiger, 01.01.2027)', () => {
    const seite = seiteMit(true, true);
    const absatz = text(seite, 'dse-anregungen');

    expect(absatz).toContain('„Gepostet von“ wie am Post selbst. Wer einen solchen Post eingestellt hat, sehen nur Angemeldete. Steht dein Konto');
    expect(absatz).not.toContain('Startseite');
    expect(seite.querySelector('[data-testid="dse-anregungen-startseite"]')).toBeNull();
  });
});

/** Update-Mail: Absatz „Neuigkeiten per Mail“ nach der Jura-Akte vom 09.12.2026, nur mit dem Schalter. */
describe('DatenschutzComponent - Neuigkeiten per Mail', () => {
  let http: HttpTestingController;

  function seiteMit(an: boolean, gespeichert?: boolean | 'fehler'): HTMLElement {
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(an && name === 'update_mail') }) },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    if (an) {
      http.expectNone(UPDATE_MAIL_DATENSCHUTZ_URL);
    } else if (gespeichert === 'fehler') {
      http.expectOne(UPDATE_MAIL_DATENSCHUTZ_URL).flush(null, { status: 500, statusText: 'Fehler' });
    } else {
      http.expectOne(UPDATE_MAIL_DATENSCHUTZ_URL).flush({ aktiv: false, gespeichert: !!gespeichert });
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const text = (seite: HTMLElement, testid: string) =>
    (seite.querySelector(`[data-testid="${testid}"]`)?.textContent ?? '').replace(/\s+/g, ' ').trim();

  afterEach(() => {
    http.match(MERKLISTE_DATENSCHUTZ_URL);
    http.match(SPICKZETTEL_DATENSCHUTZ_URL);
    http.match(BLOCKIEREN_DATENSCHUTZ_URL);
    http.match(THEMEN_DATENSCHUTZ_URL);
    http.match(UEBUNG_WUNSCH_DATENSCHUTZ_URL);
    http.match(UEBUNG_EINREICHEN_DATENSCHUTZ_URL);
    http.verify();
  });

  it('ohne Schalter und ohne gespeicherte Antworten kein Absatz', () => {
    expect(seiteMit(false, false).querySelector('[data-testid="dse-update-mail"]')).toBeNull();
  });

  it('ohne Schalter, aber mit gespeicherten Antworten: Absatz mit Zusatz (Jura F3)', () => {
    const seite = seiteMit(false, true);
    expect(seite.querySelector('[data-testid="dse-update-mail"]')).not.toBeNull();
    expect(text(seite, 'dse-update-mail-aus')).toBe(
      'Die Mail ist gerade ausgeschaltet; gespeicherte Antworten bewahren wir wie hier beschrieben auf.',
    );
  });

  it('antwortet der Server nicht, bleibt der Absatz', () => {
    expect(seiteMit(false, 'fehler').querySelector('[data-testid="dse-update-mail"]')).not.toBeNull();
  });

  it('mit Schalter: Daten, Auftragsverarbeiter, kein Tracking, Abbestellen, Grundlage, Frist', () => {
    const seite = seiteMit(true);
    const absatz = text(seite, 'dse-update-mail');
    expect(seite.querySelector('[data-testid="dse-update-mail-aus"]')).toBeNull();
    expect(seite.querySelector('#neuigkeiten-per-mail')).not.toBeNull();
    expect(absatz).toContain('höchstens alle vier Wochen');
    expect(absatz).toContain('Eine eigene Liste mit Mail-Adressen führen wir nicht');
    expect(absatz).toContain('die verdigado eG als unser Auftragsverarbeiter');
    expect(absatz).toContain('die Liste verlässt den Auftragsverarbeiter nicht');
    expect(absatz).toContain('Wir zählen nicht, ob du die Mail öffnest oder auf Links klickst');
    expect(absatz).toContain('außer dem Link zum Abbestellen');
    expect(absatz).toContain(
      'Bestellt dein Mailprogramm über die Kopfzeile selbst ab, steht das Zeichen mit der Adresse deines Mailanbieters 14 Tage im Protokoll unseres Gateways.',
    );
    expect(absatz).toContain('jederzeit im Profilmenü unter „Datenschutz-Einstellungen“');
    expect(absatz).toContain('mit einem Klick auf den Link in jeder Mail, ohne Anmeldung');
    expect(absatz).toContain('Artikel 9 Absatz 2 Buchstabe a DSGVO');
    expect(absatz).toContain('drei Jahre');
  });
});

/** Probiermodus (Schalter probiermodus, Jura-Akte 09.12.2026, Bedingung 6). */
describe('DatenschutzComponent: Probiermodus', () => {
  function seiteMit(an: boolean): HTMLElement {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(an && name === 'probiermodus') }) },
      ],
    });
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('an: „Ausprobieren ohne Konto“ und der Probe-Schlüssel unter „Im Browser gespeichert“', () => {
    const seite = seiteMit(true);
    const ausprobieren = abschnittIn(seite, 'Ausprobieren ohne Konto');
    expect(ausprobieren).toContain('Was du dabei schreibst oder wählst, geht nicht an unsere Server');
    expect(ausprobieren).toContain('Deinen eigenen Text lesen wir ohne Konto nicht gegen');
    expect(ausprobieren).toContain('Ohne deinen Klick veröffentlichen wir nichts');
    const browser = abschnittIn(seite, 'Im Browser gespeichert');
    expect(browser).toContain('„gutgesagt-probe“');
    expect(browser).toContain('„gutgesagt-kommentar-entwurf“');
    expect(browser).toContain('bleibt nur in diesem Tab (und in Kopien, die du selbst davon machst), bis du ihn schließt');
    expect(browser).toContain('keine Kennung, keinen Prüfwert und keinen Zeitpunkt');
  });

  it('aus: kein Absatz zum Ausprobieren, der Kommentar-Schlüssel steht trotzdem', () => {
    const seite = seiteMit(false);
    expect(seite.querySelector('[data-testid="dse-ausprobieren"]')).toBeNull();
    expect(seite.querySelector('[data-testid="dse-probe-geraet"]')).toBeNull();
    expect(abschnittIn(seite, 'Im Browser gespeichert')).toContain('„gutgesagt-kommentar-entwurf“');
  });
});

/** Merkliste: Absatz unter „Bewertungen“, auch nach dem Ausschalten, solange Einträge da sind (Jura 09.12.2026). */
describe('DatenschutzComponent - Merkliste nach dem Ausschalten', () => {
  let http: HttpTestingController;

  function seiteMit(an: boolean, gespeichert?: boolean | 'fehler'): HTMLElement {
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(an && name === 'merkliste') }) },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    if (an) {
      http.expectNone(MERKLISTE_DATENSCHUTZ_URL);
    } else if (gespeichert === 'fehler') {
      http.expectOne(MERKLISTE_DATENSCHUTZ_URL).flush(null, { status: 500, statusText: 'Fehler' });
    } else {
      http.expectOne(MERKLISTE_DATENSCHUTZ_URL).flush({ aktiv: false, gespeichert: !!gespeichert });
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => {
    http.match(UPDATE_MAIL_DATENSCHUTZ_URL);
    http.match(SPICKZETTEL_DATENSCHUTZ_URL);
    http.match(BLOCKIEREN_DATENSCHUTZ_URL);
    http.match(THEMEN_DATENSCHUTZ_URL);
    http.match(UEBUNG_WUNSCH_DATENSCHUTZ_URL);
    http.match(UEBUNG_EINREICHEN_DATENSCHUTZ_URL);
    http.verify();
  });

  const absatz = (seite: HTMLElement) => seite.querySelector('[data-testid="dse-merkliste"]');

  it('ohne Schalter und ohne Einträge kein Absatz', () => {
    expect(absatz(seiteMit(false, false))).toBeNull();
  });

  it('ohne Schalter, aber mit Einträgen: Absatz mit Zusatz', () => {
    const seite = seiteMit(false, true);
    expect(absatz(seite)).not.toBeNull();
    expect(seite.querySelector('[data-testid="dse-merkliste-aus"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Die Merkliste ist gerade ausgeschaltet; gespeicherte Einträge bewahren wir wie hier beschrieben auf, ' +
        'und ist sie länger als drei Monate aus, löschen wir sie.',
    );
  });

  it('antwortet der Server nicht, bleibt der Absatz', () => {
    expect(absatz(seiteMit(false, 'fehler'))).not.toBeNull();
  });

  it('mit Schalter: Absatz ohne Zusatz, keine Abfrage', () => {
    const seite = seiteMit(true);
    expect(absatz(seite)).not.toBeNull();
    expect(seite.querySelector('[data-testid="dse-merkliste-aus"]')).toBeNull();
  });
});

/** Spickzettel im Konto (Jura 10.12.2026): ein Absatz unter den Häppchen, auch nach dem Ausschalten, solange Einträge da sind. */
describe('DatenschutzComponent - Spickzettel im Konto', () => {
  let http: HttpTestingController;

  function seiteMit(an: boolean, gespeichert?: boolean): HTMLElement {
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(an && name === 'spickzettel_konto') }) },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    if (an) {
      http.expectNone(SPICKZETTEL_DATENSCHUTZ_URL);
    } else {
      http.expectOne(SPICKZETTEL_DATENSCHUTZ_URL).flush({ aktiv: false, gespeichert: !!gespeichert });
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => {
    http.match(UPDATE_MAIL_DATENSCHUTZ_URL);
    http.match(MERKLISTE_DATENSCHUTZ_URL);
    http.match(BLOCKIEREN_DATENSCHUTZ_URL);
    http.match(THEMEN_DATENSCHUTZ_URL);
    http.match(UEBUNG_WUNSCH_DATENSCHUTZ_URL);
    http.match(UEBUNG_EINREICHEN_DATENSCHUTZ_URL);
    http.verify();
  });

  const absatz = (seite: HTMLElement) =>
    seite.querySelector('[data-testid="dse-spickzettel-konto"]')?.textContent?.replace(/\s+/g, ' ').trim() ?? null;

  it('mit Schalter: was gespeichert wird, Grundlage, Übernahme mit „Nein“, Entfernen und Löschen', () => {
    const text = absatz(seiteMit(true))!;
    expect(text).toContain('das Häppchen (Woche und Art) und den Tag');
    expect(text).toContain('Den Text der Regel speichern wir dafür nicht');
    expect(text).toContain('Art. 6 Abs. 1 lit. a und Art. 9 Abs. 2 lit. a DSGVO');
    expect(text).toContain('Hast du eingewilligt und steht dort schon etwas, fragen wir dich, ob du es in dein Konto übernehmen willst');
    expect(text).toContain('mit „Nein“ bleibt es im Browser, bis du dich abmeldest');
    expect(text).toContain('mit „Entfernen“ löschen');
    expect(text).toContain('sofort, wenn du deine Einwilligung widerrufst, mit deinem Konto und wenn wir ein Häppchen entfernen');
    expect(text).not.toContain('gerade ausgeschaltet');
  });

  it('ohne Schalter und ohne Einträge kein Absatz', () => {
    expect(absatz(seiteMit(false, false))).toBeNull();
  });

  it('ohne Schalter, aber mit Einträgen: Absatz mit Zusatz', () => {
    expect(absatz(seiteMit(false, true))).toContain('Der Spickzettel im Konto ist gerade ausgeschaltet');
  });
});

/** Blockieren: Absatz unter „Meldungen von Beiträgen“, auch nach dem Ausschalten, solange Einträge da sind. */
describe('DatenschutzComponent - Blockieren nach dem Ausschalten', () => {
  let http: HttpTestingController;

  function seiteMit(an: boolean, gespeichert?: boolean | 'fehler'): HTMLElement {
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(an && name === 'blockieren') }) },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    if (an) {
      http.expectNone(BLOCKIEREN_DATENSCHUTZ_URL);
    } else if (gespeichert === 'fehler') {
      http.expectOne(BLOCKIEREN_DATENSCHUTZ_URL).flush(null, { status: 500, statusText: 'Fehler' });
    } else {
      http.expectOne(BLOCKIEREN_DATENSCHUTZ_URL).flush({ aktiv: false, gespeichert: !!gespeichert });
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => {
    http.match(UPDATE_MAIL_DATENSCHUTZ_URL);
    http.match(MERKLISTE_DATENSCHUTZ_URL);
    http.match(SPICKZETTEL_DATENSCHUTZ_URL);
    http.match(THEMEN_DATENSCHUTZ_URL);
    http.match(UEBUNG_WUNSCH_DATENSCHUTZ_URL);
    http.match(UEBUNG_EINREICHEN_DATENSCHUTZ_URL);
    http.verify();
  });

  const absatz = (seite: HTMLElement) => seite.querySelector('[data-testid="dse-blockieren"]');

  it('ohne Schalter und ohne Einträge kein Absatz', () => {
    expect(absatz(seiteMit(false, false))).toBeNull();
  });

  it('ohne Schalter, aber mit Einträgen: derselbe Absatz', () => {
    expect(absatz(seiteMit(false, true))?.textContent).toContain('ebenso, wenn wir die Funktion drei Monate lang');
  });

  it('antwortet der Server nicht, bleibt der Absatz', () => {
    expect(absatz(seiteMit(false, 'fehler'))).not.toBeNull();
  });

  it('mit Schalter: Absatz, keine Abfrage', () => {
    expect(absatz(seiteMit(true))).not.toBeNull();
  });

  it('auf intern oder 50/50 (für die Person aus, für andere an): Absatz für alle (Art. 13)', () => {
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: FunktionenService,
          useValue: { an: () => signal(false), laeuft: (name: string) => signal(name === 'blockieren') },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();

    http.expectNone(BLOCKIEREN_DATENSCHUTZ_URL);
    expect(absatz(fixture.nativeElement as HTMLElement)).not.toBeNull();
  });
});

describe('DatenschutzComponent - Weg-Zeile (Schalter start_einfach)', () => {
  function seiteMit(an: boolean, merker = true): HTMLElement {
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(an && name === 'start_einfach') }) },
        { provide: RICHTUNG_MERKER, useValue: merker },
      ],
    });
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  // Wegweiser: Wortlaut Jura 17.12.2026, Kurzprüfung
  it('mit Schalter: Wegweiser mit Richtungs-Vermerk, ohne Ausblende-Vermerk (seit 19.12.2026 kein „×“)', () => {
    const absatz = seiteMit(true).querySelector('[data-testid="dse-weg-zeile"]')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    expect(absatz).toBe(
      'Auf der Startseite wählst du mit dem Wegweiser, wofür du Gut gesagt gerade nutzt: Finden, Üben oder ' +
        'Mitschreiben. Ob du schon geübt oder mitgeschrieben hast und ob „Meine“ im Menü steht, liest er nur aus dem, ' +
        'was schon da ist: dem Eintrag zu den Kontern-Häppchen in deinem Browser und, wenn du angemeldet bist, deinen ' +
        'Beiträgen und Einwürfen, deiner Merkliste, deinem Spickzettel im Konto, „Zuletzt von dir genutzt“ und deinen ' +
        'Blockierungen. „Meine“ steht im Menü, sobald es dort etwas für dich gibt. Der Wegweiser speichert dazu nichts. Erst ' +
        'wenn du selbst eine Richtung antippst, merkt sich dein Browser unter dem festen Schlüssel ' +
        '„gutgesagt-richtung“, welche Richtung du gewählt hast, welche du schon angetippt hast und zu welchen der kurze' +
        ' Rundgang schon gezeigt wurde, damit der Wegweiser deine Wahl behält und den Rundgang nicht bei jedem Besuch ' +
        'wiederholt (§ 25 Abs. 2 Nr. 2 TDDDG, für diese von dir gewählte Funktion). Der Eintrag enthält keine Kennung ' +
        'und keinen Zeitpunkt; unser Server erfährt davon nichts. Löschen kannst du ihn mit den Websitedaten dieser Seite.',
    );
  });

  it('Schalter NAV_HINWEISE_MERKER und RUNDGANG_ANGEBOT_MERKER: Absatz nur bei an', () => {
    for (const an of [true, false]) {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [DatenschutzComponent],
        providers: [
          provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
          { provide: FunktionenService, useValue: mitLaeuft({ an: () => signal(false) }) },
          { provide: NAV_HINWEISE_MERKER, useValue: an },
          { provide: RUNDGANG_ANGEBOT_MERKER, useValue: an },
        ],
      });
      const fixture = TestBed.createComponent(DatenschutzComponent);
      fixture.detectChanges();
      const seite = fixture.nativeElement as HTMLElement;
      expect(!!seite.querySelector('[data-testid="dse-nav-hinweise"]')).withContext(`nav ${an}`).toBe(an);
      expect(!!seite.querySelector('[data-testid="dse-rundgang-angebot"]')).withContext(`angebot ${an}`).toBe(an);
      if (an) {
        const text = seite.querySelector('[data-testid="dse-rundgang-angebot"]')?.textContent?.replace(/\s+/g, ' ') ?? '';
        expect(text).toContain(
          'Sagst du „Zeig es mir“ oder „Nein danke“ oder startest du den Rundgang selbst, merkt sich dein Browser das je Angebot unter einem Schlüssel der Form „gutgesagt-angebot-…-angeboten“, damit das Angebot nicht wiederkommt (§ 25 Abs. 2 Nr. 2 TDDDG).',
        );
      }
    }
  });

  it('Not-Aus RICHTUNG_MERKER: kein Satz zu „gutgesagt-richtung“ (Review #1088 Befund 10)', () => {
    const seite = seiteMit(true, false);
    const absatz = seite.querySelector('[data-testid="dse-weg-zeile"]')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    expect(seite.querySelector('[data-testid="dse-richtung-merker"]')).toBeNull();
    expect(absatz).not.toContain('gutgesagt-richtung');
    expect(absatz.endsWith('„Meine“ steht im Menü, sobald es dort etwas für dich gibt. Der Wegweiser speichert dazu nichts.')).toBeTrue();
    expect(absatz).not.toContain('Löschen');
  });

  it('ohne Schalter: kein Absatz', () => {
    expect(seiteMit(false).querySelector('[data-testid="dse-weg-zeile"]')).toBeNull();
  });
});

/** „Das will ich“: Absatz unter „Bewertungen“, solange an oder Stimmen gespeichert. */
describe('DatenschutzComponent - Das will ich', () => {
  function seiteMit(an: boolean, gespeichert?: boolean): HTMLElement {
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(an && name === 'uebung_wunsch') }) },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    if (an) {
      http.expectNone(UEBUNG_WUNSCH_DATENSCHUTZ_URL);
    } else {
      http.expectOne(UEBUNG_WUNSCH_DATENSCHUTZ_URL).flush({ aktiv: false, gespeichert: !!gespeichert });
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const absatz = (seite: HTMLElement) => seite.querySelector('[data-testid="dse-uebung-wunsch"]');

  it('ohne Schalter und ohne Stimmen kein Absatz', () => {
    expect(absatz(seiteMit(false, false))).toBeNull();
  });

  it('ohne Schalter, aber mit Stimmen: Absatz', () => {
    expect(absatz(seiteMit(false, true))).not.toBeNull();
  });

  it('mit Schalter: Absatz mit Zahl ab fünf und Rücknahme', () => {
    const text = absatz(seiteMit(true))?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(text).toContain('erst ab fünf');
    expect(text).toContain('Tippst du noch einmal, löschen wir deine Stimme sofort');
    expect(text).toContain('weil es eine Übung gibt oder die Funktion aus ist');
  });

  it('berechtigtes Interesse mit Widerspruch; Ziel des Links unter dem Knopf', () => {
    const p = absatz(seiteMit(true));
    expect(p?.id).toBe('das-will-ich');
    const text = p?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    expect(text).toContain(
      'Rechtsgrundlage ist unser berechtigtes Interesse, vor dem Bau zu erfahren, wie groß der Bedarf ist (Art. 6 Abs. 1 lit. f DSGVO). ' +
        'Du kannst widersprechen (Art. 21 DSGVO); dann löschen wir deine Stimme.',
    );
    expect(text).not.toContain('Einwilligung');
  });
});

describe('DatenschutzComponent - Übungen einreichen', () => {
  function seiteMit(an: boolean, gespeichert?: boolean): HTMLElement {
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FunktionenService, useValue: mitLaeuft({ an: (name: string) => signal(an && name === 'uebung_einreichen') }) },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    if (an) {
      http.expectNone(UEBUNG_EINREICHEN_DATENSCHUTZ_URL);
    } else {
      http.expectOne(UEBUNG_EINREICHEN_DATENSCHUTZ_URL).flush({ aktiv: false, gespeichert: !!gespeichert });
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const absatz = (seite: HTMLElement) => seite.querySelector('[data-testid="dse-uebung-einreichen"]');

  it('ohne Schalter und ohne Einreichungen kein Absatz', () => {
    expect(absatz(seiteMit(false, false))).toBeNull();
  });

  it('ohne Schalter, aber mit Einreichungen: Absatz', () => {
    expect(absatz(seiteMit(false, true))).not.toBeNull();
  });

  it('mit Schalter: Absatz mit Frist und Widerruf', () => {
    const text = absatz(seiteMit(true))?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(text).toContain('nach 90 Tagen');
    expect(text).toContain('ohne Namen und ohne Kennung');
  });

  it('mit Schalter: Aufbewahrung, Widerspruch, Meldeweg und Punkte-Quelle im Wortlaut von Jura (23.12.2026)', () => {
    const seite = seiteMit(true);
    const text = absatz(seite)?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(text).toContain(
      'Den Eintrag zu einer erschienenen Übung behalten wir, solange dein Konto besteht, weil deine Punkte daraus ' +
        'berechnet werden. Lehnen wir deine Übung ab oder nehmen sie zurück und hältst du das für falsch, schreib uns; ' +
        'dann prüfen wir es noch einmal.',
    );
    expect(text).toContain(
      'und du bekommst Punkte dafür, wenn du Punkte sammelst und dem Text zum Spielgefühl zugestimmt hast, der Übungen nennt.',
    );
    expect(text).toContain('Stimmt mit einer Übung etwas nicht, auch rechtlich, nutze „Melden“ bei der Übung oder schreib an ');
    expect(absatz(seite)?.id).toBe('uebung-einreichen');
    expect(abschnittIn(seite, 'Punkte')).toContain('und den Zählern daran und deinen freigegebenen Übungen');
  });

  it('ohne Schalter und Einreichungen nennt der Punkte-Absatz keine Übungen', () => {
    expect(abschnittIn(seiteMit(false, false), 'Punkte')).not.toContain('freigegebenen Übungen');
  });
});

describe('Datenschutzerklärung: Einladung zur Nutzerumfrage (§ 25 TDDDG)', () => {
  function seiteMit(link: string | null): HTMLElement {
    TestBed.configureTestingModule({
      imports: [DatenschutzComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: UmfrageService, useValue: { link: signal(link) } },
      ],
    });
    const fixture = TestBed.createComponent(DatenschutzComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('ohne Link kein Absatz', () => {
    const seite = seiteMit(null);
    expect(seite.querySelector('[data-testid="dse-umfrage"]')).toBeNull();
    expect(seite.querySelector('[data-testid="dse-umfrage-geraet"]')).toBeNull();
  });

  it('mit Link: Eintrag erst nach dem Klick, keine Angaben mit dem Link, nichts von „anonym“', () => {
    const seite = seiteMit('https://umfrage.example.org/r');
    const geraet = abschnittIn(seite, 'Weitere Einträge').replace(/\s+/g, ' ');
    expect(geraet).toContain('„gutgesagt-umfrage-weggeklickt“');
    expect(geraet).toContain('Vorher speichern wir dafür nichts.');
    const link = seite.querySelector('[data-testid="dse-umfrage"]')!.textContent!.replace(/\s+/g, ' ');
    expect(link).toContain('Die App hängt an den Link nichts über dich an');
    expect(link).toContain('erfährt der Anbieter der Umfrage wie bei jeder Website deine IP-Adresse und Angaben zu deinem Browser');
    expect(geraet).toContain('schließt du in einer späteren Runde wieder, ersetzt der neue Tag den alten');
    const absatz = seite.querySelector('[data-testid="dse-umfrage"]')!;
    expect(absatz.previousElementSibling?.textContent?.trim()).toBe('Nutzerumfrage');
    expect(absatz.closest('section')!.lastElementChild).toBe(absatz);
    expect(link + geraet.slice(geraet.indexOf('Schließt du die Zeile'), geraet.indexOf('Dein Profilbild'))).not.toContain('anonym');
  });
});
