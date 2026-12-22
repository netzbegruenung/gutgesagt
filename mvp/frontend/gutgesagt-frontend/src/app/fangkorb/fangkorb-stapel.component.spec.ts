import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { EMPTY, of, Subject, throwError } from 'rxjs';

import { FangkorbStapelComponent } from './fangkorb-stapel.component';
import { EinwurfAktionenService } from './einwurf-aktionen.service';
import { standardFilter } from './fangkorb-filter';
import { STAPEL_TEXTE } from './fangkorb-stapel';
import { Einwurf, EinwurfService } from '../services/einwurf.service';
import { AuthService, UserInfo } from '../auth/auth.service';
import { LoggingService } from '../services/logging.service';
import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { ART9_EINWILLIGUNG_FEHLT } from '../services/art9-einwilligung.service';
import { BuehneService } from '../shared/buehne/buehne.service';
import { CONSENT_HINWEIS } from '../shared/consent-hinweis';
import { entwuerfeLoeschen } from '../einwilligung/entwurf-vor-einwilligung';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';
import { Meilenstein } from '../services/usage-tracking.service';

function einwurf(overrides: Partial<Einwurf> = {}): Einwurf {
  return {
    id: 'e',
    content: 'Das Tempolimit bringt doch gar nichts.',
    url: 'https://beispiel.invalid/post/1',
    image_url: null,
    submitted_by: null,
    ist_eigener_einwurf: false,
    source_channel: 'web',
    status: 'open',
    created_at: '2026-12-13T10:00:00Z',
    drafts: [],
    links: [],
    ...overrides,
  };
}

