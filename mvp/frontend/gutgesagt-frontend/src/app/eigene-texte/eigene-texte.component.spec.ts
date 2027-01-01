import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { KontoLoeschenService } from '../einwilligung/konto-loeschen.service';
import { Art9EinwilligungService, Art9EinwilligungStand } from '../services/art9-einwilligung.service';
import { EigeneTexteComponent, ERSTE_TEXTE } from './eigene-texte.component';
import { EigeneTexte, EigeneTexteService, EigenerText, TextArt } from './eigene-texte.service';
import { EIGENE_TEXTE, LOESCH_FASSUNG } from './eigene-texte.texte';

function text(id: string, art: TextArt = 'beitrag', mehr: Partial<EigenerText> = {}): EigenerText {
  return {
    art,
    id,
    typ: art === 'beitrag' ? 'commentary' : art,
    titel: `Titel ${id}`,
    felder: [{ name: 'Text', text: `Voller Wortlaut ${id}` }],
    angelegt_am: '2026-12-01T10:00:00Z',
    zustand: 'sichtbar',
    hinweis: null,
    bild_url: null,
    waehlbar: art !== 'einwurf' && art !== 'einreichung',
    bleibt_ohnehin: false,
    ...mehr,
  };
}

/** „Was soll ganz weg?“ (Glossar „Eigene Texte“). */
describe('EigeneTexteComponent', () => {
  let dienst: jasmine.SpyObj<EigeneTexteService>;
  let konto: jasmine.SpyObj<KontoLoeschenService>;
  let auth: jasmine.SpyObj<AuthService>;
  let einwilligung: jasmine.SpyObj<Art9EinwilligungService>;
  let navigieren: jasmine.Spy;
  let fixture: ComponentFixture<EigeneTexteComponent>;

  const el = () => fixture.nativeElement as HTMLElement;
  const knopf = (beschriftung: string) =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent!.trim().includes(beschriftung))!;
  const klick = (beschriftung: string) => {
    knopf(beschriftung).click();
    fixture.detectChanges();
  };
  const kasten = (testid: string) => el().querySelector<HTMLInputElement>(`[data-testid="${testid}"] input`)!;
  const bestaetigen = () => el().querySelector<HTMLButtonElement>('[data-testid="eigene-texte-bestaetigen"]')!;
  const haken = (n: number) => el().querySelectorAll<HTMLInputElement>('li input')[n];

  const widerrufen = { eingewilligt: false, widerrufen_am: '2026-12-20T10:00:00Z' };

  function starten(eintraege: EigenerText[], anlass = 'widerruf', stand: object = widerrufen) {
    einwilligung = jasmine.createSpyObj<Art9EinwilligungService>('Art9EinwilligungService', ['stand']);
    einwilligung.stand.and.returnValue(of(stand as Art9EinwilligungStand));
    navigieren = spyOn(Router.prototype, 'navigateByUrl').and.resolveTo(true);
    dienst = jasmine.createSpyObj<EigeneTexteService>('EigeneTexteService', ['liste', 'loeschen']);
    dienst.liste.and.returnValue(of<EigeneTexte>({ stand: 's1', eintraege }));
    dienst.loeschen.and.returnValue(of({ geloescht: 1, fehlgeschlagen: [], bestaetigt: true }));
    konto = jasmine.createSpyObj<KontoLoeschenService>('KontoLoeschenService', ['beantragen']);
    konto.beantragen.and.returnValue(of({ beantragt: true, beantragt_am: null, frist: null }));
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['logout']);
    TestBed.configureTestingModule({
      imports: [EigeneTexteComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ anlass }) } } },
        { provide: EigeneTexteService, useValue: dienst },
        { provide: KontoLoeschenService, useValue: konto },
        { provide: AuthService, useValue: auth },
        { provide: Art9EinwilligungService, useValue: einwilligung },
      ],
    });
    fixture = TestBed.createComponent(EigeneTexteComponent);
    fixture.detectChanges();
  }

  it('zeigt jeden Text mit vollem Wortlaut, nichts vorausgewählt, Einwürfe ohne Häkchen', () => {
    starten([text('a'), text('s', 'satz'), text('w', 'einwurf')]);

    for (const id of ['a', 's', 'w']) expect(el().textContent).toContain(`Voller Wortlaut ${id}`);
    const absaetze = Array.from(el().querySelectorAll('p')).map(p => p.textContent?.trim());
    for (const absatz of EIGENE_TEXTE.einleitungAbsaetze) expect(absaetze).toContain(absatz);
    expect(el().querySelectorAll('li input').length).toBe(2);
    expect(el().querySelectorAll('input:checked').length).toBe(0);
    expect(el().textContent).toContain('Wird in jedem Fall gelöscht');
  });

  it('die Absätze ergeben zusammen den Wortlaut der rechtlichen Einschätzung', () => {
    expect(EIGENE_TEXTE.einleitung).toBe(
      'Hier siehst du, was du geschrieben hast. Deine Einwürfe löschen wir in jedem Fall, samt der Sätze anderer daran. ' +
        'Von den Texten hier löschen wir ganz, was du anhakst. Der Rest bleibt ohne deinen Namen stehen. Ein Text kann ' +
        'trotzdem verraten, wer du bist, etwa durch Namen, ein Amt mit Ort, eigene Erlebnisse oder Kontaktdaten, und er ' +
        'kann zeigen, wie du politisch denkst. Nennt ein Text andere Menschen, hak ihn auch an. Du musst nicht wählen; ' +
        'dann sehen wir deine Texte selbst durch.',
    );
  });

  it('ohne eigenes Häkchen lässt sich der Rest nicht bestätigen', () => {
    starten([text('a'), text('b')]);
    haken(0).click();
    fixture.detectChanges();
    klick(EIGENE_TEXTE.auswahl);

    expect(el().textContent).toContain('1 Text ganz löschen');
    expect(el().textContent).toContain('1 Text ohne deinen Namen behalten');
    expect(el().textContent).toContain(EIGENE_TEXTE.zustimmung);
    expect(bestaetigen().disabled).toBeTrue();
    expect(kasten('eigene-texte-zustimmung').checked).toBeFalse();

    kasten('eigene-texte-zustimmung').click();
    fixture.detectChanges();
    bestaetigen().click();

    expect(dienst.loeschen).toHaveBeenCalledOnceWith({
      anlass: 'widerruf',
      stand: 's1',
      fassung: LOESCH_FASSUNG,
      auswahl: [{ art: 'beitrag', id: 'a' }],
      rest_bestaetigt: true,
    });
    expect(konto.beantragen).not.toHaveBeenCalled();
  });

  it('„Alle ganz löschen“: ein Klick zur Zusammenfassung, ohne Häkchen', () => {
    starten([text('a'), text('b', 'aussage')]);
    klick(EIGENE_TEXTE.alle);

    expect(el().querySelector('[data-testid="eigene-texte-zustimmung"]')).toBeNull();
    expect(bestaetigen().disabled).toBeFalse();
    bestaetigen().click();
    expect(dienst.loeschen.calls.mostRecent().args[0].auswahl.length).toBe(2);
    expect(dienst.loeschen.calls.mostRecent().args[0].rest_bestaetigt).toBeFalse();
  });

  it('„Alle auswählen“ wirkt nur auf den eigenen Abschnitt', () => {
    starten([text('a'), text('b'), text('s', 'satz')]);
    el().querySelector<HTMLInputElement>('.abschnitt mat-checkbox.alle input')!.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.zuLoeschen().map((t) => t.id)).toEqual(['a', 'b']);
  });

  it('bei vielen Texten: Zustimmung erst, wenn alle angezeigt wurden', () => {
    starten(Array.from({ length: ERSTE_TEXTE + 5 }, (_, i) => text(`t${i}`)));
    expect(el().querySelectorAll('li').length).toBe(ERSTE_TEXTE);
    klick(EIGENE_TEXTE.auswahl);

    expect(kasten('eigene-texte-zustimmung').disabled).toBeTrue();
    klick('Alle anzeigen');
    expect(el().querySelectorAll('[data-testid="eigener-text"]').length).toBe(ERSTE_TEXTE + 5);
    klick(EIGENE_TEXTE.auswahl);
    expect(kasten('eigene-texte-zustimmung').disabled).toBeFalse();
  });

  it('ohne Texte: sagt das und bestätigt ohne Häkchen', () => {
    starten([]);
    expect(el().textContent).toContain(EIGENE_TEXTE.leer);
    klick('Weiter');
    bestaetigen().click();

    expect(dienst.loeschen.calls.mostRecent().args[0].auswahl).toEqual([]);
  });

  it('Konto: erst löschen, dann Löschantrag und Abmeldung', () => {
    starten([text('a')], 'konto');
    klick(EIGENE_TEXTE.alle);
    expect(konto.beantragen).not.toHaveBeenCalled();
    bestaetigen().click();

    expect(konto.beantragen).toHaveBeenCalledOnceWith(false);
    expect(auth.logout).toHaveBeenCalled();
  });

  it('Konto, übersprungen: Antrag ohne Auswahl, nichts gelöscht', () => {
    starten([text('a')], 'konto');
    klick(EIGENE_TEXTE.ohneAuswahl);

    expect(dienst.loeschen).not.toHaveBeenCalled();
    expect(konto.beantragen).toHaveBeenCalledOnceWith(true);
  });

  it('Widerruf, übersprungen: zurück, nichts gelöscht', () => {
    starten([text('a')]);
    klick(EIGENE_TEXTE.ohneAuswahl);

    expect(navigieren).toHaveBeenCalledWith('/einwilligung');
    expect(dienst.loeschen).not.toHaveBeenCalled();
  });

  it('teilweise gescheitert: Meldung, Auswahl bleibt, kein Löschantrag', () => {
    starten([text('a'), text('b')], 'konto');
    dienst.loeschen.and.returnValue(
      of({ geloescht: 1, fehlgeschlagen: [{ art: 'beitrag' as TextArt, id: 'b' }], bestaetigt: false })
    );
    dienst.liste.and.returnValue(of({ stand: 's2', eintraege: [text('b')] }));
    klick(EIGENE_TEXTE.alle);
    bestaetigen().click();
    fixture.detectChanges();

    expect(el().querySelector('[role="alert"]')!.textContent).toContain('1 Text ließ sich nicht löschen');
    expect(fixture.componentInstance.zuLoeschen().map((t) => t.id)).toEqual(['b']);
    expect(konto.beantragen).not.toHaveBeenCalled();
  });

  it('Stand geändert: neu laden, Zustimmung ist weg', () => {
    starten([text('a'), text('b')]);
    dienst.loeschen.and.returnValue(
      throwError(() => ({ status: 409, error: { detail: 'eigene_inhalte_stand_geaendert' } }))
    );
    klick(EIGENE_TEXTE.auswahl);
    kasten('eigene-texte-zustimmung').click();
    fixture.detectChanges();
    bestaetigen().click();
    fixture.detectChanges();

    expect(el().querySelector('[role="alert"]')!.textContent).toContain('geändert');
    expect(dienst.liste).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.zugestimmt()).toBeFalse();
  });

  for (const [fall, stand] of [
    ['geltende Einwilligung', { eingewilligt: true, widerrufen_am: null }],
    ['neue Einwilligung nach dem Widerruf', { eingewilligt: true, widerrufen_am: '2026-12-20T10:00:00Z' }],
    ['nie widerrufen', { eingewilligt: false, widerrufen_am: null }],
  ] as const) {
    it(`ohne Widerruf und ohne Kontoweg (${fall}): zurück zur Einwilligung, nichts geladen`, () => {
      starten([text('a')], 'widerruf', stand);

      expect(navigieren).toHaveBeenCalledWith('/einwilligung', { replaceUrl: true });
      expect(dienst.liste).not.toHaveBeenCalled();
      expect(el().textContent).not.toContain('sieben Tagen');
    });
  }

  it('Kontoweg: auch mit geltender Einwilligung', () => {
    starten([text('a')], 'konto', { eingewilligt: true, widerrufen_am: null });

    expect(einwilligung.stand).not.toHaveBeenCalled();
    expect(dienst.liste).toHaveBeenCalled();
  });

  it('Liste nicht ladbar: keine Bestätigung möglich', () => {
    starten([]);
    dienst.liste.and.returnValue(throwError(() => new Error('weg')));
    fixture.componentInstance.laden();
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="eigene-texte-bestaetigen"]')).toBeNull();
    expect(knopf('Noch einmal laden')).toBeDefined();
  });
});
