import { signal } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';

import { FunktionenService } from '../../services/funktionen.service';
import { keycloakAnmelden } from '../../login/keycloak-anmeldung';
import { AuthService } from '../../auth/auth.service';
import { MeilensteinHinweisService } from '../../meine-beitraege/meilenstein-hinweis.service';
import { MEILENSTEINE_GESEHEN_SCHLUESSEL } from '../../meine-beitraege/meilenstein-merker';
import { SpielgefuehlService, SpielgefuehlStand, SpielgefuehlStufe } from '../../services/spielgefuehl.service';
import { WEGMARKEN_GERAET as SCHALTER } from '../geraetespeicher-schalter';
import {
  WEGMARKEN_GERAET_SCHLUESSEL,
  wegmarkeGeraetVermerken,
  wegmarkenGeraetEntfernen,
  wegmarkenGeraetLesen,
} from './wegmarken-geraet';
import { MOMENT_FRIST_MS, WegmarkenGeraetService } from './wegmarken-geraet.service';
import { BuehneService } from '../buehne/buehne.service';

function eintrag(): unknown {
  const roh = localStorage.getItem(WEGMARKEN_GERAET_SCHLUESSEL);
  return roh === null ? null : JSON.parse(roh);
}

describe('Wegmarken auf dem Gerät: Speicher (Jura 28.11.2026)', () => {
  afterEach(() => localStorage.removeItem(WEGMARKEN_GERAET_SCHLUESSEL));

  it('merkt nur Kennungen unter dem festen Schlüssel, ohne Angaben über die Person', () => {
    expect(wegmarkeGeraetVermerken('neugier-1')).toBeTrue();
    expect(wegmarkeGeraetVermerken('neugier-1')).toBeFalse();
    expect(wegmarkeGeraetVermerken('antwort-gepostet-1')).toBeTrue();
    expect(WEGMARKEN_GERAET_SCHLUESSEL).toBe('gutgesagt-wegmarken-geraet');
    expect(eintrag()).toEqual(['antwort-gepostet-1', 'neugier-1']);
  });

  it('übergeht Unbekanntes und kaputte Einträge', () => {
    localStorage.setItem(WEGMARKEN_GERAET_SCHLUESSEL, JSON.stringify(['neugier-1', 'kim-1', 7]));
    expect([...(wegmarkenGeraetLesen() ?? [])]).toEqual(['neugier-1']);
    localStorage.setItem(WEGMARKEN_GERAET_SCHLUESSEL, '{kaputt');
    expect(wegmarkenGeraetLesen()).toBeNull();
  });

  it('entfernt den Eintrag ganz', () => {
    wegmarkeGeraetVermerken('neugier-1');
    wegmarkenGeraetEntfernen();
    expect(eintrag()).toBeNull();
  });
});