describe('FangkorbStapelComponent', () => {
  let fixture: ComponentFixture<FangkorbStapelComponent>;
  let component: FangkorbStapelComponent;
  let einwurfService: jasmine.SpyObj<EinwurfService>;
  let aktionen: jasmine.SpyObj<EinwurfAktionenService>;
  let nutzer: UserInfo;
  let router: Router;
  let meilensteine: jasmine.SpyObj<MeilensteinHinweisService>;

  // Entwuerfe vor der Einwilligung liegen modulweit im Arbeitsspeicher; der Hinweis setzt einen
  // gesicherten Satz sonst im naechsten Test ein, auch in einem anderen Spec (dort NG01002)
  beforeEach(() => entwuerfeLoeschen());
  afterEach(() => entwuerfeLoeschen());

  beforeEach(async () => {
    nutzer = { isAuthenticated: true, userId: 'u', userName: null, claims: null };
    einwurfService = jasmine.createSpyObj('EinwurfService', ['satzSpeichern', 'updateStatus', 'wegeLaden', 'wegWaehlen']);
    einwurfService.wegeLaden.and.returnValue(of({ empfehlung: { weg: 'ignorieren', grund: 'Kein Argument, nur Lärm.', quelle: 'regel' }, antworten: [] }));
    einwurfService.wegWaehlen.and.returnValue(of(einwurf({ art: 'braun', status: 'ignored' })));
    einwurfService.satzSpeichern.and.returnValue(of({ raw_input_id: 'e', sentence: 'x', updated_at: null }));
    einwurfService.updateStatus.and.returnValue(of(einwurf()));
    aktionen = jasmine.createSpyObj('EinwurfAktionenService', ['ausfuehren']);
    aktionen.ausfuehren.and.returnValue(EMPTY);
    meilensteine = jasmine.createSpyObj('MeilensteinHinweisService', ['neueErreichte', 'merken']);
    meilensteine.neueErreichte.and.returnValue(of([]));
    await TestBed.configureTestingModule({
      imports: [FangkorbStapelComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        { provide: EinwurfService, useValue: einwurfService },
        { provide: EinwurfAktionenService, useValue: aktionen },
        { provide: MeilensteinHinweisService, useValue: meilensteine },
        { provide: AuthService, useValue: { getUserInfo: () => nutzer, userInfo$: of(nutzer), getCurrentUserId: () => 'u' } },
        { provide: LoggingService, useValue: jasmine.createSpyObj('LoggingService', ['warn', 'error', 'debug']) },
      ],
    }).compileComponents();
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  function erstellen(einwuerfe: Einwurf[]): void {
    fixture = TestBed.createComponent(FangkorbStapelComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('einwuerfe', einwuerfe);
    fixture.componentRef.setInput('filter', standardFilter());
    fixture.detectChanges();
  }

  const el = (): HTMLElement => fixture.nativeElement;
  const knopf = (text: string): HTMLButtonElement =>
    Array.from(el().querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent!.trim().startsWith(text))!;
  const klicken = (text: string): void => {
    knopf(text).click();
    fixture.detectChanges();
  };
  const tippen = (satz: string): void => {
    const feld = el().querySelector<HTMLTextAreaElement>('#stapel-satz')!;
    feld.value = satz;
    feld.dispatchEvent(new Event('input'));
  };
  const zitat = (): string => el().querySelector('.stapel-zitat')?.textContent?.trim() ?? '';

  function viele(n: number): Einwurf[] {
    return Array.from({ length: n }, (_, i) => einwurf({ id: `e${i}`, content: `Aussage ${i}`, created_at: new Date(Date.UTC(2026, 11, 13) - i * 3_600_000).toISOString() }));
  }

  it('zeigt eine Karte, den eigenen Einwurf zuerst, mit genau einem gefüllten Knopf', () => {
    erstellen([einwurf({ id: 'fremd', content: 'Fremd' }), einwurf({ id: 'eigen', content: 'Meins', ist_eigener_einwurf: true })]);
    expect(el().querySelectorAll('.stapel-zitat').length).toBe(1);
    expect(zitat()).toBe('Meins');
    expect(el().querySelector('.fund-fokus')!.textContent).toContain('Du hast Gold gefunden, ');
    expect(el().querySelectorAll('.stapel-knopf').length).toBe(1);
    expect(knopf(STAPEL_TEXTE.satzSpeichern)).toBeTruthy();
    // Was man selbst sagen will, nicht die Aussage, auf die man antwortet: Der Satz wird ihr Titel
    expect(el().querySelector('textarea')!.placeholder).toBe('Zum Beispiel: Wärmepumpe lohnt sich auch im Altbau.');
    const original = el().querySelector<HTMLAnchorElement>('.linkzeile')!;
    expect(original.href).toBe('https://beispiel.invalid/post/1');
    expect(original.target).toBe('_blank');
  });

  it('zeigt bei nur einem Link nie die Adresse, sondern die Link-Zeile; der Fokus geht auf den Kopf der Fund-Karte', () => {
    const url = 'https://www.instagram.com/p/AbC/?igsh=1';
    erstellen([einwurf({ id: 'a' }), einwurf({ id: 'b', url, content: url, created_at: '2026-12-12T10:00:00Z' })]);
    klicken(STAPEL_TEXTE.ueberspringen);
    expect(el().querySelector('.stapel-zitat')).toBeNull();
    expect(el().querySelector('.linkzeile-host')!.textContent).toBe('instagram.com');
    expect(el().textContent).not.toContain('/p/AbC');
    expect(document.activeElement).toBe(el().querySelector('app-fund-karte .band .texte'));
  });

  it('zeigt eine Adresse im Text als anklickbaren Hostnamen', () => {
    erstellen([einwurf({ content: 'Siehe auch https://zwei.beispiel.invalid/x?y=1 dazu.' })]);
    const link = el().querySelector<HTMLAnchorElement>('.stapel-zitat a')!;
    expect(link.getAttribute('href')).toBe('https://zwei.beispiel.invalid/x?y=1');
    expect(zitat()).toBe('Siehe auch zwei.beispiel.invalid (öffnet einen neuen Tab) dazu.');
  });

  it('zeigt ohne Link das Bild', () => {
    erstellen([einwurf({ url: null, image_url: 'https://bilder.beispiel.invalid/1.png' })]);
    expect(el().querySelector('.linkzeile-wort')!.textContent).toBe('Bild ansehen');
  });

  it('lädt die Bildadresse nie als Bild, auch nicht am Braunbrocken (Jura 18.12.2026, A2)', () => {
    // Ein eingebettetes Bild schickte die Adresse der Person an den fremden Server
    const adresse = 'https://bilder.beispiel.invalid/hass.png';
    erstellen([einwurf({ art: 'braun', url: null, image_url: adresse })]);
    const quellen = Array.from(el().querySelectorAll<HTMLElement>('img, source, picture, image, object, embed, iframe'))
      .map((teil) => teil.getAttribute('src') ?? teil.getAttribute('srcset') ?? teil.getAttribute('data') ?? '');
    expect(quellen.filter((quelle) => quelle.includes('bilder.beispiel.invalid'))).toEqual([]);
    expect(el().innerHTML).not.toContain('url(' + adresse);
  });

  it('lässt am Desktop keine leere Spalte: kurzer Text ohne Link einspaltig, kurzer Text mit Link als Kachel', () => {
    const zwei = (): boolean => !!el().querySelector('.stapel-koerper--zwei');
    erstellen([einwurf({ url: null, content: 'Kurz.' })]);
    expect(zwei()).toBeFalse();
    erstellen([einwurf({ url: null, content: 'Lang. '.repeat(40) })]);
    expect(zwei()).toBeTrue();
    erstellen([einwurf({ content: 'Kurz.' })]);
    expect(zwei()).toBeTrue();
    expect(el().querySelector('.linkzeile--kachel')).toBeTruthy();
    erstellen([einwurf({ content: 'Lang. '.repeat(40) })]);
    expect(el().querySelector('.linkzeile--kachel')).toBeNull();
  });

  it('sagt im Kopfband der Fund-Karte, wer Gold gefunden hat, ohne Angabe „Jemand“; kein Goldband', () => {
    const stand = (): string => el().querySelector('app-fund-karte .band .texte')!.textContent!;
    erstellen([einwurf({ submitted_by_name: 'Kim B.' })]);
    expect(stand()).toContain('Kim B. hat Gold gefunden, ');
    erstellen([einwurf()]);
    expect(stand()).toContain('Jemand hat Gold gefunden, ');
    erstellen([einwurf({ ist_eigener_einwurf: null })]);
    expect(stand()).toContain('Jemand hat Gold gefunden, ');
    expect(el().querySelector('.stapel-band')).toBeNull();
    // Eine Zeile, darunter klein nur die Zeit
    expect(el().querySelector('app-fund-karte .band .wort')!.textContent).toBe('Jemand hat Gold gefunden');
    expect(el().querySelector('.stapel-stand')!.textContent).not.toContain('gefunden');
    expect(el().querySelector('app-fund-karte app-fund-icon svg')!.getAttribute('aria-hidden')).toBe('true');
    // Das Formular um die Fund-Karte bleibt neutral: kein Kopfband an der Stapelkarte
    expect(el().querySelector('.stapel-karte > app-fund-karte')).toBeNull();
  });

  it('zeigt die Themen des Fundstücks unten in der Fund-Karte, Motiv und Name', () => {
    erstellen([einwurf({ themen: [
      { schluessel: 'energie-heizen', name: 'Energie und Heizen', motiv: 'themen/energie-heizen.svg' },
      { schluessel: 'wohnen', name: 'Wohnen', motiv: 'themen/wohnen.svg' },
    ] })]);
    const liste = el().querySelector('app-fund-karte .koerper .themen')!;
    expect(liste.getAttribute('aria-label')).toBe('Themen');
    const themen = Array.from(liste.querySelectorAll('li'));
    expect(themen.map((li) => li.textContent!.trim())).toEqual(['Energie und Heizen', 'Wohnen']);
    expect(themen[0].querySelector('img')!.getAttribute('src')).toBe('themen/energie-heizen.svg');
    expect(themen[0].querySelector('img')!.getAttribute('alt')).toBe('');
    erstellen([einwurf()]);
    expect(el().querySelector('app-fund-karte .themen')).toBeNull();
  });

  it('Stufe 1 ohne Satz: Fund als Fund-Karte, Satzfeld als gestrichelte Blase, ohne Schrittzeile', () => {
    erstellen([einwurf()]);
    expect(el().querySelector('.stapel-schritte')).toBeNull();
    expect(el().querySelector('.stapel-fund app-fund-karte .stapel-zitat')!.textContent).toContain('Tempolimit');
    expect(el().querySelector('app-fund-karte')!.classList).toContain('art-gold');
    expect(el().querySelector('.stapel-blasenfeld #stapel-satz')).toBeTruthy();
    expect(el().querySelector('label[for=stapel-satz]')!.textContent).toContain(STAPEL_TEXTE.satzFrage);
    expect(el().querySelector('.stapel-kartentuer')).toBeNull();
    // Überschrift und Stufe nur für Screenreader
    const h2 = el().querySelector('.stapel-arbeit h2')!;
    expect(h2.textContent).toContain(STAPEL_TEXTE.ueberschriftSatz);
    expect(h2.classList).toContain('visually-hidden');
    expect(el().querySelector('app-fund-karte article')!.getAttribute('aria-label')).toBe('Gold. Stufe 1 von 3: Fund. Als Nächstes: der Punkt in einem Satz.');
  });

  it('heißt „Nicht für mich“ und „Später“, das Kreuz gehört nicht zum Namen', () => {
    erstellen(viele(2));
    const weg = el().querySelector<HTMLButtonElement>('.stapel-passt-nicht')!;
    expect(weg.textContent!.trim()).toBe('Nicht für mich');
    expect(el().querySelector('.stapel-ueberspringen')!.textContent!.trim()).toBe('Später ›');
    expect(el().querySelector('.stapel-ueberspringen [aria-hidden=true]')!.textContent).toBe(' ›');
    expect(el().textContent).not.toContain('Überspringen');
    expect(el().textContent).not.toContain('Passt nicht');
  });

  it('trägt den Knopf „Ablegen“ nicht mehr selbst: er steht in der Themenzeile darüber (Rundgang-Anker dort)', () => {
    erstellen([einwurf()]);
    expect(el().querySelector('[data-rundgang="einwerfen"]')).toBeNull();
  });

  it('nennt keine Gesamtzahl', () => {
    erstellen(viele(89));
    expect(el().textContent).not.toMatch(/\b89\b|\b88\b/);
  });

  it('deutet hinter der Karte einen Stapel an, ohne Zahl, stumm und nicht antippbar (Sebastian 16.12.2026)', () => {
    const kanten = (): HTMLElement[] => Array.from(el().querySelectorAll<HTMLElement>('.stapel-kante'));
    erstellen(viele(1));
    expect(kanten().length).toBe(0);
    erstellen(viele(3));
    expect(kanten().length).toBe(2);
    erstellen(viele(40));
    expect(kanten().length).toBe(10);
    // Lage kommt aus --n (Zahl der Blaetter) am Zettelstapel und --k (Nummer) am Blatt
    expect(el().querySelector<HTMLElement>('.stapel-zettel')!.style.getPropertyValue('--n')).toBe('10');
    expect(kanten().map((kante) => kante.style.getPropertyValue('--k'))).toEqual(Array.from({ length: 10 }, (_, i) => `${i + 1}`));
    expect(kanten().every((kante) => kante.getAttribute('aria-hidden') === 'true' && !kante.querySelector('button, a'))).toBeTrue();
    // Die Kanten liegen nach der Karte, nicht darueber
    const karte = el().querySelector('.stapel-zettel > app-fund-karte')!;
    expect(karte.compareDocumentPosition(kanten()[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('der Notizzettel ist selbst der Stapel: Huellkarte ohne Flaeche, Rand, Polster und Schatten, feste Reihenfolge, --n 0, 1 und 10', () => {
    const zettel = (): HTMLElement => el().querySelector<HTMLElement>('.stapel-zettel')!;
    for (const [anzahl, n] of [[1, '0'], [2, '1'], [40, '10']] as const) {
      erstellen(viele(anzahl));
      expect(zettel().style.getPropertyValue('--n')).withContext(`${anzahl} Einwuerfe`).toBe(n);
    }
    const huelle = el().querySelector<HTMLElement>('.stapel-karte--fund')!;
    const stil = getComputedStyle(huelle);
    expect(stil.backgroundColor).toBe('rgba(0, 0, 0, 0)');
    expect(stil.backgroundImage).toBe('none');
    expect(stil.boxShadow).toBe('none');
    expect(stil.borderTopWidth).toBe('0px');
    expect(getComputedStyle(huelle.querySelector('.stapel-koerper')!).paddingLeft).toBe('0px');
    // Reihenfolge: Zettel, danach seine Blaetter, danach (im selben Koerper) die Arbeit
    const kinder = Array.from(zettel().children).map((k) => k.tagName === 'SPAN' ? 'kante' : k.tagName.toLowerCase());
    expect(kinder).toEqual(['app-fund-karte', ...Array(10).fill('kante')]);
    const arbeit = el().querySelector('.stapel-arbeit')!;
    expect(zettel().compareDocumentPosition(arbeit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(huelle.querySelector('.stapel-zettel')).not.toBeNull();
  });

  it('legt Arbeit am Desktop neben den Zettelstapel und am Handy darunter', () => {
    erstellen(viele(1));
    const koerper = el().querySelector<HTMLElement>('.stapel-koerper--fund')!;
    const spalten = getComputedStyle(koerper).gridTemplateColumns.split(' ').filter(Boolean).length;
    const zettelBox = el().querySelector('.stapel-zettel')!.getBoundingClientRect();
    const arbeitBox = el().querySelector('.stapel-arbeit')!.getBoundingClientRect();
    if (window.innerWidth >= 1024 && koerper.classList.contains('stapel-koerper--zwei')) {
      expect(spalten).toBe(2);
      expect(arbeitBox.left).toBeGreaterThanOrEqual(zettelBox.right);
    } else {
      expect(arbeitBox.top).toBeGreaterThanOrEqual(zettelBox.bottom - 1);
    }
  });

  it('zeigt den CC0-Hinweis erst beim Schreiben, vor jedem Speichern aber immer (#415)', () => {
    erstellen(viele(2));
    const cc0 = () => el().querySelector('.stapel-cc0');
    expect(cc0()).toBeNull();
    const feld = el().querySelector<HTMLTextAreaElement>('#stapel-satz')!;
    feld.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    expect(cc0()!.nextElementSibling!.classList).toContain('stapel-knopf');
    // Nächste Karte: wieder zu, bis geschrieben wird
    klicken(STAPEL_TEXTE.ueberspringen);
    expect(cc0()).toBeNull();
  });

  it('zeigt den CC0-Hinweis sofort, wenn schon ein eigener Entwurf im Feld steht', () => {
    erstellen(viele(1).map((e) => ({ ...e, own_draft: 'Mein Entwurf' })));
    expect(el().querySelector('.stapel-cc0')).not.toBeNull();
  });

  it('nimmt die Kante weg, wenn nur noch die letzte Karte liegt', () => {
    erstellen(viele(2));
    expect(el().querySelectorAll('.stapel-kante').length).toBe(1);
    klicken(STAPEL_TEXTE.ueberspringen);
    expect(el().querySelectorAll('.stapel-kante').length).toBe(0);
  });

  it('speichert den Satz mit dem Formular-Wortlaut und meldet die Wirkung, dann die nächste Karte', () => {
    erstellen(viele(2));
    const geaendert = jasmine.createSpy('geaendert');
    component.geaendert.subscribe(geaendert);
    tippen('Tempolimit spart sofort CO2.');
    klicken(STAPEL_TEXTE.satzSpeichern);
    expect(einwurfService.satzSpeichern).toHaveBeenCalledWith('e0', 'Tempolimit spart sofort CO2.', CONSENT_HINWEIS);
    expect(el().querySelector('[role=status] .stapel-moment')!.textContent).toContain(STAPEL_TEXTE.gespeichert);
    expect(zitat()).toBe('Aussage 1');
    expect(geaendert).toHaveBeenCalled();
  });

  it('nennt einen neu erreichten Meilenstein im Moment nach dem Speichern und merkt ihn', () => {
    const neu = [{ kennung: 'nutzung-10', name: '10-mal genutzt', erreicht: true } as Meilenstein];
    meilensteine.neueErreichte.and.returnValue(of(neu));
    erstellen(viele(2));
    tippen('Ein Satz.');
    klicken(STAPEL_TEXTE.satzSpeichern);
    expect(el().querySelector('[role=status] .stapel-meilenstein')!.textContent).toContain('Meilenstein erreicht: 10-mal genutzt');
    // unter der Karte, nicht im „Gespeichert“ darueber
    expect(el().querySelector('.stapel-moment .stapel-meilenstein')).toBeNull();
    expect(meilensteine.merken).toHaveBeenCalledOnceWith(neu);
  });

  it('merkt nichts, wenn keine neuen Meilensteine da sind', () => {
    erstellen(viele(2));
    tippen('Ein Satz.');
    klicken(STAPEL_TEXTE.satzSpeichern);
    expect(meilensteine.neueErreichte).toHaveBeenCalledTimes(1);
    expect(el().querySelector('.stapel-meilenstein')).toBeNull();
    expect(meilensteine.merken).not.toHaveBeenCalled();
  });

  it('zeigt und merkt eine spaete Antwort nicht mehr, wenn schon die naechste Handlung kam', () => {
    const antwort = new Subject<Meilenstein[]>();
    meilensteine.neueErreichte.and.returnValue(antwort);
    erstellen(viele(3));
    tippen('Ein Satz.');
    klicken(STAPEL_TEXTE.satzSpeichern);
    klicken(STAPEL_TEXTE.ueberspringen);
    antwort.next([{ kennung: 'nutzung-10', name: '10-mal genutzt', erreicht: true } as Meilenstein]);
    fixture.detectChanges();
    expect(el().querySelector('.stapel-meilenstein')).toBeNull();
    expect(meilensteine.merken).not.toHaveBeenCalled();
  });

  it('merkt eine Antwort nach dem Verlassen des Stapels nicht', () => {
    const antwort = new Subject<Meilenstein[]>();
    meilensteine.neueErreichte.and.returnValue(antwort);
    erstellen(viele(3));
    tippen('Ein Satz.');
    klicken(STAPEL_TEXTE.satzSpeichern);
    fixture.destroy();
    antwort.next([{ kennung: 'nutzung-10', name: '10-mal genutzt', erreicht: true } as Meilenstein]);
    expect(meilensteine.merken).not.toHaveBeenCalled();
  });

  it('fragt ohne Handlung nicht nach Meilensteinen', () => {
    erstellen(viele(2));
    klicken(STAPEL_TEXTE.ueberspringen);
    expect(meilensteine.neueErreichte).not.toHaveBeenCalled();
  });

  it('verlangt erst einen Satz', () => {
    erstellen(viele(1));
    klicken(STAPEL_TEXTE.satzSpeichern);
    expect(einwurfService.satzSpeichern).not.toHaveBeenCalled();
    expect(el().querySelector('[role=alert]')!.textContent).toContain(STAPEL_TEXTE.satzFehlt);
    expect(el().querySelector('#stapel-satz')!.getAttribute('aria-invalid')).toBe('true');
  });

  it('holt ohne Einwilligung den Hinweis, statt zu speichern', () => {
    erstellen(viele(1));
    const zustand = TestBed.inject(Art9EinwilligungZustand);
    zustand.setzen('fehlt');
    spyOn(zustand, 'hinweisZeigen');
    tippen('Ein Satz.');
    klicken(STAPEL_TEXTE.satzSpeichern);
    expect(einwurfService.satzSpeichern).not.toHaveBeenCalled();
    expect(zustand.hinweisZeigen).toHaveBeenCalled();
  });

  it('zeigt einen Fehler, wenn das Speichern scheitert, und bleibt auf der Karte', () => {
    einwurfService.satzSpeichern.and.returnValue(throwError(() => ({ status: 500 })));
    erstellen(viele(2));
    tippen('Ein Satz.');
    klicken(STAPEL_TEXTE.satzSpeichern);
    expect(zitat()).toBe('Aussage 0');
    expect(el().querySelector('[role=alert]')!.textContent).toContain(STAPEL_TEXTE.speichernFehler);
  });

  it('fragt nach drei erledigten Karten einmal „Genug für heute?“', () => {
    erstellen(viele(5));
    for (let i = 0; i < 3; i++) {
      tippen(`Satz ${i}.`);
      klicken(STAPEL_TEXTE.satzSpeichern);
    }
    expect(el().querySelector('#stapel-genug-titel')!.textContent).toContain(STAPEL_TEXTE.genugTitel);
    expect(el().querySelector('.stapel-zitat')).toBeNull();
    expect(el().querySelector('.stapel-kante')).toBeNull();
    expect(document.activeElement).toBe(el().querySelector('#stapel-genug-titel'));
    klicken(STAPEL_TEXTE.genugWeiter);
    expect(el().querySelectorAll('.stapel-kante').length).toBe(1);
    expect(zitat()).toBe('Aussage 3');
    tippen('Satz 3.');
    klicken(STAPEL_TEXTE.satzSpeichern);
    expect(el().querySelector('#stapel-genug-titel')).toBeNull();
  });

  it('„Fertig“ führt zur Startseite', () => {
    erstellen(viele(4));
    for (let i = 0; i < 3; i++) {
      tippen(`Satz ${i}.`);
      klicken(STAPEL_TEXTE.satzSpeichern);
    }
    klicken(STAPEL_TEXTE.genugFertig);
    expect(router.navigate).toHaveBeenCalledWith(['/']);
  });

  it('überspringt eine Karte und bietet am Ende „von vorn“ an', () => {
    erstellen(viele(2));
    klicken(STAPEL_TEXTE.ueberspringen);
    expect(zitat()).toBe('Aussage 1');
    klicken(STAPEL_TEXTE.ueberspringen);
    expect(el().textContent).toContain(STAPEL_TEXTE.alleGesehen);
    klicken(STAPEL_TEXTE.vonVorn);
    expect(zitat()).toBe('Aussage 0');
  });

  it('legt bei „Nicht für mich“ nur für diese Runde weg, ohne zu verwerfen, auch den eigenen', () => {
    nutzer = { ...nutzer, isAdmin: true };
    erstellen([einwurf({ id: 'eigen', ist_eigener_einwurf: true }), einwurf({ id: 'fremd', content: 'Noch einer' })]);
    klicken(STAPEL_TEXTE.passtNicht);
    expect(einwurfService.updateStatus).not.toHaveBeenCalled();
    expect(el().querySelector('.stapel-moment')!.textContent).toContain(STAPEL_TEXTE.weggelegt);
    expect(zitat()).toBe('Noch einer');
  });

  it('zählt „Nicht für mich“ nicht für „Genug für heute?“', () => {
    erstellen(viele(5));
    for (let i = 0; i < 3; i++) klicken(STAPEL_TEXTE.passtNicht);
    expect(el().querySelector('#stapel-genug-titel')).toBeNull();
    expect(zitat()).toBe('Aussage 3');
  });

  it('behält beim stillen Neuladen die Karte und den getippten Satz, auch wenn ein neuerer Einwurf kommt', () => {
    erstellen(viele(3));
    tippen('Erster Satz.');
    klicken(STAPEL_TEXTE.satzSpeichern);
    tippen('Halb get');
    const neuer = einwurf({ id: 'neu', content: 'Ganz neu', created_at: new Date(Date.UTC(2026, 11, 14)).toISOString() });
    fixture.componentRef.setInput('einwuerfe', [neuer, ...viele(3)]);
    fixture.detectChanges();
    expect(zitat()).toBe('Aussage 1');
    expect(el().querySelector<HTMLTextAreaElement>('#stapel-satz')!.value).toBe('Halb get');
    klicken(STAPEL_TEXTE.ueberspringen);
    expect(zitat()).toBe('Ganz neu');
  });

  it('lässt das Feld stehen, wenn jemand anderes inzwischen einen Satz gespeichert hat', () => {
    erstellen(viele(1));
    tippen('Mein Satz');
    const mitSatz = { ...viele(1)[0], status: 'in_progress' as const, drafts: [{ id: 's', user_id: null, sentence: 'Fremd', updated_at: '' }] };
    fixture.componentRef.setInput('einwuerfe', [mitSatz]);
    fixture.detectChanges();
    expect(el().querySelector('#stapel-satz')).toBeTruthy();
  });

  it('holt bei 403 wegen fehlender Einwilligung den Hinweis, bei anderem 403 einen Fehler', () => {
    erstellen(viele(1));
    const zustand = TestBed.inject(Art9EinwilligungZustand);
    spyOn(zustand, 'hinweisZeigen');
    einwurfService.satzSpeichern.and.returnValue(throwError(() => ({ status: 403, error: { detail: ART9_EINWILLIGUNG_FEHLT } })));
    tippen('Ein Satz.');
    klicken(STAPEL_TEXTE.satzSpeichern);
    expect(zustand.hinweisZeigen).toHaveBeenCalled();
    einwurfService.satzSpeichern.and.returnValue(throwError(() => ({ status: 403, error: { detail: 'etwas anderes' } })));
    klicken(STAPEL_TEXTE.satzSpeichern);
    expect(el().querySelector('[role=alert]')!.textContent).toContain(STAPEL_TEXTE.speichernFehler);
  });

  it('zeigt nach zwei übersprungenen fremden Karten mit Satz eine offene (Maintainer 13.12.2026)', () => {
    const satzKarte = (i: number): Einwurf =>
      einwurf({
        id: `s${i}`,
        content: `Mit Satz ${i}`,
        status: 'in_progress',
        drafts: [{ id: `d${i}`, user_id: null, sentence: `Satz ${i}`, updated_at: '' }],
        created_at: new Date(Date.UTC(2026, 11, 13) - i * 3_600_000).toISOString(),
      });
    erstellen([satzKarte(0), satzKarte(1), satzKarte(2), satzKarte(3), einwurf({ id: 'o', content: 'Offen' })]);
    expect(zitat()).toBe('Mit Satz 0');
    klicken(STAPEL_TEXTE.ueberspringen);
    expect(zitat()).toBe('Mit Satz 1');
    klicken(STAPEL_TEXTE.ueberspringen);
    expect(zitat()).toBe('Offen');
    klicken(STAPEL_TEXTE.passtNicht);
    expect(zitat()).toBe('Mit Satz 2');
    klicken(STAPEL_TEXTE.ueberspringen);
    expect(zitat()).toBe('Mit Satz 3');
  });

  it('zählt eine offene Karte mit, die beim Neuladen inzwischen einen Satz hat', () => {
    const satzKarte = (id: string, stunde: number, content = id): Einwurf =>
      einwurf({
        id,
        content,
        status: 'in_progress',
        drafts: [{ id: `d-${id}`, user_id: null, sentence: `Satz ${id}`, updated_at: '' }],
        created_at: new Date(Date.UTC(2026, 11, 13) - stunde * 3_600_000).toISOString(),
      });
    const offen = (id: string, stunde: number): Einwurf =>
      einwurf({ id, content: id, created_at: new Date(Date.UTC(2026, 11, 13) - stunde * 3_600_000).toISOString() });
    erstellen([satzKarte('S1', 0), satzKarte('S2', 1), satzKarte('S3', 2), offen('O1', 0), offen('O2', 1)]);
    klicken(STAPEL_TEXTE.ueberspringen);
    klicken(STAPEL_TEXTE.ueberspringen);
    expect(zitat()).toBe('O1');
    // stilles Neuladen: O1 hat inzwischen einen Satz von jemand anderem
    component.einwuerfe = [satzKarte('S1', 0), satzKarte('S2', 1), satzKarte('S3', 2), satzKarte('O1', 0), offen('O2', 1)];
    component.ngOnChanges();
    fixture.detectChanges();
    expect(zitat()).toBe('O1');
    // S1, S2 und O1 (jetzt mit Satz) waren drei in Folge: als Nächstes die offene
    klicken(STAPEL_TEXTE.ueberspringen);
    expect(zitat()).toBe('O2');
    klicken(STAPEL_TEXTE.ueberspringen);
    expect(zitat()).toBe('S3');
  });

  it('bietet bei einem Satz „Antwort schreiben“ in der gestrichelten Karte an und führt in die Destillier-Ansicht', () => {
    erstellen([einwurf({ id: 'satz', status: 'in_progress', drafts: [{ id: 's', user_id: null, sentence: 'Tempo 130 spart Sprit.', updated_at: '' }] })]);
    // Stufe 2: der Satz als volle Blase unter der kompakten Fund-Karte, die Antwort als gestrichelte Karte mit Knopf
    expect(el().querySelector('.stapel-fund .stapel-zettel + .stapel-blase')!.textContent).toContain('Tempo 130 spart Sprit.');
    expect(el().querySelector('app-fund-karte')!.classList).toContain('fund-karte--klein');
    expect(el().querySelector('.stapel-kartentuer .stapel-knopf')!.textContent).toContain(STAPEL_TEXTE.ausformulieren);
    // Ohne blasses Siegel in der Tuer: dessen Bedeutung war unklar
    expect(el().querySelector('.stapel-kartentuer img')).toBeNull();
    expect(el().querySelector('app-fund-karte article')!.getAttribute('aria-label')).toBe('Gold. Stufe 2 von 3: Satz. Als Nächstes: die Antwort.');
    expect(el().querySelector('#stapel-satz')).toBeNull();
    klicken(STAPEL_TEXTE.ausformulieren);
    expect(aktionen.ausfuehren).toHaveBeenCalledWith(jasmine.objectContaining({ id: 'satz' }), 'ausformulieren');
  });

  it('zeigt ohne Einwürfe den Anstoß zum Einwerfen', () => {
    erstellen([]);
    const einwerfen = jasmine.createSpy('einwerfen');
    component.einwerfen.subscribe(einwerfen);
    expect(el().querySelector('.stapel-leer')).toBeTruthy();
    el().querySelector<HTMLButtonElement>('.stapel-leer .stapel-knopf')!.click();
    expect(einwerfen).toHaveBeenCalled();
  });

  it('hat auf der Bühne den Rang „tun“: „Seit deinem letzten Besuch“ entfällt daneben', () => {
    erstellen(viele(1));
    const buehne = TestBed.inject(BuehneService);
    expect(buehne.frei('seit-letztem-besuch-meldung-1', 'eigenes')).toBeFalse();
    fixture.destroy();
    expect(buehne.frei('seit-letztem-besuch-meldung-1', 'eigenes')).toBeTrue();
  });

  it('meldet „Alle ansehen“', () => {
    erstellen(viele(1));
    const alle = jasmine.createSpy('alle');
    component.alleAnsehen.subscribe(alle);
    klicken(STAPEL_TEXTE.alleAnsehen);
    expect(alle).toHaveBeenCalled();
  });

  describe('Braunbrocken (Fundstück-Feature)', () => {
    const braun = (overrides: Partial<Einwurf> = {}): Einwurf => einwurf({ id: 'b', art: 'braun', content: 'Lol, alles Lüge', ...overrides });

    it('zeigt das Zitat erst nach „Zeigen“, dann die Wege statt des Satzfelds', () => {
      erstellen([braun()]);
      expect(el().querySelector('.stapel-zitat')).toBeNull();
      expect(el().querySelector('.band .wort')!.textContent).toBe('Jemand hat Mist gefunden');
      expect(el().querySelector('app-braunbrocken-wege')).toBeNull();
      expect(el().querySelector('#stapel-satz')).toBeNull();
      klicken('👁 Zeigen');
      expect(zitat()).toBe('Lol, alles Lüge');
      expect(einwurfService.wegeLaden).toHaveBeenCalledWith('b');
      expect(el().querySelector('.wege-gross')!.textContent).toContain('Ignorieren');
      expect(el().querySelector('.wege-vorschlag')!.textContent).toContain('Vorschlag');
    });

    it('Ignorieren: Haken, Satz, „Nächster Fund ›“ führt weiter und meldet die Änderung', () => {
      erstellen([braun(), einwurf({ id: 'g', content: 'Gold', created_at: '2026-12-12T10:00:00Z' })]);
      const geaendert = jasmine.createSpy('geaendert');
      component.geaendert.subscribe(geaendert);
      klicken('👁 Zeigen');
      klicken('🙈 Ignorieren');
      expect(einwurfService.wegWaehlen).toHaveBeenCalledWith('b', 'ignorieren', true);
      expect(el().querySelector('.wege-fertig')!.textContent).toContain('Trolle wachsen mit Aufmerksamkeit');
      expect(el().querySelector('.stapel-weglegen')).toBeNull();
      klicken('Nächster Fund');
      expect(zitat()).toBe('Gold');
      expect(geaendert).toHaveBeenCalled();
    });
  });
});
