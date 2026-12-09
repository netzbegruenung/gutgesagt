import { ChangeDetectorRef } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { BreakpointObserver } from '@angular/cdk/layout';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { AlbumComponent, SUCHE_WARTEN_MS } from './album.component';
import { AlbumEintrag, KARTEN_JE_ABSCHNITT, albumEintrag } from './album';
import { ContentResult } from '../../services/dtos/contributionDtos';
import { Thema } from '../../services/dtos/themenDtos';
import { Meilenstein, UsageTrackingService } from '../../services/usage-tracking.service';
import { AuthService } from '../../auth/auth.service';
import { LoggingService } from '../../services/logging.service';
import { VotingService } from '../../services/voting.service';

const THEMEN: Thema[] = [
  { schluessel: 'klima', name: 'Klima', motiv: 'themen/klima.svg' },
  { schluessel: 'wohnen', name: 'Wohnen', motiv: 'themen/wohnen.svg' },
  { schluessel: 'europa', name: 'Europa', motiv: 'themen/europa.svg' },
];

function beitrag(i: number, felder: Partial<ContentResult> & { themen?: Thema[] } = {}): ContentResult {
  const { themen, ...rest } = felder;
  return {
    id: `b${i}`,
    created: `2026-11-01T10:${String(i % 60).padStart(2, '0')}:00`,
    text: `Text ${i}`,
    content_type: 'commentary',
    title: `Behauptung Nummer ${i}`,
    usage_count: 0,
    score: 0,
    aussage: { id: `a${i}`, text: `Aussage ${i}`, themen: themen ?? [THEMEN[i % THEMEN.length]] },
    ...rest,
  };
}

function viele(n: number, felder: (i: number) => Partial<ContentResult> & { themen?: Thema[] } = () => ({})): AlbumEintrag[] {
  return Array.from({ length: n }, (_, i) => albumEintrag(beitrag(i, felder(i))));
}

const MEILENSTEIN: Meilenstein = {
  kennung: 'genutzt-1',
  name: 'Erstmals genutzt',
  untertitel: 'Ausgeflogen',
  beschreibung: '',
  bild: 'meilensteine/vogel.svg',
  bildnachweis: '',
  art: 'wirkung',
  schwelle: 10,
  stand: 6,
  erreicht: false,
};