describe('WegmarkenGeraetService (Jura 28.11.2026)', () => {
  let kennung: string | null;
  let schalterAn: boolean;
  let stand$: BehaviorSubject<SpielgefuehlStand | null | undefined>;
  let laden: jasmine.Spy<(still?: boolean) => Observable<SpielgefuehlStand | null>>;
  let zeigen: jasmine.Spy;

  function stand(stufe: SpielgefuehlStufe | null): SpielgefuehlStand {
    return { stufe } as SpielgefuehlStand;
  }

  function dienst(): WegmarkenGeraetService {
    zeigen = jasmine.createSpy('zeigen');
    laden = jasmine.createSpy('laden').and.returnValue(of(stand('fuer_mich')));
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { getCurrentUserId: () => kennung } },
        { provide: SpielgefuehlService, useValue: { stand$: stand$.asObservable(), laden } },
        { provide: MeilensteinHinweisService, useValue: { zeigen } },
        { provide: SCHALTER, useValue: schalterAn },
      ],
    });
    return TestBed.inject(WegmarkenGeraetService);
  }

  beforeEach(() => {
    kennung = 'kim-1';
    schalterAn = true;
    stand$ = new BehaviorSubject<SpielgefuehlStand | null | undefined>(stand('fuer_mich'));
    localStorage.setItem(MEILENSTEINE_GESEHEN_SCHLUESSEL, '[]');
  });
  afterEach(() => {
    localStorage.removeItem(WEGMARKEN_GERAET_SCHLUESSEL);
    localStorage.removeItem(MEILENSTEINE_GESEHEN_SCHLUESSEL);
  });

  describe('Erste Antwort gepostet', () => {
    it('vermerkt sie beim ersten Mal und nennt sie in der Snackbar der Meilensteine', () => {
      const d = dienst();
      d.antwortGepostet();
      d.antwortGepostet();
      expect(eintrag()).toEqual(['antwort-gepostet-1']);
      expect(zeigen).toHaveBeenCalledOnceWith('Meilenstein erreicht: Erste Antwort gepostet');
      // Nichts davon im Merker der gesehenen Meilensteine
      expect(localStorage.getItem(MEILENSTEINE_GESEHEN_SCHLUESSEL)).toBe('[]');
    });

    it('gilt auch mit Stufe Rangliste', () => {
      stand$.next(stand('rangliste'));
      dienst().antwortGepostet();
      expect(eintrag()).toEqual(['antwort-gepostet-1']);
    });

    for (const stufe of ['aus', null] as const) {
      it(`macht ohne Spielgefühl (Stufe ${stufe}) gar nichts`, () => {
        stand$.next(stand(stufe));
        dienst().antwortGepostet();
        expect(eintrag()).toBeNull();
        expect(zeigen).not.toHaveBeenCalled();
      });
    }

    it('macht ohne Schalter spielgefuehl_buehne (Stand null) nichts', () => {
      stand$.next(null);
      dienst().antwortGepostet();
      expect(eintrag()).toBeNull();
    });

    it('macht ohne Anmeldung nichts und fragt nicht einmal nach der Stufe', () => {
      kennung = null;
      stand$.next(undefined);
      dienst().antwortGepostet();
      expect(laden).not.toHaveBeenCalled();
      expect(eintrag()).toBeNull();
    });

    it('fragt die Stufe still nach, wenn sie im Besuch noch nicht geladen ist', () => {
      stand$.next(undefined);
      dienst().antwortGepostet();
      expect(laden).toHaveBeenCalledOnceWith(true);
      expect(eintrag()).toEqual(['antwort-gepostet-1']);
    });

    it('gilt bei einem Fehler beim Nachfragen als nein', () => {
      stand$.next(undefined);
      const d = dienst();
      laden.and.returnValue(throwError(() => new Error('Netz')));
      d.antwortGepostet();
      expect(eintrag()).toBeNull();
    });

    it('greift mit Not-Aus nicht auf den Speicher zu', () => {
      schalterAn = false;
      const lesen = spyOn(Storage.prototype, 'getItem').and.callThrough();
      const schreiben = spyOn(Storage.prototype, 'setItem').and.callThrough();
      dienst().antwortGepostet();
      expect(lesen).not.toHaveBeenCalledWith(WEGMARKEN_GERAET_SCHLUESSEL);
      expect(schreiben).not.toHaveBeenCalledWith(WEGMARKEN_GERAET_SCHLUESSEL, jasmine.anything());
      expect(zeigen).not.toHaveBeenCalled();
    });
  });

  describe('Neugier befriedigt', () => {
    it('vermerkt sie mit Spielgefühl und zeigt den Moment als gemerkt, nur einmal', () => {
      const d = dienst();
      d.rundgangFertig();
      expect(d.moment()?.wegmarke.name).toBe('Neugier befriedigt');
      expect(d.moment()?.gemerkt).toBeTrue();
      expect(eintrag()).toEqual(['neugier-1']);
      d.schliessen();
      d.rundgangFertig();
      expect(d.moment()).toBeNull();
    });

    it('schließt nach spätestens 10 Sekunden von selbst und gibt die Bühne frei (H2)', fakeAsync(() => {
      const d = dienst();
      d.rundgangFertig();
      tick(0);
      expect(d.moment()).not.toBeNull();
      expect(TestBed.inject(BuehneService).frei('meldung', 'rueckmeldung')).toBeFalse();
      tick(MOMENT_FRIST_MS - 1);
      expect(d.moment()).not.toBeNull();
      tick(1);
      expect(d.moment()).toBeNull();
      expect(TestBed.inject(BuehneService).frei('meldung', 'rueckmeldung')).toBeTrue();
    }));

    it('die Frist ruht bei Fokus oder Zeiger auf der Karte und beginnt danach von vorn (WCAG 2.2.1)', fakeAsync(() => {
      const d = dienst();
      d.rundgangFertig();
      tick(0);
      tick(MOMENT_FRIST_MS - 1000);
      d.pausieren();
      tick(MOMENT_FRIST_MS * 3);
      expect(d.moment()).not.toBeNull();
      d.fortsetzen();
      tick(MOMENT_FRIST_MS - 1);
      expect(d.moment()).not.toBeNull();
      tick(1);
      expect(d.moment()).toBeNull();
    }));

    // Einführung A+ (12.12.2026): ohne Konto keine Meilenstein-Sprache
    it('zeigt ohne Anmeldung keinen Moment und speichert nichts', () => {
      kennung = null;
      const d = dienst();
      d.rundgangFertig();
      expect(d.moment()).toBeNull();
      expect(eintrag()).toBeNull();
    });

    it('zeigt ohne Spielgefühl keinen Moment und speichert nichts', () => {
      stand$.next(stand('aus'));
      const d = dienst();
      d.rundgangFertig();
      expect(d.moment()).toBeNull();
      expect(eintrag()).toBeNull();
    });

    it('entfällt, wenn gerade eine andere Rückmeldung spricht (Bühne)', () => {
      const d = dienst();
      const buehne = TestBed.inject(BuehneService);
      buehne.einmalig('punkteflug', 'rueckmeldung');
      d.rundgangFertig();
      expect(d.moment()).toBeNull();
      // Nicht vermerkt: Beim nächsten „Fertig“ mit freier Bühne kommt er
      buehne.abmelden('punkteflug');
      d.rundgangFertig();
      expect(d.moment()?.gemerkt).toBeTrue();
    });

    it('zeigt ohne Speicher (privates Fenster) den Moment ohne Vermerk', () => {
      const d = dienst();
      spyOn(Storage.prototype, 'getItem').and.throwError('gesperrt');
      d.rundgangFertig();
      expect(d.moment()?.gemerkt).toBeFalse();
    });

    it('zeigt mit Not-Aus nur den Moment, ohne Speicherzugriff', () => {
      schalterAn = false;
      const lesen = spyOn(Storage.prototype, 'getItem').and.callThrough();
      const d = dienst();
      d.rundgangFertig();
      expect(d.moment()?.gemerkt).toBeFalse();
      expect(lesen).not.toHaveBeenCalledWith(WEGMARKEN_GERAET_SCHLUESSEL);
      expect(eintrag()).toBeNull();
    });
  });

  describe('erreichte', () => {
    it('liefert die vermerkten in fester Reihenfolge, als Wegmarken auf dem Gerät', () => {
      wegmarkeGeraetVermerken('neugier-1');
      wegmarkeGeraetVermerken('antwort-gepostet-1');
      const liste = dienst().erreichte(true);
      expect(liste.map((w) => w.kennung)).toEqual(['antwort-gepostet-1', 'neugier-1']);
      expect(liste.every((w) => w.art === 'weg' && w.erreicht && w.geraet)).toBeTrue();
    });

    it('liefert nichts ohne wirksame Stufe, ohne Anmeldung oder mit Not-Aus', () => {
      wegmarkeGeraetVermerken('neugier-1');
      expect(dienst().erreichte(false)).toEqual([]);
      TestBed.resetTestingModule();
      kennung = null;
      expect(dienst().erreichte(true)).toEqual([]);
      TestBed.resetTestingModule();
      kennung = 'kim-1';
      schalterAn = false;
      expect(dienst().erreichte(true)).toEqual([]);
    });
  });
});

