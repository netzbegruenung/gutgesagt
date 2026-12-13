import { ComponentFixture, TestBed, discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { Observable, Subject, of } from 'rxjs';

import { PUNKTE_NACHLADEN_MS, PUNKTE_PLATZHALTER_MS, PunkteComponent } from './punkte.component';
import { PUNKTE_NICHT_GELADEN, Punktestand, UsageTrackingService } from '../services/usage-tracking.service';
import { SpielgefuehlService, SpielgefuehlStufe } from '../services/spielgefuehl.service';

type Antwort = Punktestand | null | typeof PUNKTE_NICHT_GELADEN;

describe('PunkteComponent (#352)', () => {
  let fixture: ComponentFixture<PunkteComponent>;
  let holen: jasmine.Spy<() => Observable<Antwort>>;
  let sichtbarkeit: DocumentVisibilityState;

  function stand(felder: Partial<Punktestand> = {}): Punktestand {
    return { tun: 2, quests: 0, wirkung: 30, gesamt: 32, sammelt: true, ...felder };
  }

  function erstellen(...antworten: (Antwort | Observable<Antwort>)[]): HTMLElement {
    holen = jasmine
      .createSpy('getEigenePunkte')
      .and.returnValues(...antworten.map((a) => (a instanceof Observable ? a : of(a))));
    TestBed.configureTestingModule({
      imports: [PunkteComponent],
      providers: [{ provide: UsageTrackingService, useValue: { getEigenePunkte: holen } }],
    });
    fixture = TestBed.createComponent(PunkteComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function erstellenMitStufe(stufe: SpielgefuehlStufe, antwort: Antwort): HTMLElement {
    holen = jasmine.createSpy('getEigenePunkte').and.returnValue(of(antwort));
    TestBed.configureTestingModule({
      imports: [PunkteComponent],
      providers: [
        { provide: UsageTrackingService, useValue: { getEigenePunkte: holen } },
        { provide: SpielgefuehlService, useValue: { stufe$: of(stufe) } },
      ],
    });
    fixture = TestBed.createComponent(PunkteComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function titel(element: HTMLElement): string | undefined {
    return element.querySelector('h2')?.textContent ?? undefined;
  }

  /** Die Wirkung je Stufe; die Gesamtzahl steht im Kopf der Seite Fortschritt, nicht hier (09.12.). */
  function wirkung(element: HTMLElement): string | undefined {
    return element.querySelector('[data-stufe="wirkung"] .punkte-wert')?.textContent?.trim();
  }

  beforeEach(() => {
    sichtbarkeit = 'visible';
    spyOnProperty(document, 'visibilityState', 'get').and.callFake(() => sichtbarkeit);
  });

  afterEach(() => fixture?.destroy());

  it('zeigt nichts bei ausgeschalteten Punkten (404)', () => {
    const element = erstellen(null);

    expect(element.querySelector('.punkte')).toBeNull();
  });

  it('zeigt nichts für Konten, die keine Punkte sammeln (Startkonto, ohne Einwilligung)', () => {
    const element = erstellen(stand({ tun: 0, wirkung: 0, gesamt: 0, sammelt: false }));

    expect(element.querySelector('.punkte')).toBeNull();
    expect(element.querySelector('.punkte-platzhalter')).toBeNull();
  });

  it('zeigt den Stand gesamt und je Stufe und sagt, dass nur die Person ihn sieht', () => {
    const element = erstellen(stand());

    expect(wirkung(element)).toBe('30');
    expect(element.querySelector('[data-stufe="tun"]')?.textContent).toContain('2');
    // Seit 20.11.2026 stecken auch die Punkte fuers Bewerten in dieser Stufe.
    expect(element.querySelector('[data-stufe="tun"]')?.textContent).toContain('Bewertungen');
    expect(element.querySelector('.punkte-hinweis')?.textContent).toContain('Nur du siehst deine Punkte');
  });

  // Prod-Screenshot 08.12.: oben 48 Punkte, darunter in der Rangliste 20 in dieser Saison. Die
  // Aufschluesselung zaehlt seit Beginn (GLOSSARY „Punkte“), die Rangliste nur die Saison
  // („Rangliste“); die Ueberschrift muss das sagen, sonst wirkt es wie ein Rechenfehler.
  it('sagt in der Überschrift, dass die Aufschlüsselung alle Punkte seit Beginn zählt', () => {
    const element = erstellen(stand({ tun: 23, bewertungen: 4, wirkung: 25, gesamt: 48 }));

    // Ohne die Zahl: die steht schon im Kopf „Deine Punkte insgesamt“ (Geschwaetzigkeit 09.12.)
    expect(titel(element)?.replace(/\s+/g, ' ').trim()).toBe('So setzen sich deine Punkte insgesamt zusammen');
    expect(titel(element)).not.toContain('48');
  });

  it('sagt bei der Rangliste, dass dort nur die Punkte einer Saison zählen, auch ohne laufende', () => {
    const mitRangliste = erstellenMitStufe('rangliste', stand());

    const hinweis = mitRangliste.querySelector('.punkte-hinweis')?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(hinweis).toContain('In der Rangliste zählen nur deine Punkte der jeweiligen Saison');
    expect(hinweis).not.toContain('laufenden');
    expect(hinweis).not.toContain('Nur du siehst deine Punkte');
  });

  it('spricht bei einem Punkt in der Einzahl', () => {
    const element = erstellen(stand({ tun: 1, wirkung: 0, gesamt: 1 }));

    expect(titel(element)?.replace(/\s+/g, ' ').trim()).toBe('So kommt dein Punkt zustande');
  });

  it('zeigt 0 Punkte, wenn das Konto sammelt, aber noch nichts hat', () => {
    const element = erstellen(stand({ tun: 0, wirkung: 0, gesamt: 0 }));

    expect(wirkung(element)).toBe('0');
  });

  // Punkte fuers Tun kommen seit 28.11.2026 ab dem Speichern (ADR 0004): kein Hinweis
  // auf eine Wartezeit mehr.
  it('nennt keine Wartezeit fuer Punkte fuers Tun', () => {
    const element = erstellen(stand({ tun: 0, wirkung: 0, gesamt: 0 }));

    expect(element.querySelector('.punkte-hinweis')?.textContent).not.toContain('drei Tage');
    expect(element.querySelector('.punkte-wartezeit')).toBeNull();
  });

  it('zeigt Quests erst, wenn sie etwas bringen', () => {
    expect(erstellen(stand()).querySelector('[data-stufe="quests"]')).toBeNull();
    fixture.destroy();
    TestBed.resetTestingModule();

    const element = erstellen(stand({ quests: 4, gesamt: 36 }));
    expect(element.querySelector('[data-stufe="quests"]')?.textContent).toContain('4');
  });

  it('schlüsselt die Punkte auf: Bewertungen eigens, aus dem Tun herausgerechnet', () => {
    const element = erstellen(stand({ tun: 7, bewertungen: 3, wirkung: 30, gesamt: 37 }));

    expect(element.querySelector('[data-stufe="tun"]')?.textContent).toContain('4 für Beiträge und Fundstücke');
    expect(element.querySelector('[data-stufe="bewertungen"]')?.textContent).toContain('3 für Bewertungen');
    expect(element.querySelector('[data-stufe="wirkung"]')?.textContent).toContain('30');
  });

  it('nennt ohne Aufschlüsselung vom Server (älteres Backend) das Tun samt Bewertungen', () => {
    const element = erstellen(stand());

    expect(element.querySelector('[data-stufe="bewertungen"]')).toBeNull();
    expect(element.querySelector('[data-stufe="tun"]')?.textContent).toContain('Bewertungen');
  });

  describe('So entstehen Punkte', () => {
    const regeln = {
      nutzung: 10,
      zustimmung: 5,
      beitrag: 1,
      einwurf_ausformuliert: 1,
      deckel_tun_je_tag: 3,
      bewertung: 1,
      deckel_bewertungen_je_tag: 3,
      quest: 4,
      deckel_quests_je_tag: 8,
      quests: false,
    };

    function erklaerung(element: HTMLElement): HTMLDetailsElement | null {
      return element.querySelector<HTMLDetailsElement>('[data-testid="punkte-erklaerung"]');
    }

    it('ist zugeklappt und nennt die Zahlen vom Server', () => {
      const element = erstellen(stand({ regeln: { ...regeln, nutzung: 7, deckel_tun_je_tag: 5 } }));
      const details = erklaerung(element);

      expect(details?.open).toBeFalse();
      expect(details?.querySelector('summary')?.textContent).toContain('So entstehen Punkte');
      const text = details?.textContent ?? '';
      expect(text).toContain('7 Punkte');
      expect(text).toContain('5 Punkte');
      expect(text).toContain('1 Punkt,');
      expect(text).toContain('gesperrt oder gelöscht');
    });

    it('nennt Quests nur, wenn sie Punkte bringen', () => {
      expect(erklaerung(erstellen(stand({ regeln })))?.textContent).not.toContain('Quest');
      fixture.destroy();
      TestBed.resetTestingModule();

      const text = erklaerung(erstellen(stand({ regeln: { ...regeln, quests: true } })))?.textContent;
      expect(text).toContain('Quest: 4 Punkte, höchstens 8 Punkte am Tag');
    });

    it('fehlt ohne Regeln vom Server (älteres Backend)', () => {
      expect(erklaerung(erstellen(stand()))).toBeNull();
    });
  });

  it('lädt beim Zurückkehren in den Tab nach', () => {
    const element = erstellen(stand(), stand({ wirkung: 40, gesamt: 42 }));

    document.dispatchEvent(new Event('visibilitychange'));
    fixture.detectChanges();

    expect(holen).toHaveBeenCalledTimes(2);
    expect(wirkung(element)).toBe('40');
  });

  it('lädt nicht nach, wenn der Tab verborgen wird', () => {
    erstellen(stand());

    sichtbarkeit = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));

    expect(holen).toHaveBeenCalledTimes(1);
  });

  it('behält den letzten Stand, wenn ein Nachladen scheitert', () => {
    const element = erstellen(stand(), PUNKTE_NICHT_GELADEN);

    document.dispatchEvent(new Event('visibilitychange'));
    fixture.detectChanges();

    expect(holen).toHaveBeenCalledTimes(2);
    expect(wirkung(element)).toBe('30');
  });

  it('lädt in Abständen nach, aber nur solange die Seite sichtbar ist', fakeAsync(() => {
    const element = erstellen(stand(), stand({ wirkung: 50, gesamt: 52 }), stand());

    tick(PUNKTE_NACHLADEN_MS);
    fixture.detectChanges();
    expect(holen).toHaveBeenCalledTimes(2);
    expect(wirkung(element)).toBe('50');

    sichtbarkeit = 'hidden';
    tick(PUNKTE_NACHLADEN_MS * 3);
    expect(holen).toHaveBeenCalledTimes(2);

    fixture.destroy();
    discardPeriodicTasks();
  }));

  it('fragt hinter einem anderen Tab ([hidden]) nicht nach', fakeAsync(() => {
    erstellen(stand(), stand());
    const huelle = document.createElement('div');
    huelle.hidden = true;
    document.body.appendChild(huelle);
    huelle.appendChild(fixture.nativeElement);

    tick(PUNKTE_NACHLADEN_MS * 2);
    expect(holen).toHaveBeenCalledTimes(1);

    huelle.hidden = false;
    tick(PUNKTE_NACHLADEN_MS);
    expect(holen).toHaveBeenCalledTimes(2);

    fixture.destroy();
    huelle.remove();
    discardPeriodicTasks();
  }));

  it('fragt nach dem Zerstören nicht mehr nach', fakeAsync(() => {
    erstellen(stand(), stand());

    fixture.destroy();
    document.dispatchEvent(new Event('visibilitychange'));
    tick(PUNKTE_NACHLADEN_MS * 2);

    expect(holen).toHaveBeenCalledTimes(1);
  }));

  it('zeigt den Platzhalter erst nach einer Weile und nur, solange der Stand unbekannt ist', fakeAsync(() => {
    const antwort = new Subject<Antwort>();
    const element = erstellen(antwort);

    tick(PUNKTE_PLATZHALTER_MS - 1);
    fixture.detectChanges();
    expect(element.querySelector('.punkte-platzhalter')).toBeNull();

    tick(1);
    fixture.detectChanges();
    expect(element.querySelector('.punkte-platzhalter')?.textContent).toContain('Punkte werden berechnet');

    antwort.next(stand());
    fixture.detectChanges();
    expect(element.querySelector('.punkte-platzhalter')).toBeNull();
    expect(wirkung(element)).toBe('30');

    fixture.destroy();
    discardPeriodicTasks();
  }));

  it('zeigt keinen Platzhalter, wenn der Stand schnell da ist', fakeAsync(() => {
    const element = erstellen(stand());

    tick(PUNKTE_PLATZHALTER_MS * 2);
    fixture.detectChanges();

    expect(element.querySelector('.punkte-platzhalter')).toBeNull();
    fixture.destroy();
    discardPeriodicTasks();
  }));
  it('sagt nach einem Fehler „gerade nicht abrufbar“ statt endlos „wird berechnet“ und lädt weiter nach', fakeAsync(() => {
    const element = erstellen(PUNKTE_NICHT_GELADEN, stand());

    tick(PUNKTE_PLATZHALTER_MS);
    fixture.detectChanges();
    const hinweis = element.querySelector('[data-testid="punkte-nicht-abrufbar"]');
    expect(hinweis?.textContent).toContain('gerade nicht abrufbar');
    expect(element.textContent).not.toContain('Punkte werden berechnet');

    tick(PUNKTE_NACHLADEN_MS);
    fixture.detectChanges();
    expect(element.querySelector('.punkte-platzhalter')).toBeNull();
    expect(wirkung(element)).toBe('30');

    fixture.destroy();
    discardPeriodicTasks();
  }));
});