describe('AlbumComponent', () => {
  let fixture: ComponentFixture<AlbumComponent>;
  let mobil: BehaviorSubject<{ matches: boolean; breakpoints: Record<string, boolean> }>;

  beforeEach(() => {
    mobil = new BehaviorSubject<{ matches: boolean; breakpoints: Record<string, boolean> }>({ matches: false, breakpoints: {} });
    const auth = jasmine.createSpyObj('AuthService', ['getUserInfo', 'login']);
    auth.getUserInfo.and.returnValue({ isAuthenticated: true, userId: 'user-001' });
    auth.userInfo$ = of({ isAuthenticated: true, userId: 'user-001' });
    TestBed.configureTestingModule({
      imports: [AlbumComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        { provide: BreakpointObserver, useValue: { observe: () => mobil } },
        { provide: AuthService, useValue: auth },
        { provide: VotingService, useValue: jasmine.createSpyObj('VotingService', ['setLike']) },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj('MatSnackBar', ['open']) },
        { provide: Clipboard, useValue: jasmine.createSpyObj('Clipboard', ['copy']) },
        { provide: UsageTrackingService, useValue: jasmine.createSpyObj('UsageTrackingService', { trackContentUsage: undefined, gepostetBekannt: false }) },
        { provide: LoggingService, useValue: jasmine.createSpyObj('LoggingService', ['error', 'debug', 'info', 'warn']) },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
      ],
    });
  });

  function erstellen(eintraege: AlbumEintrag[], meilenstein: Meilenstein | null = null): void {
    fixture = TestBed.createComponent(AlbumComponent);
    fixture.componentRef.setInput('eintraege', eintraege);
    fixture.componentRef.setInput('naechsterMeilenstein', meilenstein);
    fixture.detectChanges();
  }

  const el = (): HTMLElement => fixture.nativeElement;
  const alle = (selektor: string): HTMLElement[] => Array.from(el().querySelectorAll(selektor));
  const text = (selektor: string): string => el().querySelector(selektor)!.textContent!.replace(/\s+/g, ' ').trim();
  const karten = (): HTMLElement[] => alle('app-beitragskarte article');

  describe('Wirkungs-Echo und Danke (#790, #791)', () => {
    // Nicht nur versteckt: ohne Zahl steht die Liste gar nicht im DOM (keine leere Liste fuer Screenreader)
    const sichtbar = (): HTMLElement[] => alle('[data-testid="wirkung-echo"]');

    it('zeigt unter der Karte nur Summen, mit Symbol und Namen', () => {
      erstellen(viele(2, (i) => (i === 0 ? { oeffentlich_gepostet: 3, danke: 1 } : {})));

      const echo = sichtbar();
      expect(echo.length).toBe(1);
      const inhalt = echo[0].textContent!.replace(/\s+/g, ' ');
      expect(inhalt).toContain('3-mal öffentlich gepostet');
      expect(inhalt).toContain('1 Danke');
      expect(inhalt).not.toContain('Menschen');
      expect(echo[0].querySelectorAll('mat-icon[aria-hidden="true"]').length).toBe(2);
    });

    it('ohne Schalter (keine Zahl) und bei 0 nichts', () => {
      erstellen(viele(2, (i) => (i === 0 ? { oeffentlich_gepostet: 0, danke: null } : {})));

      expect(sichtbar()).toEqual([]);
    });
  });

  describe('Deckel', () => {
    it('zeigt Beitraege, Nutzung mit Zuwachs und Themen, dazu den Wirkungssatz', () => {
      erstellen(viele(4, (i) => ({ usage_count: i, nutzung_letzte_7_tage: i ? 1 : 0 })), MEILENSTEIN);

      expect(alle('.zahl .zahl-wert').map((z) => z.textContent!.trim())).toEqual(['4', '6×', '3']);
      expect(text('[data-testid="zahl-genutzt"]')).toContain('+3 diese Woche');
      expect(text('.wirkung')).toBe('Deine 4 Beiträge wurden 6-mal genutzt, 3 davon diese Woche.');
      expect(el().querySelector('.deckel--meilenstein-gross')).toBeNull();
    });

    it('zeigt bei 0 Nutzungen statt „0× genutzt“ den naechsten Meilenstein gross mit Balken', () => {
      erstellen(viele(4), MEILENSTEIN);

      expect(el().querySelector('[data-testid="zahl-genutzt"]')).toBeNull();
      expect(el().querySelector('.deckel--meilenstein-gross')).not.toBeNull();
      expect(text('.naechster-name')).toBe('Erstmals genutzt');
      expect(text('.naechster-stand')).toBe('6 von 10 · noch 4');
      const balken = el().querySelector('[role="progressbar"]')!;
      expect(balken.getAttribute('aria-valuenow')).toBe('6');
      expect(balken.getAttribute('aria-valuemax')).toBe('10');
      expect(text('[data-testid="nutzung-leer"]')).toContain('Genutzt heißt');
    });

    it('zeigt ohne Meilensteine (keine Einwilligung) bei 0 Nutzungen gross die Beitraege statt „0×“', () => {
      erstellen(viele(4), null);

      expect(text('[data-testid="beitraege-gross"]')).toBe('4 Beiträge in 3 Themen');
      expect(el().querySelector('[data-testid="zahl-genutzt"]')).toBeNull();
      expect(el().querySelector('.zahlen')).toBeNull();
      expect(el().querySelector('[data-testid="naechster-meilenstein"]')).toBeNull();
      expect(text('.wirkung')).toBe('Sobald jemand einen deiner Beiträge nutzt, siehst du es hier.');
    });

    it('zeigt ohne Meilensteine mit Nutzung die drei Zahlen wie sonst', () => {
      erstellen(viele(4, (i) => ({ usage_count: i })), null);

      expect(el().querySelector('[data-testid="beitraege-gross"]')).toBeNull();
      expect(text('[data-testid="zahl-genutzt"]')).toContain('6×');
    });

    describe('Punkte als vierte Zahl (Sebastian 01.12.)', () => {
      function mitPunkte(punkte: number | null, platz: number | null, meilenstein: Meilenstein | null = MEILENSTEIN, nutzung = true): void {
        fixture = TestBed.createComponent(AlbumComponent);
        fixture.componentRef.setInput('eintraege', viele(4, (i) => ({ usage_count: nutzung ? i : 0 })));
        fixture.componentRef.setInput('naechsterMeilenstein', meilenstein);
        fixture.componentRef.setInput('punkte', punkte);
        fixture.componentRef.setInput('ranglistenPlatz', platz);
        fixture.componentRef.setInput('fortschrittPfad', '/fortschritt');
        fixture.detectChanges();
      }
      const kachel = (): HTMLAnchorElement | null => el().querySelector('[data-testid="zahl-punkte"]');

      it('ohne Punkte (Spielgefühl aus) keine Kachel', () => {
        mitPunkte(null, null);

        expect(kachel()).toBeNull();
        expect(alle('.zahlen > .zahl').length).toBe(3);
      });

      it('führt als Link zum Reiter Punkte auf „Fortschritt“', () => {
        mitPunkte(42, null);

        expect(alle('.zahlen > .zahl').length).toBe(4);
        expect(kachel()!.querySelector('.zahl-wert')!.textContent!.trim()).toBe('42');
        expect(kachel()!.querySelector('.zahl-name')!.textContent!.replace('chevron_right', '').trim()).toBe('Punkte');
        expect(kachel()!.getAttribute('href')).toBe('/fortschritt?tab=rangliste');
        expect(kachel()!.querySelector('mat-icon')!.getAttribute('aria-hidden')).toBe('true');
      });

      it('nennt den Platz, wenn die Rangliste sichtbar ist, und „Punkt“ in der Einzahl', () => {
        mitPunkte(1, 7);

        expect(kachel()!.querySelector('.zahl-name')!.textContent!.replace('chevron_right', '').trim()).toBe('Punkt · Platz 7');
      });

      it('steht auch, wenn die Beiträge gross stehen (ohne Zahlenreihe)', () => {
        mitPunkte(5, null, null, false);

        expect(el().querySelector('.zahlen')).toBeNull();
        expect(kachel()).not.toBeNull();
      });

      it('bleibt bei 390 px in einer Zeile mit den anderen Zahlen', () => {
        mitPunkte(1234, 12);
        el().style.display = 'block';
        el().style.width = '358px';
        document.body.appendChild(el());

        const oben = new Set(alle('.zahlen > .zahl').map((z) => z.offsetTop));
        expect(oben.size).toBe(1);
        el().remove();
      });
    });
  });

  describe('Suche', () => {
    // Geschwaetzigkeit 09.12.: die Zahl steht im Deckel und in der Trefferzeile, nicht noch im Suchfeld
    it('gibt es bis 6 Beitraege nicht, ab 7 mit der Zahl nur in der Trefferzeile', () => {
      erstellen(viele(6));
      expect(el().querySelector('[role="search"]')).toBeNull();

      erstellen(viele(7));
      expect(el().querySelector('[role="search"]')).not.toBeNull();
      expect(text('.feld--suche .feld-name')).toBe('In deinen Beiträgen suchen');
      expect(text('[data-testid="treffer"]')).toBe('7 Beiträge');
      expect(el().querySelector('[data-testid="treffer"]')?.getAttribute('aria-live')).toBe('polite');
    });

    it('filtert beim Tippen nach kurzer Pause und nennt die Treffer', fakeAsync(() => {
      erstellen(viele(10));
      const feld = el().querySelector('input[type="search"]') as HTMLInputElement;

      feld.value = 'nummer 3';
      feld.dispatchEvent(new Event('input'));
      tick(SUCHE_WARTEN_MS);
      fixture.detectChanges();

      expect(text('[data-testid="treffer"]')).toBe('1 von 10 Beiträgen');
      expect(karten().length).toBe(1);
    }));

    it('sagt, wenn nichts passt, und setzt auf Wunsch alles zurueck', fakeAsync(() => {
      erstellen(viele(10));
      const feld = el().querySelector('input[type="search"]') as HTMLInputElement;
      feld.value = 'gibtesnicht';
      feld.dispatchEvent(new Event('input'));
      tick(SUCHE_WARTEN_MS);
      fixture.detectChanges();

      expect(text('[data-testid="nichts-gefunden"]')).toContain('Nichts gefunden zu „gibtesnicht“.');
      (el().querySelector('.nichts .knopf-umriss') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="nichts-gefunden"]')).toBeNull();
      expect(text('[data-testid="treffer"]')).toBe('10 Beiträge');
      // Auch der Text im Feld ist weg, und der Fokus landet im Suchfeld statt auf der Seite
      const leer = el().querySelector('input[type="search"]') as HTMLInputElement;
      expect(leer.value).toBe('');
      expect(document.activeElement).toBe(leer);
    }));

    it('laesst unter einem Filter Abschnitte zuklappen', () => {
      erstellen(viele(12, (i) => ({ usage_count: i % 2 ? 1 : 0 })));
      (alle('.filter-zeile .chip')[0] as HTMLButtonElement).click();
      fixture.detectChanges();
      const erster = alle('.abschnitt-knopf')[0] as HTMLButtonElement;

      erster.click();
      fixture.detectChanges();

      expect(erster.getAttribute('aria-expanded')).toBe('false');
    });

    it('nimmt den Filter weg, wenn nach dem Loeschen keine Suche mehr da ist (unter 7)', () => {
      const sieben = viele(7, (i) => ({ usage_count: i < 3 ? 1 : 0 }));
      erstellen(sieben);
      (alle('.filter-zeile .chip')[0] as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(fixture.componentInstance.aktiv).toBeTrue();

      fixture.componentRef.setInput('eintraege', sieben.slice(1));
      fixture.detectChanges();

      expect(el().querySelector('[role="search"]')).toBeNull();
      expect(fixture.componentInstance.aktiv).toBeFalse();
      expect(fixture.componentInstance.treffer).toBe(6);
    });

    it('filtert mit „genutzt“ und oeffnet dann alle Abschnitte mit Treffern', () => {
      erstellen(viele(12, (i) => ({ usage_count: i % 4 === 0 ? 2 : 0 })));
      const genutzt = alle('.filter-zeile .chip')[0] as HTMLButtonElement;

      genutzt.click();
      fixture.detectChanges();

      expect(genutzt.getAttribute('aria-pressed')).toBe('true');
      expect(text('[data-testid="treffer"]')).toBe('3 von 12 Beiträgen');
      expect(alle('.abschnitt-knopf').every((k) => k.getAttribute('aria-expanded') === 'true')).toBeTrue();
    });

    it('klappt am Handy Thema, Stil und genutzt in „Filter“ ein, sobald die Leiste klebt', () => {
      mobil.next({ matches: true, breakpoints: {} });
      erstellen(viele(10));
      const komponente = fixture.componentInstance;

      expect(el().querySelector('.filter-knopf')).toBeNull();
      komponente.klebt = true;
      fixture.debugElement.injector.get(ChangeDetectorRef).markForCheck();
      fixture.detectChanges();

      const knopf = el().querySelector('.filter-knopf') as HTMLButtonElement;
      expect((el().querySelector('#album-filter') as HTMLElement).hidden).toBeTrue();
      expect(el().querySelector('input[type="search"]')).not.toBeNull();
      knopf.click();
      fixture.detectChanges();
      expect(knopf.getAttribute('aria-expanded')).toBe('true');
      expect((el().querySelector('#album-filter') as HTMLElement).hidden).toBeFalse();
    });
  });

  describe('Abschnitte', () => {
    it('stehen bis 3 Beitraege nicht da, die Karten dann untereinander', () => {
      erstellen(viele(3));

      expect(alle('.abschnitt').length).toBe(0);
      expect(karten().length).toBe(3);
    });

    it('zeigen je Thema Motiv und Fortschritt; nur der erste ist offen', () => {
      erstellen(viele(9, (i) => ({ usage_count: i === 0 ? 5 : 0 })));

      const koepfe = alle('.abschnitt-knopf');
      expect(koepfe.map((k) => k.querySelector('.abschnitt-name')!.textContent!.trim())).toEqual(['Klima', 'Wohnen', 'Europa']);
      expect(koepfe.map((k) => k.getAttribute('aria-expanded'))).toEqual(['true', 'false', 'false']);
      expect(koepfe[0].querySelector('.abschnitt-stand')!.textContent!.trim()).toBe('1 von 3 genutzt');
      expect(koepfe[0].querySelector('.abschnitt-balken')).not.toBeNull();
      // Ohne Nutzung nur die Zahl der Beiträge, kein leerer Balken (Leerzustände 26.11.)
      expect(koepfe[1].querySelector('.abschnitt-stand')!.textContent!.trim()).toBe('3 Beiträge');
      expect(koepfe[1].querySelector('.abschnitt-balken')).toBeNull();
      // Motiv rein dekorativ: der Name steht daneben
      const motiv = koepfe[2].querySelector('.abschnitt-motiv') as HTMLElement;
      expect(motiv.getAttribute('aria-hidden')).toBe('true');
      expect(motiv.querySelector('img')!.getAttribute('src')).toBe('themen/europa.svg');
      expect(motiv.querySelector('img')!.getAttribute('alt')).toBe('');
      expect(karten().length).toBe(3);
    });

    it('zeichnen bei 300 Beitraegen anfangs hoechstens sechs Karten', () => {
      erstellen(viele(300));

      expect(karten().length).toBe(KARTEN_JE_ABSCHNITT);
      // Sichtbar nur „Alle zeigen“, vorgelesen mit dem Thema (Geschwaetzigkeit 09.12.)
      const knopf = el().querySelector<HTMLButtonElement>('.mehr-zeigen button')!;
      expect(Array.from(knopf.childNodes).filter((n) => !(n instanceof HTMLElement && n.classList.contains('cdk-visually-hidden')))
        .map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim()).toBe('Alle zeigen');
      expect(text('.mehr-zeigen')).toBe('Alle zeigen: Klima');
    });

    it('klappen auf und zu und zeigen auf Wunsch alle Karten, der Fokus geht auf die erste neue', () => {
      erstellen(viele(30));
      const zweiter = alle('.abschnitt-knopf')[1] as HTMLButtonElement;

      zweiter.click();
      fixture.detectChanges();
      expect(zweiter.getAttribute('aria-expanded')).toBe('true');
      expect(karten().length).toBe(2 * KARTEN_JE_ABSCHNITT);

      (el().querySelector('.mehr-zeigen button') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(karten().length).toBe(10 + KARTEN_JE_ABSCHNITT);
      expect(document.activeElement?.classList).toContain('platz');

      zweiter.click();
      fixture.detectChanges();
      expect(zweiter.getAttribute('aria-expanded')).toBe('false');
    });

    it('stellt Beitraege ohne Thema in einen eigenen Abschnitt am Ende', () => {
      erstellen([...viele(4), albumEintrag(beitrag(99, { aussage: null }))]);

      const namen = alle('.abschnitt-name').map((n) => n.textContent!.trim());
      expect(namen[namen.length - 1]).toBe('Ohne Thema');
    });
  });

  describe('Karten', () => {
    it('tragen bei Nutzung die gruene Lasche, fuer Screenreader verborgen', () => {
      erstellen(viele(4, (i) => ({ usage_count: i === 0 ? 7 : 0 })));

      const laschen = alle('.lasche');
      expect(laschen.length).toBe(1);
      expect(laschen[0].textContent!.trim()).toBe('🌱 7× genutzt');
      expect(laschen[0].getAttribute('aria-hidden')).toBe('true');
    });

    it('zeigen Ändern, Teilen als Hauptknopf und ⋮, ohne Abstimmen', () => {
      erstellen(viele(4));
      const karte = karten()[0];

      expect(karte.querySelector('.aendern-knopf')).not.toBeNull();
      expect(karte.querySelector('.teilen-haupt')!.textContent).toContain('Teilen');
      expect(karte.querySelector('.menue-knopf')).not.toBeNull();
      expect(karte.querySelector('.stimme-knopf')).toBeNull();
      expect(karte.textContent).toContain('Antwort auf:');
    });

    it('setzen nach dem Loeschen den Fokus auf die naechste Karte im Abschnitt', fakeAsync(() => {
      const eintraege = viele(9);
      erstellen(eintraege);
      const plaetze = alle('#album-klima .platz');
      const zweite = plaetze[1].getAttribute('data-id');

      fixture.componentInstance.loeschenAngetippt(eintraege.find((e) => e.karte.id === plaetze[0].getAttribute('data-id'))!.karte);
      fixture.componentRef.setInput('eintraege', eintraege.filter((e) => e.karte.id !== plaetze[0].getAttribute('data-id')));
      fixture.detectChanges();
      tick();

      expect((document.activeElement as HTMLElement).getAttribute('data-id')).toBe(zweite);
    }));

    it('melden Ändern und Löschen an die Seite', () => {
      erstellen(viele(4));
      const geaendert = jasmine.createSpy('aendern');
      fixture.componentInstance.aendern.subscribe(geaendert);

      (karten()[0].querySelector('.aendern-knopf') as HTMLButtonElement).click();

      expect(geaendert).toHaveBeenCalledWith(jasmine.objectContaining({ id: 'b3' }));
    });
  });
});