describe('Wegmarken auf dem Gerät: Löschen (Jura 28.11.2026)', () => {
  afterEach(() => localStorage.removeItem(WEGMARKEN_GERAET_SCHLUESSEL));

  function spielgefuehl(): SpielgefuehlService {
    TestBed.configureTestingModule({
      providers: [{ provide: FunktionenService, useValue: { stand$: () => of(false), an: () => signal(false) } }],
    });
    return TestBed.inject(SpielgefuehlService);
  }

  for (const stufe of ['aus', null] as const) {
    it(`löscht bei Spielgefühl ${stufe} (auch von einem anderen Gerät gemeldet)`, () => {
      wegmarkeGeraetVermerken('neugier-1');
      spielgefuehl().melden({ stufe } as SpielgefuehlStand);
      expect(eintrag()).toBeNull();
    });
  }

  it('löscht ohne Schalter spielgefuehl_buehne (Stand null)', () => {
    wegmarkeGeraetVermerken('neugier-1');
    spielgefuehl().melden(null);
    expect(eintrag()).toBeNull();
  });

  it('behält ihn bei „Nur für mich“ und Rangliste', () => {
    wegmarkeGeraetVermerken('neugier-1');
    const dienst = spielgefuehl();
    dienst.melden({ stufe: 'fuer_mich' } as SpielgefuehlStand);
    dienst.melden({ stufe: 'rangliste' } as SpielgefuehlStand);
    expect(eintrag()).toEqual(['neugier-1']);
  });

  it('löscht beim Anmelden über den Realm', () => {
    wegmarkeGeraetVermerken('neugier-1');
    keycloakAnmelden('/search', { location: { href: '' } as Location });
    expect(eintrag()).toBeNull();
  });
});
