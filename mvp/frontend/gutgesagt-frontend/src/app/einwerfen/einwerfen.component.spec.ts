import { signal } from '@angular/core';
import { FUND_ZUERST } from '../services/navigation.service';
import { NavHinweiseService } from '../shared/components/hauptnavigation/nav-hinweise.service';
import { TAGESDECKEL_MELDUNG } from '../beitragsformular/speicherfehler';
import { ComponentFixture, TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { MatBottomSheet } from '@angular/material/bottom-sheet';

import {
  EinwerfenComponent,
  LINK_PRUEFEN_NACH_MS,
  hinweisVorschlag,
  ohneSeitenname,
} from './einwerfen.component';
import { Einwurf, EinwurfService } from '../services/einwurf.service';
import { EinwurfBeitragSheetComponent } from '../fangkorb/einwurf-beitrag-sheet.component';
import { SHARE_FELDER_SCHLUESSEL } from '../share-target/share-target.guard';
import { LoggingService } from '../services/logging.service';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';
import { Meilenstein } from '../services/usage-tracking.service';
import { erwarteCc0Hinweis } from '../shared/cc0-hinweis/cc0-hinweis.testing';
import { FANGKORB_BESCHREIBUNG, MENUE_ICONS } from '../shared/fangkorb-texte';
import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { ThemenService } from '../services/themen.service';
import { VORSCHLAG_PAUSE_MS } from '../shared/themen/themen-vorschlaege';
import { Thema } from '../services/dtos/themenDtos';

const THEMEN: Thema[] = [
  { schluessel: 'klima', name: 'Klima', motiv: 'themen/klima.svg' },
  { schluessel: 'verkehr', name: 'Verkehr' },
  { schluessel: 'europa', name: 'Europa' },
];

describe('hinweisVorschlag', () => {
  it('legt den Seitentitel ohne "Seitentitel:" vor (P44)', () => {
    expect(hinweisVorschlag({ url: 'https://example.org/a', titel: 'Ein Titel', text: null })).toBe('Ein Titel');
  });

  it('nimmt uebrigen Text dazu', () => {
    expect(hinweisVorschlag({ url: null, titel: 'Ein Titel', text: 'noch was' })).toBe('Ein Titel\nnoch was');
  });

  it('laesst den angehaengten Seitennamen weg (P44)', () => {
    expect(hinweisVorschlag({ url: null, titel: 'AfD klar vor SPD | tagesschau.de', text: null })).toBe(
      'AfD klar vor SPD',
    );
  });

  it('hat ohne Titel und Text keinen Vorschlag', () => {
    expect(hinweisVorschlag({ url: 'https://example.org/a', titel: null, text: null })).toBeNull();
  });
});

describe('ohneSeitenname', () => {
  it('schneidet nur den letzten Teil nach " | " ab', () => {
    expect(ohneSeitenname('Teil A | Teil B | Beispielmagazin')).toBe('Teil A | Teil B');
  });

  it('laesst Titel ohne Seitennamen und einen Strich ohne Leerzeichen stehen', () => {
    expect(ohneSeitenname('Wind-Kraft: neue Studie')).toBe('Wind-Kraft: neue Studie');
    expect(ohneSeitenname('A|B')).toBe('A|B');
  });

  it('behaelt den Titel, wenn vor dem Strich nichts steht', () => {
    expect(ohneSeitenname(' | tagesschau.de')).toBe('| tagesschau.de');
  });
});

describe('EinwerfenComponent', () => {
  let component: EinwerfenComponent;
  let fixture: ComponentFixture<EinwerfenComponent>;
  let einwurfService: jasmine.SpyObj<EinwurfService>;
  let meilensteinHinweis: jasmine.SpyObj<MeilensteinHinweisService>;
  let neueMeilensteine: Meilenstein[] = [];
  /** Was die Themenliste liefert; null: nicht ladbar. */
  let themenListe: Thema[] | null = THEMEN;
  /** Themenvorschlaege (#401): je Aufruf Text und Hoechstzahl. */
  const vorschlaegeSpy = jasmine.createSpy('vorschlaege').and.returnValue(of(['verkehr']));

  /**
   * Die Vorbelegung passiert in ngOnInit, also muss eine Ablage liegen, bevor die
   * Komponente entsteht -- deshalb baut jeder Test die Komponente selbst.
   */
  async function erstellen(ablage: string | null = null): Promise<void> {
    if (ablage === null) {
      sessionStorage.removeItem(SHARE_FELDER_SCHLUESSEL);
    } else {
      sessionStorage.setItem(SHARE_FELDER_SCHLUESSEL, ablage);
    }

    const serviceSpy = jasmine.createSpyObj('EinwurfService', ['einwerfen', 'mitGleichemLink', 'eigeneLaden']);
    serviceSpy.einwerfen.and.returnValue(of({ id: 'neue-id' }));
    serviceSpy.mitGleichemLink.and.returnValue(of([]));
    meilensteinHinweis = jasmine.createSpyObj<MeilensteinHinweisService>('MeilensteinHinweisService', ['neueErreichte', 'merken']);
    meilensteinHinweis.neueErreichte.and.returnValue(of(neueMeilensteine));

    await TestBed.configureTestingModule({
      imports: [EinwerfenComponent, NoopAnimationsModule],
      providers: [
        { provide: NavHinweiseService, useValue: { fundAbgelegt: signal(false) } },
        provideRouter([]),
        { provide: EinwurfService, useValue: serviceSpy },
        { provide: MeilensteinHinweisService, useValue: meilensteinHinweis },
        {
          provide: ThemenService,
          useValue: {
            liste: () => (themenListe ? of(themenListe) : throwError(() => new Error('nicht ladbar'))),
            vorschlaege: vorschlaegeSpy,
            vorschlaegeAn: () => of(true),
          },
        },
        {
          provide: LoggingService,
          useValue: jasmine.createSpyObj('LoggingService', ['debug', 'error', 'warn']),
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(EinwerfenComponent);
    component = fixture.componentInstance;
    einwurfService = TestBed.inject(EinwurfService) as jasmine.SpyObj<EinwurfService>;
    fixture.detectChanges();
  }

  function eingeben(link: string, hinweis: string): void {
    component.art ??= 'gold';
    component.einwurfForm.patchValue({ link, hinweis });
    fixture.detectChanges();
  }

  function text(): string {
    return fixture.nativeElement.textContent;
  }

  beforeEach(() => TestBed.resetTestingModule());
  afterEach(() => sessionStorage.removeItem(SHARE_FELDER_SCHLUESSEL));

  describe('Offene Bildschirmtastatur', () => {
    let ausschnitt: EventTarget & { height: number; offsetTop: number; scale: number };

    beforeEach(async () => {
      ausschnitt = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0, scale: 1 });
      spyOnProperty(window, 'visualViewport', 'get').and.returnValue(ausschnitt as unknown as VisualViewport);
      await erstellen();
    });

    function tastatur(hoehe: number): void {
      ausschnitt.height = window.innerHeight - hoehe;
      ausschnitt.dispatchEvent(new Event('resize'));
    }

    it('nimmt in die klebende Leiste nur Knopf und kurze Zeile, der volle CC0-Hinweis bleibt', () => {
      const seite: HTMLElement = fixture.nativeElement;
      expect(seite.querySelector('.leiste-recht')).toBeNull();

      tastatur(300);
      expect(seite.querySelector('.leiste-recht')!.textContent).toBe('Wähl noch Gold oder Mist.');
      expect(seite.querySelector('.einwurf-leiste a')).toBeNull();
      (seite.querySelector('button.art-gold') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(seite.querySelector('.leiste-recht')!.textContent).toBe('Dein Text wird CC0 · keine Daten Dritter · Nutzungsbedingungen');

      expect(seite.querySelector('.einwurf-felder')!.classList).toContain('tastatur');
      const leiste = seite.querySelector('.einwurf-leiste')!;
      expect(leiste.querySelector('p.submit-hint')).toBeNull();
      expect(Array.from(leiste.querySelectorAll('a')).map((a) => a.textContent)).toEqual(['CC0', 'Nutzungsbedingungen']);
      expect(leiste.querySelector('button.einwerfen-knopf')).toBeTruthy();
      erwarteCc0Hinweis(seite);

      tastatur(0);
      expect(seite.querySelector('.leiste-recht')).toBeNull();
      expect(seite.querySelector('.einwurf-felder')!.classList).not.toContain('tastatur');
    });
  });

  describe('Felder', () => {
    beforeEach(() => erstellen());

    it('zeigt am Knopf das Einwerfen-Symbol des Fangkorbs, keine Diskette (P47)', () => {
      const symbol = fixture.nativeElement.querySelector('.einwerfen-knopf app-zeichen img') as HTMLImageElement;
      expect(symbol.getAttribute('src')).toBe('perlen/ablegen.svg');
    });

    it('hat genau zwei Felder: Link und Hinweis fuer andere', () => {
      const labels = Array.from(fixture.nativeElement.querySelectorAll('mat-label')).map((l) =>
        (l as HTMLElement).textContent!.trim(),
      );

      expect(labels).toEqual(['Link', 'Hinweis für andere']);
      expect(fixture.nativeElement.querySelectorAll('input, textarea').length).toBe(2);
      expect(text()).not.toContain('Bild-Adresse');
    });

    it('zeigt über dem Absende-Knopf den CC0-Hinweis mit Links auf CC0 und die Nutzungsbedingungen (#415)', () => {
      erwarteCc0Hinweis(fixture.nativeElement);
    });

    it('zeigt die Wahl Gold / Mist sofort auf der leeren Seite, vor dem Link, je mit Erklärsatz (Maintainer 22.12.2026)', () => {
      const seite: HTMLElement = fixture.nativeElement;
      const wahl = seite.querySelector<HTMLElement>('.artwahl')!;
      const knoepfe = Array.from(wahl.querySelectorAll<HTMLButtonElement>('button.art'));

      expect(component.istLeer).toBeTrue();
      expect(seite.querySelector('#' + wahl.getAttribute('aria-labelledby'))!.textContent).toBe('Was hast du gefunden?');
      expect(knoepfe.map((k) => k.querySelector('span:not(.art-satz)')!.textContent)).toEqual(['Gold', 'Mist']);
      expect(knoepfe.every((k) => !!k.querySelector('.art-satz')!.textContent!.trim())).toBeTrue();
      expect(knoepfe.map((k) => k.getAttribute('aria-pressed'))).toEqual(['false', 'false']);
      expect(component.art).toBeNull();
      const link = seite.querySelector('#einwurf-link')!;
      expect(wahl.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('Mist: Platzhalter bittet um keine Namen, abgelegt als Mist, danach nichts gewählt', () => {
      component.einwurfForm.patchValue({ link: 'https://beispiel.de/a' });
      fixture.detectChanges();
      const mist = fixture.nativeElement.querySelector('button.art-braun') as HTMLButtonElement;
      mist.click();
      fixture.detectChanges();

      expect(mist.getAttribute('aria-pressed')).toBe('true');
      expect((fixture.nativeElement.querySelector('#einwurf-hinweis') as HTMLTextAreaElement).placeholder).toBe('Was steht da? Bitte ohne Namen.');
      component.einwurfForm.patchValue({ hinweis: 'Alles Lüge' });
      component.einwerfen();

      expect(einwurfService.einwerfen).toHaveBeenCalledWith(jasmine.objectContaining({ art: 'braun', content: 'Alles Lüge' }));
      expect(component.art).toBeNull();
      expect(component.erfolgBraun).toBeTrue();
    });

    it('führt mit dem Nebenweg-Knopf wie "Meine Antworten" in den Fangkorb; "Einwerfen" bleibt der einzige Knopf im Formular (#645)', () => {
      const seite: HTMLElement = fixture.nativeElement;
      const link = seite.querySelector('a.fangkorb-knopf') as HTMLAnchorElement;

      expect(link.textContent?.trim()).toContain('Fundstücke ansehen');
      expect(link.getAttribute('href')).toBe('/fangkorb');
      expect(link.closest('form')).toBeNull();
      // Dieselbe Optik wie "Meine Antworten" auf der Beitragen-Seite (Sebastian 20.11.)
      expect(link.classList).toContain('nebenweg-knopf');
      expect(link.hasAttribute('mat-stroked-button')).toBeTrue();
      expect(link.parentElement!.classList).toContain('nebenweg-zeile');
      expect(link.querySelector('mat-icon')!.textContent!.trim()).toBe(MENUE_ICONS.fangkorb);
      // „Alle können es sehen“ steht direkt über dem Ablegen-Knopf
      expect(seite.querySelector('.einwurf-leiste')!.previousElementSibling!.textContent).toContain('Alle können es sehen');
      const knoepfe = Array.from(seite.querySelectorAll('.einwurf-aktionen button'));
      expect(knoepfe.length).toBe(1);
      expect(knoepfe[0].textContent).toContain('Ablegen');
    });

    it('laesst das Hinweis-Feld mit dem Text wachsen, von zwei bis acht Zeilen', () => {
      const feld: HTMLTextAreaElement = fixture.nativeElement.querySelector('#einwurf-hinweis');

      expect(feld.classList).toContain('cdk-textarea-autosize');
      expect(feld.getAttribute('cdkAutosizeMinRows')).toBe('2');
      expect(feld.getAttribute('cdkAutosizeMaxRows')).toBe('8');
    });

    it('legt ohne Gold oder Mist nichts ab und sagt, was fehlt (Maintainer 22.12.2026)', () => {
      component.einwurfForm.patchValue({ hinweis: 'eins' });
      fixture.detectChanges();
      expect(component.kannEinwerfen).toBeFalse();
      expect(text()).toContain('Wähl noch Gold oder Mist.');
      component.einwerfen();
      expect(einwurfService.einwerfen).not.toHaveBeenCalled();
      (fixture.nativeElement.querySelector('button.art-gold') as HTMLButtonElement).click();
      expect(component.kannEinwerfen).toBeTrue();
    });

    it('wirft nichts ein, solange nichts dasteht', () => {
      eingeben('  ', '   ');

      component.einwerfen();

      expect(einwurfService.einwerfen).not.toHaveBeenCalled();
    });

    it('nimmt einen Hinweis ohne Link an', () => {
      eingeben('', 'Waermepumpen-Foerderung wurde gekuerzt');

      component.einwerfen();

      expect(einwurfService.einwerfen).toHaveBeenCalledWith({
        content: 'Waermepumpen-Foerderung wurde gekuerzt',
      });
    });

    it('nimmt einen Link ohne Hinweis an', () => {
      eingeben('https://example.org/post', '');

      component.einwerfen();

      expect(einwurfService.einwerfen).toHaveBeenCalledWith({ url: 'https://example.org/post' });
    });

    it('schickt Link und Hinweis getrennt', () => {
      eingeben(' https://example.org/post ', ' Gute Antwort in den Kommentaren ');

      component.einwerfen();

      expect(einwurfService.einwerfen).toHaveBeenCalledWith({
        url: 'https://example.org/post',
        content: 'Gute Antwort in den Kommentaren',
      });
    });

    it('weist im Link-Feld alles ab, was nicht nur ein Link ist', () => {
      eingeben('Guter Thread https://example.org/p', '');
      component.einwurfForm.get('link')!.markAsTouched();
      fixture.detectChanges();

      component.einwerfen();

      expect(einwurfService.einwerfen).not.toHaveBeenCalled();
      expect(component.kannEinwerfen).toBeFalse();
      expect(text()).toContain('Bitte nur einen Link');
    });

    it('entfernt Tracking-Parameter aus dem Link und aus Adressen im Hinweis', () => {
      eingeben(
        'https://www.instagram.com/reel/ABC/?stkn=xyz',
        'siehe auch https://example.org/b?utm_source=x',
      );

      component.einwerfen();

      expect(einwurfService.einwerfen).toHaveBeenCalledWith({
        url: 'https://www.instagram.com/reel/ABC/',
        content: 'siehe auch https://example.org/b',
      });
    });

    it('leert das Formular nach jedem Einwerfen', () => {
      eingeben('https://example.org/a', 'eins');
      component.einwerfen();
      eingeben('', 'zwei');
      component.einwerfen();

      expect(component.einwurfForm.value).toEqual({ link: '', hinweis: '', themen: [] });
      expect(einwurfService.einwerfen).toHaveBeenCalledTimes(2);
      expect(component.fehler).toBeNull();
    });

    it('meldet einen abgewiesenen Einwurf verstaendlich', () => {
      einwurfService.einwerfen.and.returnValue(throwError(() => ({ status: 422 })));
      eingeben('https://example.org/a', '');

      component.einwerfen();

      expect(component.fehler).toContain('Link');
      expect(component.fehler).toContain('http:// oder https://');
      expect(component.wirdGespeichert).toBeFalse();
    });

    it('sagt am Tagesdeckel freundlich, dass morgen wieder geht, und behaelt die Eingabe', () => {
      einwurfService.einwerfen.and.returnValue(
        throwError(() => ({ status: 429, error: { error: 'TAGESDECKEL' } })),
      );
      eingeben('https://example.org/a', 'nicht verlieren');

      component.einwerfen();

      expect(component.fehler).toBe(TAGESDECKEL_MELDUNG);
      expect(component.wirdGespeichert).toBeFalse();
      expect(component.einwurfForm.value.hinweis).toBe('nicht verlieren');
    });

    // UX-Review B4: Ohne Einwilligung kein "versuche es erneut", sondern der Hinweiskasten
    it('zeigt bei fehlender Einwilligung (403) keinen Fehler, sondern den Hinweiskasten, und behaelt die Eingabe', () => {
      einwurfService.einwerfen.and.returnValue(
        throwError(() => ({ status: 403, error: { detail: 'art9_einwilligung_fehlt' } })),
      );
      eingeben('https://example.org/a', 'nicht verlieren');

      component.einwerfen();
      TestBed.inject(Art9EinwilligungZustand).setzen('fehlt'); // setzt sonst der Interceptor
      fixture.detectChanges();

      expect(component.fehler).toBeNull();
      expect(component.wirdGespeichert).toBeFalse();
      expect(component.einwurfForm.value.hinweis).toBe('nicht verlieren');
      const element = fixture.nativeElement as HTMLElement;
      expect(element.querySelector('[data-testid=einwilligung-hinweis]')).not.toBeNull();
      expect(element.textContent).not.toContain('versuche es erneut');
    });

    it('behaelt die Eingabe, wenn das Speichern fehlschlaegt', () => {
      einwurfService.einwerfen.and.returnValue(throwError(() => ({ status: 500 })));
      eingeben('https://example.org/a', 'nicht verlieren');

      component.einwerfen();

      expect(component.einwurfForm.value).toEqual({
        link: 'https://example.org/a',
        hinweis: 'nicht verlieren',
        themen: [],
      });
      expect(component.erfolg).toBeNull();
    });
  });

  describe('Themen beim Einwerfen', () => {
    afterEach(() => (themenListe = THEMEN));

    function aufklappen(): HTMLButtonElement {
      const knopf = fixture.nativeElement.querySelector('.themen-aufklappen') as HTMLButtonElement;
      knopf.click();
      fixture.detectChanges();
      return knopf;
    }

    function chip(name: string): HTMLButtonElement {
      const chips = Array.from(fixture.nativeElement.querySelectorAll('.thema-chip')) as HTMLButtonElement[];
      return chips.find((c) => c.textContent?.trim() === name)!;
    }

    function pause(): Promise<void> {
      return new Promise((fertig) => setTimeout(fertig, VORSCHLAG_PAUSE_MS + 50));
    }

    it('fragt eingeklappt nicht nach Vorschlaegen, aufgeklappt hoechstens zwei zum Hinweis (#401)', async () => {
      vorschlaegeSpy.calls.reset();
      await erstellen();
      TestBed.inject(Art9EinwilligungZustand).setzen('eingewilligt');
      eingeben('', 'Das Tempolimit bringt nichts');
      await pause();
      expect(vorschlaegeSpy).not.toHaveBeenCalled();

      aufklappen();
      await pause();
      fixture.detectChanges();

      expect(vorschlaegeSpy).toHaveBeenCalledOnceWith('Das Tempolimit bringt nichts', 2);
      const vorschlag = fixture.nativeElement.querySelector('.themen-vorschlag .vorschlag-chip') as HTMLButtonElement;
      expect(vorschlag.getAttribute('aria-label')).toBe('Verkehr übernehmen');
      expect(component.themen).toEqual([]);
    });

    it('ist eingeklappt: ohne Thema bleibt das Formular wie vorher', async () => {
      await erstellen();

      const knopf = fixture.nativeElement.querySelector('.themen-aufklappen') as HTMLButtonElement;
      expect(knopf.getAttribute('aria-expanded')).toBe('false');
      expect(knopf.textContent).toContain('Thema (optional)');
      expect(fixture.nativeElement.querySelector('.thema-chip')).toBeNull();
    });

    it('schickt ohne gewaehltes Thema kein Themenfeld', async () => {
      await erstellen();
      eingeben('https://example.org/a', '');

      component.einwerfen();

      expect(einwurfService.einwerfen).toHaveBeenCalledWith({ url: 'https://example.org/a' });
    });

    it('laesst aufgeklappt bis zu zwei Themen waehlen und schickt sie mit', async () => {
      await erstellen();
      const knopf = aufklappen();
      expect(knopf.getAttribute('aria-expanded')).toBe('true');
      expect(knopf.getAttribute('aria-controls')).toBe('einwurf-themen-auswahl');

      chip('Verkehr').click();
      fixture.detectChanges();
      chip('Klima').click();
      fixture.detectChanges();

      expect(chip('Europa').disabled).toBeTrue();
      expect(fixture.nativeElement.querySelector('.themen-hinweis').textContent.trim()).toBe(
        'Bis zu zwei Themen, optional.',
      );
      expect(knopf.textContent!.replace(/\s+/g, ' ')).toContain('Verkehr, Klima');
      // Auch in der Zeile visuell lesbar: das Motiv vor dem Namen, dekorativ
      const bild = knopf.querySelector('.themen-gewaehlt img.thema-motiv') as HTMLImageElement;
      expect(bild.getAttribute('src')).toBe('themen/klima.svg');
      expect(bild.getAttribute('alt')).toBe('');
      expect(bild.getAttribute('aria-hidden')).toBe('true');

      eingeben('', 'ein Fund');
      component.einwerfen();
      expect(einwurfService.einwerfen).toHaveBeenCalledWith({ content: 'ein Fund', themen: ['verkehr', 'klima'] });
    });

    it('leert die Themen nach dem Einwerfen, die Auswahl bleibt offen', async () => {
      await erstellen();
      aufklappen();
      chip('Klima').click();
      eingeben('', 'ein Fund');

      component.einwerfen();
      fixture.detectChanges();

      expect(component.themen).toEqual([]);
      expect(component.themenOffen).toBeTrue();
      expect(chip('Klima').getAttribute('aria-pressed')).toBe('false');
    });

    it('zeigt ohne ladbare Liste keine Themenwahl, einwerfen geht trotzdem', async () => {
      themenListe = null;
      await erstellen();

      expect(fixture.nativeElement.querySelector('.themen-aufklappen')).toBeNull();
      eingeben('', 'ein Fund');
      component.einwerfen();
      expect(einwurfService.einwerfen).toHaveBeenCalledWith({ content: 'ein Fund' });
    });
  });

  describe('Erfolgskarte (#351)', () => {
    const EINWURF_1: Meilenstein = {
      kennung: 'einwurf-1', name: 'Erster Einwurf', untertitel: 'Fundstück', beschreibung: '',
      bild: 'meilensteine/korb.svg', bildnachweis: '', art: 'weg', schwelle: 1, stand: 1, erreicht: true,
    };

    afterEach(() => {
      neueMeilensteine = [];
    });

    function karte(): HTMLElement | null {
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).querySelector('.erfolg-karte');
    }

    const felder = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.einwurf-felder')!;

    it('sagt in einem Satz, wie es weitergeht, ohne eigenen Abruf', async () => {
      await erstellen();
      eingeben('', 'Waermepumpen-Foerderung wurde gekuerzt');

      component.einwerfen();

      expect(karte()!.querySelector('[role="status"]')!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
        '✅ Drin. Sag es gleich in einem Satz, oder lass es für andere liegen.',
      );
      expect(einwurfService.eigeneLaden).not.toHaveBeenCalled();
    });

    it('steht statt des Formulars und bekommt den Fokus; die Live-Region bleibt dieselbe', async () => {
      await erstellen();
      document.body.appendChild(fixture.nativeElement);
      const region = fixture.nativeElement.querySelector('.einwurf-rueckmeldung [role="status"]');
      expect(felder().offsetParent).not.toBeNull();
      eingeben('', 'eins');

      component.einwerfen();

      expect(felder().hidden).toBeTrue();
      expect(felder().offsetParent).toBeNull();
      expect(document.activeElement).toBe(karte());
      expect(karte()!.contains(region)).toBeTrue();
      (fixture.nativeElement as HTMLElement).remove();
    });

    it('laesst das Formular stehen, wenn das Ablegen scheitert', async () => {
      await erstellen();
      einwurfService.einwerfen.and.returnValue(throwError(() => new Error('500')));
      eingeben('', 'eins');

      component.einwerfen();
      fixture.detectChanges();

      expect(felder().hidden).toBeFalse();
      expect(karte()).toBeNull();
    });

    it('kommt die Antwort erst nach dem Verlassen der Seite, passiert nichts', async () => {
      await erstellen();
      const antwort = new Subject<{ id: string }>();
      einwurfService.einwerfen.and.returnValue(antwort);
      eingeben('', 'eins');
      component.einwerfen();
      fixture.destroy();

      expect(() => antwort.next({ id: 'neue-id' })).not.toThrow();
    });

    it('nennt mit eingeschalteten Punkten den erreichten Meilenstein', async () => {
      neueMeilensteine = [EINWURF_1];
      await erstellen();
      eingeben('', 'eins');

      component.einwerfen();

      expect(karte()?.querySelector('.erfolg-meilenstein')?.textContent).toContain('Meilenstein erreicht: Erster Einwurf');
      // Gemerkt wird erst, was die Karte angezeigt hat.
      expect(meilensteinHinweis.merken).toHaveBeenCalledOnceWith([EINWURF_1]);
    });

    it('der nächste Schritt ist Mitschreiben: Knopf legt genau diesen Fund oben auf den Stapel, die Perle leuchtet', async () => {
      await erstellen();
      const wege = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const perle = TestBed.inject(NavHinweiseService).fundAbgelegt;
      eingeben('', 'eins');
      expect(perle()).toBeFalse();

      component.einwerfen();

      const knopf = karte()!.querySelector<HTMLButtonElement>('button.weiter-mitschreiben')!;
      expect(knopf.textContent).toContain('Mitschreiben');
      expect(perle()).toBeTrue();
      knopf.click();
      expect(wege).toHaveBeenCalledOnceWith(['/fangkorb'], { state: { [FUND_ZUERST]: 'neue-id' } });
      // Kein Team-Versprechen: Fangkorb-Arbeit zaehlt nicht fuers Team
      expect(karte()?.textContent).not.toMatch(/Team|Punkte/);
    });

    it('ohne Kennung in der Antwort führt der Knopf einfach in den Stapel', async () => {
      await erstellen();
      const wege = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      einwurfService.einwerfen.and.returnValue(of({} as { id: string }));
      eingeben('', 'eins');

      component.einwerfen();
      karte()!.querySelector<HTMLButtonElement>('button.weiter-mitschreiben')!.click();

      expect(wege).toHaveBeenCalledOnceWith(['/fangkorb'], undefined);
    });

    it('die Perle wird wieder ruhig: bei „Noch eins ablegen“ und beim Verlassen der Seite', async () => {
      await erstellen();
      const perle = TestBed.inject(NavHinweiseService).fundAbgelegt;
      eingeben('', 'eins');
      component.einwerfen();
      component.nochEiner();
      expect(perle()).toBeFalse();

      eingeben('', 'zwei');
      component.einwerfen();
      expect(perle()).toBeTrue();
      fixture.destroy();
      expect(perle()).toBeFalse();
    });

    it('hat im role="status" nur den Text, nicht die Knöpfe', async () => {
      await erstellen();
      eingeben('', 'eins');

      component.einwerfen();
      fixture.detectChanges();

      const status = (fixture.nativeElement as HTMLElement).querySelector('.einwurf-rueckmeldung [role="status"]')!;
      expect(status.textContent).toContain('Drin.');
      expect(status.querySelector('button')).toBeNull();
    });

    it('"Noch eins ablegen" schliesst die Karte und setzt den Fokus ins Link-Feld', async () => {
      await erstellen();
      document.body.appendChild(fixture.nativeElement);
      eingeben('', 'eins');
      component.einwerfen();
      const knopf = Array.from(karte()!.querySelectorAll('button')).find((b) => b.textContent?.includes('Noch eins'))!;

      knopf.click();

      expect(karte()).toBeNull();
      expect(felder().hidden).toBeFalse();
      expect(document.activeElement?.id).toBe('einwurf-link');
      (fixture.nativeElement as HTMLElement).remove();
    });
  });

  describe('Uebernahme aus dem Teilen-Menue', () => {
    const vomBrowser = JSON.stringify({
      url: 'https://www.tagesschau.de/inland/x-100.html',
      titel: 'AfD klar vor SPD | tagesschau.de',
      text: null,
    });

    it('fuellt bei Instagram nur den Link', async () => {
      await erstellen(
        JSON.stringify({ url: 'https://www.instagram.com/reel/ABC/', titel: null, text: null }),
      );

      expect(component.einwurfForm.value).toEqual({
        link: 'https://www.instagram.com/reel/ABC/',
        hinweis: '',
        themen: [],
      });
      expect(component.ausShare).toBeTrue();
      expect(component.istVorbelegt).toBeFalse();
    });

    it('legt den Seitentitel als markierte Vorbelegung ins Hinweis-Feld', async () => {
      await erstellen(vomBrowser);

      expect(component.einwurfForm.value.link).toBe('https://www.tagesschau.de/inland/x-100.html');
      expect(component.einwurfForm.value.hinweis).toBe('AfD klar vor SPD');
      expect(component.istVorbelegt).toBeTrue();
      expect(fixture.nativeElement.querySelector('.hinweis-feld.vorbelegt')).toBeTruthy();
      expect(text()).toContain('Vorschlag aus dem Teilen');
    });

    it('uebernimmt den Vorschlag, wenn er stehen bleibt', async () => {
      await erstellen(vomBrowser);

      component.art ??= 'gold';
      component.einwerfen();

      expect(einwurfService.einwerfen).toHaveBeenCalledWith({
        url: 'https://www.tagesschau.de/inland/x-100.html',
        content: 'AfD klar vor SPD',
        source_channel: 'share',
      });
    });

    it('entfernt den Vorschlag mit einem Griff', async () => {
      await erstellen(vomBrowser);
      const knopf: HTMLButtonElement = fixture.nativeElement.querySelector(
        'button.vorbelegung-entfernen',
      );

      knopf.click();
      fixture.detectChanges();
      component.art ??= 'gold';
      component.einwerfen();

      expect(fixture.nativeElement.querySelector('button.vorbelegung-entfernen')).toBeNull();
      expect(einwurfService.einwerfen).toHaveBeenCalledWith({
        url: 'https://www.tagesschau.de/inland/x-100.html',
        source_channel: 'share',
      });
    });

    it('markiert einen bearbeiteten Vorschlag nicht mehr als Vorbelegung', async () => {
      await erstellen(vomBrowser);

      eingeben('https://www.tagesschau.de/inland/x-100.html', 'Umfrage, lohnt eine Antwort');

      expect(component.istVorbelegt).toBeFalse();
      expect(fixture.nativeElement.querySelector('.hinweis-feld.vorbelegt')).toBeNull();
    });

    it('raeumt die Ablage weg, damit der naechste Aufruf leer beginnt', async () => {
      await erstellen(vomBrowser);

      expect(sessionStorage.getItem(SHARE_FELDER_SCHLUESSEL)).toBeNull();
    });

    it('zaehlt den naechsten Einwurf wieder als web', async () => {
      await erstellen(vomBrowser);
      component.art ??= 'gold';
      component.einwerfen();

      eingeben('', 'von Hand getippt');
      component.art ??= 'gold';
      component.einwerfen();

      expect(einwurfService.einwerfen.calls.mostRecent().args[0]).toEqual({
        content: 'von Hand getippt',
      });
    });

    it('befuellt nichts, wenn nichts abgelegt wurde', async () => {
      await erstellen(null);

      expect(component.einwurfForm.value).toEqual({ link: '', hinweis: '', themen: [] });
      expect(component.ausShare).toBeFalse();
    });

    it('versteht noch die Klartext-Ablage einer aelteren Version', async () => {
      await erstellen('Ein Seitentitel\nhttps://example.org/a');

      expect(component.einwurfForm.value).toEqual({
        link: 'https://example.org/a',
        hinweis: 'Ein Seitentitel',
        themen: [],
      });
    });
  });
  describe('Anzeige bei gleichem Link (#263)', () => {
    function vorhandenerEinwurf(overrides: Partial<Einwurf> = {}): Einwurf {
      return {
        id: 'vorhanden',
        content: null,
        url: 'https://example.org/a',
        image_url: null,
        submitted_by: 'jemand',
        source_channel: 'web',
        status: 'open',
        created_at: '2026-10-01T12:00:00Z',
        drafts: [],
        links: [],
        ...overrides,
      };
    }

    const ausformuliert = vorhandenerEinwurf({
      status: 'processed',
      drafts: [
        { id: 's1', user_id: 'jemand', sentence: 'Der Satz', updated_at: '2026-10-02T12:00:00Z' },
      ],
      links: [
        {
          content_id: 'beitrag-1',
          content_type: 'commentary',
          draft_id: 's1',
          processed_by: 'jemand',
          processed_at: '2026-10-03T12:00:00Z',
        },
      ],
    });

    /** Link tippen und die Wartezeit bis zur Pruefung verstreichen lassen. */
    function linkTippen(link: string): void {
      eingeben(link, '');
      tick(LINK_PRUEFEN_NACH_MS);
      fixture.detectChanges();
    }

    function gleicherLinkBox(): HTMLElement | null {
      return fixture.nativeElement.querySelector('.gleicher-link');
    }

    it('fragt nach kurzer Pause mit dem bereinigten Link', fakeAsync(() => {
      erstellen();
      flushMicrotasks();

      linkTippen('https://example.org/a?utm_source=x');

      expect(einwurfService.mitGleichemLink).toHaveBeenCalledOnceWith('https://example.org/a');
    }));

    it('zeigt die Stufe des vorhandenen Einwurfs', fakeAsync(() => {
      erstellen();
      flushMicrotasks();
      einwurfService.mitGleichemLink.and.returnValue(
        of([vorhandenerEinwurf({ drafts: [{ id: 's', user_id: 'x', sentence: 'S', updated_at: '' }] })]),
      );

      linkTippen('https://example.org/a');

      expect(gleicherLinkBox()?.textContent).toContain('Diesen Link gibt es schon bei den Fundstücken');
      expect(gleicherLinkBox()?.textContent).toContain('In einem Satz');
      expect(gleicherLinkBox()?.querySelector('button.beitrag-ansehen')).toBeNull();
    }));

    it('oeffnet bei ausformuliertem Einwurf den Beitrag', fakeAsync(() => {
      erstellen();
      flushMicrotasks();
      const sheet = spyOn(TestBed.inject(MatBottomSheet), 'open');
      einwurfService.mitGleichemLink.and.returnValue(of([ausformuliert]));

      linkTippen('https://example.org/a');
      expect(gleicherLinkBox()?.textContent).toContain('Beantwortet');
      (gleicherLinkBox()!.querySelector('button.beitrag-ansehen') as HTMLButtonElement).click();

      expect(sheet).toHaveBeenCalledTimes(1);
      const [komponente, konfiguration] = (sheet as jasmine.Spy).calls.mostRecent().args;
      expect(komponente).toBe(EinwurfBeitragSheetComponent);
      expect(konfiguration?.data).toEqual({
        beitraege: [{ contentId: 'beitrag-1', typ: 'commentary', satz: 'Der Satz' }],
      });
    }));

    // #507: statt "Ausformuliert" der Zustand des Beitrags, ohne "Beitrag ansehen".
    for (const [zustand, wort] of [
      ['gesperrt', 'Beitrag gesperrt'],
      ['geloescht', 'Beitrag gelöscht'],
    ] as const) {
      it(`zeigt "${wort}" ohne Knopf, wenn der Beitrag ${zustand} ist`, fakeAsync(() => {
        erstellen();
        flushMicrotasks();
        const links = ausformuliert.links!.map((link) => ({ ...link, zustand }));
        einwurfService.mitGleichemLink.and.returnValue(of([{ ...ausformuliert, links }]));

        linkTippen('https://example.org/a');

        expect(gleicherLinkBox()?.querySelector('.gleicher-link-stufe')?.textContent).toContain(wort);
        expect(gleicherLinkBox()?.textContent).not.toContain('Beantwortet');
        expect(gleicherLinkBox()?.querySelector('button.beitrag-ansehen')).toBeNull();
      }));
    }

    it('kuendigt die Anzeige in einer Live-Region an, die schon vorher dasteht', fakeAsync(() => {
      erstellen();
      flushMicrotasks();
      const region = fixture.nativeElement.querySelector('.gleicher-link-region');
      expect(region?.getAttribute('role')).toBe('status');
      expect(region?.textContent?.trim()).toBe('');
      einwurfService.mitGleichemLink.and.returnValue(of([ausformuliert]));

      linkTippen('https://example.org/a');

      expect(fixture.nativeElement.querySelector('.gleicher-link-region')).toBe(region);
      expect(region.textContent).toContain('Diesen Link gibt es schon bei den Fundstücken');
    }));

    it('unterscheidet die Beitrag-Knoepfe bei mehreren Einwuerfen', fakeAsync(() => {
      erstellen();
      flushMicrotasks();
      einwurfService.mitGleichemLink.and.returnValue(
        of([ausformuliert, { ...ausformuliert, id: 'zweiter', status: 'discarded' }]),
      );

      linkTippen('https://example.org/a');

      const knoepfe = gleicherLinkBox()!.querySelectorAll('button.beitrag-ansehen');
      expect(Array.from(knoepfe).map((knopf) => knopf.getAttribute('aria-label'))).toEqual([
        'Beitrag ansehen, Fundstück 1 von 2, Beantwortet',
        'Beitrag ansehen, Fundstück 2 von 2, Verworfen',
      ]);
    }));

    it('laesst trotzdem einwerfen', fakeAsync(() => {
      erstellen();
      flushMicrotasks();
      einwurfService.mitGleichemLink.and.returnValue(of([ausformuliert]));

      linkTippen('https://example.org/a');
      expect(gleicherLinkBox()?.textContent).toContain('Du kannst ihn trotzdem ablegen');
      expect(component.kannEinwerfen).toBeTrue();
      component.art ??= 'gold';
      component.einwerfen();
      tick(LINK_PRUEFEN_NACH_MS);
      fixture.detectChanges();

      expect(einwurfService.einwerfen).toHaveBeenCalledWith({ url: 'https://example.org/a' });
      // Das Formular ist danach leer, die Anzeige gehoert zum alten Link.
      expect(gleicherLinkBox()).toBeNull();
    }));

    it('zeigt keine spaete Antwort zu einem Link, der nicht mehr dasteht', fakeAsync(() => {
      erstellen();
      flushMicrotasks();
      const antwort = new Subject<Einwurf[]>();
      einwurfService.mitGleichemLink.and.returnValue(antwort);

      linkTippen('https://example.org/a');
      component.art ??= 'gold';
      component.einwerfen();
      antwort.next([ausformuliert]);
      tick(LINK_PRUEFEN_NACH_MS);
      fixture.detectChanges();

      expect(gleicherLinkBox()).toBeNull();
    }));

    it('fragt nicht, solange kein Link dasteht', fakeAsync(() => {
      erstellen();
      flushMicrotasks();

      linkTippen('example.org/a');
      linkTippen('');

      expect(einwurfService.mitGleichemLink).not.toHaveBeenCalled();
      expect(gleicherLinkBox()).toBeNull();
    }));

    it('zeigt nichts, wenn die Pruefung scheitert', fakeAsync(() => {
      erstellen();
      flushMicrotasks();
      einwurfService.mitGleichemLink.and.returnValue(throwError(() => ({ status: 500 })));

      linkTippen('https://example.org/a');

      expect(gleicherLinkBox()).toBeNull();
      expect(component.fehler).toBeNull();
    }));

    it('prueft auch den Link aus dem Teilen-Menue', fakeAsync(() => {
      erstellen(JSON.stringify({ url: 'https://example.org/a', titel: null, text: null }));
      flushMicrotasks();
      tick(LINK_PRUEFEN_NACH_MS);

      expect(einwurfService.mitGleichemLink).toHaveBeenCalledOnceWith('https://example.org/a');
    }));
  });
});
