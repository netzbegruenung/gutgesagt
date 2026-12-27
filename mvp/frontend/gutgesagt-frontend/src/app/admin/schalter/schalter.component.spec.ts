import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { SchalterComponent } from './schalter.component';
import { SaisonsComponent } from '../saisons/saisons.component';
import { Einstellung, Schalter } from '../../services/moderation.service';
import { UEBUNG_WUENSCHE_ADMIN_URL } from '../../services/uebung-wunsch.service';
import { environment } from '../../../environments/environment';

const URL = `${environment.baseUrl}/api/v1/moderation/schalter`;

function schalter(teil: Partial<Schalter> & { name: string }): Schalter {
  return {
    erklaerung: 'Was er tut.',
    umgebungsvariable: 'SEMANTIC_SEARCH_X_AKTIV',
    obergrenze: true,
    admin_wert: false,
    wirksam: false,
    dsfa_hinweis: null,
    gruppe: 'beitraege',
    wartet_auf_recht: false,
    titel: teil.name,
    einzeln: false,
    paket: false,
    voraussetzung: null,
    ...teil,
  };
}

/** Die Saisons haben eine eigene Spec; hier ohne eigene Abrufe. */
@Component({ selector: 'app-saisons', standalone: true, template: '<p data-testid="saisons-stub"></p>' })
class SaisonsStubComponent {}

const DSFA = 'Vor dem Einschalten auf Prod: DSFA beschlossen (docs/DSFA.md Abschnitt 7)';

const SAISON: Einstellung = {
  name: 'aktuelle_saison',
  erklaerung: 'Saison der Teams, die am Namen erscheinen.',
  wert: '2026',
  standard: '2026',
  max_laenge: 20,
};

const BDK_ENDE: Einstellung = {
  name: 'team_live_bis',
  erklaerung: 'Letzter Veranstaltungstag.',
  wert: '2026-12-06',
  standard: '2026-12-06',
  max_laenge: 10,
};

/** Ein Ausschnitt wie vom Server (schalter_service.GRUPPEN, Reihenfolge des Servers). */
const BESTAND: Schalter[] = [
  schalter({ name: 'teams', gruppe: 'teams', titel: 'Teams über Einladungen', paket: true }),
  schalter({ name: 'team_quests', gruppe: 'teams', titel: 'Team-Quests', voraussetzung: 'teams' }),
  schalter({ name: 'spielgefuehl_buehne', gruppe: 'spielen', titel: 'Punkte und Rangliste', paket: true, admin_wert: true, wirksam: true }),
  schalter({ name: 'haeppchen', gruppe: 'spielen', titel: 'Kontern-Häppchen der Woche', admin_wert: true, wirksam: true }),
  schalter({ name: 'haeppchen_punkte', gruppe: 'spielen', titel: 'Punkte fürs Häppchen', einzeln: true }),
  schalter({ name: 'merkliste', gruppe: 'beitraege', titel: 'Merkliste', obergrenze: false }),
  schalter({ name: 'aufrufe_zaehlen', gruppe: 'zaehlen', titel: 'Aufrufe pro Tag' }),
  schalter({ name: 'update_mail', gruppe: 'zaehlen', titel: 'Update-Mail (Neuigkeiten per Mail)', einzeln: true, obergrenze: false, wartet_auf_recht: true, dsfa_hinweis: DSFA }),
];

describe('SchalterComponent', () => {
  let fixture: ComponentFixture<SchalterComponent>;
  let http: HttpTestingController;
  let dialog: jasmine.SpyObj<MatDialog>;

  beforeEach(async () => {
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    await TestBed.configureTestingModule({
      imports: [SchalterComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    })
      .overrideComponent(SchalterComponent, {
        remove: { imports: [SaisonsComponent] },
        add: { imports: [SaisonsStubComponent] },
      })
      .overrideProvider(MatDialog, { useValue: dialog })
      .compileComponents();

    fixture = TestBed.createComponent(SchalterComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  const seite = () => fixture.nativeElement as HTMLElement;

  function laden(liste: Schalter[] = BESTAND, einstellungen: Einstellung[] = [SAISON, BDK_ENDE]): void {
    http.expectOne(URL).flush({ schalter: liste, einstellungen });
    fixture.detectChanges();
  }

  function bereich(titel: string): HTMLElement {
    const alle = Array.from(seite().querySelectorAll<HTMLElement>('[data-testid="bereich"], [data-testid="bereich-zugeklappt"]'));
    const b = alle.find((x) => (x.querySelector('.bereich-titel') ?? x.querySelector('summary > span'))?.textContent?.trim() === titel);
    if (!b) {
      throw new Error(`Bereich ${titel} fehlt`);
    }
    return b;
  }

  function zeile(name: string): HTMLElement {
    const z = Array.from(seite().querySelectorAll<HTMLElement>('[data-testid="schalter"]')).find(
      (x) => x.querySelector('h5')?.textContent?.trim() === name,
    );
    if (!z) {
      throw new Error(`Zeile ${name} fehlt`);
    }
    return z;
  }

  const stufen = (el: HTMLElement) => el.querySelector('[data-testid="stufen"]') as HTMLElement;
  const stufe = (el: HTMLElement, st: string) =>
    el.querySelector(`[data-testid="stufe-${st}"] button`) as HTMLButtonElement;
  const gewaehlt = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('mat-button-toggle'))
      .filter((t) => t.classList.contains('mat-button-toggle-checked'))
      .map((t) => t.getAttribute('data-testid'));
  const an = (b: HTMLElement) => b.querySelector('[data-testid="bereich-an"]') as HTMLButtonElement;
  const aus = (b: HTMLElement) => b.querySelector('[data-testid="bereich-aus"]') as HTMLButtonElement;

  it('am Handy sind alle vier Stufen ganz zu sehen und groß genug zum Tippen', () => {
    seite().style.cssText = 'display: block; width: 320px';
    laden([schalter({ name: 'uebung_einreichen', gruppe: 'spielen', titel: 'Übungen einreichen', einzeln: true, gestaffelt: true })]);
    const z = zeile('Übungen einreichen');
    const rand = z.getBoundingClientRect();
    const knoepfe = ['aus', 'intern', 'haelfte', 'an'].map((st) => stufe(z, st).getBoundingClientRect());
    for (const k of knoepfe) {
      expect(k.left).toBeGreaterThanOrEqual(rand.left);
      expect(k.right).toBeLessThanOrEqual(rand.right);
      expect(k.width).toBeGreaterThanOrEqual(44);
      expect(k.height).toBeGreaterThanOrEqual(44);
    }
    // Die vier bleiben eine Zeile
    expect(new Set(knoepfe.map((k) => k.top)).size).toBe(1);
  });

  it('„Das will ich“: alle Stimmen löschen bei „Übungen einreichen“, erst nach Rückfrage', () => {
    laden([...BESTAND, schalter({ name: 'uebung_einreichen', gruppe: 'spielen', titel: 'Übungen einreichen', einzeln: true })]);
    expect(seite().querySelectorAll('[data-testid="stimmen-loeschen"]').length).toBe(1);
    const knopf = zeile('Übungen einreichen').querySelector<HTMLButtonElement>('[data-testid="stimmen-loeschen"]')!;
    const antwort = (ja: boolean) =>
      dialog.open.and.returnValue({ afterClosed: () => of(ja) } as unknown as MatDialogRef<unknown>);

    antwort(false);
    knopf.click();
    http.expectNone(UEBUNG_WUENSCHE_ADMIN_URL);

    antwort(true);
    knopf.click();
    http.expectOne({ method: 'DELETE', url: UEBUNG_WUENSCHE_ADMIN_URL }).flush({ geloescht: 12 });
    expect(document.body.textContent).toContain('12 Stimmen gelöscht.');
  });

  it('trennt Instanz-Optionen und Release-Schalter mit Überschrift und einem Satz', () => {
    laden([
      schalter({ name: 'blockieren', titel: 'Personen blockieren', zweck: 'option' }),
      schalter({ name: 'formular_reiter', titel: 'Reiter im Beitragsformular', zweck: 'release', einzeln: true }),
    ], []);
    const abschnitt = (zweck: string) => seite().querySelector(`[data-testid="abschnitt-${zweck}"]`) as HTMLElement;
    expect(Array.from(seite().querySelectorAll('.abschnitt > h3')).map((h) => h.textContent!.trim())).toEqual([
      'Optionen dieser Instanz',
      'Neue Funktionen einführen',
    ]);
    expect(abschnitt('option').querySelector('.abschnitt-text')!.textContent).toContain('Diese Schalter bleiben.');
    expect(abschnitt('release').querySelector('.abschnitt-text')!.textContent).toContain('Später fallen sie weg.');
    expect(abschnitt('option').textContent).toContain('Personen blockieren');
    expect(abschnitt('option').textContent).not.toContain('Reiter im Beitragsformular');
    expect(abschnitt('release').textContent).toContain('Reiter im Beitragsformular');
    // Derselbe Bereich steht in beiden Abschnitten, die Kennungen bleiben eindeutig
    const ids = Array.from(seite().querySelectorAll('[id]')).map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('zeigt je Bereich eine Karte in der Reihenfolge des Servers', () => {
    laden();
    const titel = Array.from(seite().querySelectorAll('[data-testid="bereich"] .bereich-titel')).map((h) => h.textContent!.trim());
    expect(titel).toEqual(['Teams', 'Spielen', 'Beiträge und Startseite', 'Zählen und Mail']);
  });

  it('klappt die Veranstaltung (BDK) mit ihren Tagen ganz zu, ohne Schalter (Team live ist Basis)', () => {
    laden();
    const bdk = seite().querySelector('[data-testid="bereich-zugeklappt"]') as HTMLDetailsElement;
    expect(bdk.open).toBeFalse();
    expect(bdk.querySelector('summary')!.textContent).toContain('Veranstaltung (BDK)');
    expect(bdk.querySelector('[data-testid="bereich-einstellungen"]')!.textContent).toContain(
      'Team live zur vollen Stunde bis (Veranstaltung)',
    );
  });

  it('zeigt eigene Schalter immer, die übrigen zum Aufklappen', () => {
    laden();
    const spielen = bereich('Spielen');
    const einzeln = spielen.querySelector('[data-testid="einzeln"]') as HTMLElement;
    expect(einzeln.textContent).toContain('Punkte fürs Häppchen');
    expect(einzeln.textContent).not.toContain('Kontern-Häppchen der Woche');
    const liste = spielen.querySelector('[data-testid="bereich-schalter-liste"]') as HTMLDetailsElement;
    expect(liste.open).toBeFalse();
    expect(liste.querySelector('summary')!.textContent).toContain('Einzeln ansehen (2)');
    expect(liste.textContent).toContain('Kontern-Häppchen der Woche');
  });

  it('nennt den Stand des Bereichs neben „Alle an“ und „Alle aus“', () => {
    laden();
    const stand = (t: string) => bereich(t).querySelector('[data-testid="bereich-zaehler"]')!.textContent!.trim();
    expect(stand('Teams')).toBe('alle aus');
    expect(stand('Spielen')).toBe('alle an');
    const gruppe = bereich('Teams').querySelector('[data-testid="bereich-schalter"]') as HTMLElement;
    expect(gruppe.getAttribute('role')).toBe('group');
    expect(gruppe.getAttribute('aria-labelledby')).toBe('bereich-teams bereich-stand-teams');
    expect(an(bereich('Spielen')).disabled).toBeTrue();
    expect(aus(bereich('Teams')).disabled).toBeTrue();
  });

  it('zeigt „n von m an“, wenn nur ein Teil an ist', () => {
    laden([
      schalter({ name: 'teams', gruppe: 'teams', admin_wert: true, wirksam: true }),
      schalter({ name: 'team_quests', gruppe: 'teams' }),
    ]);
    expect(bereich('Teams').querySelector('[data-testid="bereich-zaehler"]')!.textContent!.trim()).toBe('1 von 2 an');
  });

  it('sperrt „Alle an“, wenn der Server keinen weiteren erlaubt', () => {
    laden();
    // Beiträge: nur die Merkliste, ohne Obergrenze
    expect(an(bereich('Beiträge und Startseite')).disabled).toBeTrue();
    expect(an(bereich('Teams')).disabled).toBeFalse();
  });

  it('„Alle aus“ geht, wenn einer an ist und der Rest keine Obergrenze hat', () => {
    laden([
      schalter({ name: 'teams', gruppe: 'teams', admin_wert: true, wirksam: true }),
      schalter({ name: 'team_quests', gruppe: 'teams', obergrenze: false }),
    ]);
    expect(an(bereich('Teams')).disabled).toBeTrue();
    expect(aus(bereich('Teams')).disabled).toBeFalse();
    aus(bereich('Teams')).click();
    http.expectOne(`${URL}/bereich/teams`).flush({ schalter: BESTAND, einstellungen: [] });
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('ohne Schalter für den Bereichsschalter kein Bereichsschalter', () => {
    laden([schalter({ name: 'update_mail', gruppe: 'zaehlen', einzeln: true })]);
    expect(bereich('Zählen und Mail').querySelector('[data-testid="bereich-schalter"]')).toBeNull();
  });

  it('„Alle an“ bei allem aus: ohne Rückfrage, ein Aufruf, Meldung mit Anzahl', () => {
    laden();
    an(bereich('Teams')).click();
    fixture.detectChanges();
    expect(dialog.open).not.toHaveBeenCalled();
    const anfrage = http.expectOne(`${URL}/bereich/teams`);
    expect(anfrage.request.method).toBe('PUT');
    expect(anfrage.request.body).toEqual({ an: true });
    anfrage.flush({
      schalter: BESTAND.map((s) => (s.gruppe === 'teams' ? { ...s, admin_wert: true, wirksam: true } : s)),
      einstellungen: [SAISON, BDK_ENDE],
    });
    fixture.detectChanges();
    expect(bereich('Teams').querySelector('[data-testid="bereich-zaehler"]')!.textContent!.trim()).toBe('alle an');
    expect(document.body.textContent).toContain('Teams: 2 Schalter eingeschaltet.');
  });

  describe('„Alle an“, wenn der Bereich teils an ist (Sebastian 09.12.2026)', () => {
    const TEILS: Schalter[] = [
      schalter({ name: 'satz_feed', titel: 'Sätze auf der Startseite', admin_wert: true, wirksam: true }),
      schalter({ name: 'probiermodus', titel: 'Probiermodus „Ausprobieren“' }),
      schalter({ name: 'merkliste', titel: 'Merkliste' }),
      schalter({ name: 'anregungen', titel: 'Anregungen', obergrenze: false }),
    ];

    it('fragt nach und nennt nur die Schalter, die angehen', () => {
      laden(TEILS);
      dialog.open.and.returnValue({ afterClosed: () => of(false) } as unknown as MatDialogRef<unknown>);
      an(bereich('Beiträge und Startseite')).click();

      const daten = dialog.open.calls.mostRecent().args[1]!.data as { titel: string; text: string; ja: string; nein: string };
      expect(daten.titel).toBe('Beiträge und Startseite: alle an?');
      expect(daten.text).toBe('Dadurch gehen an: Probiermodus „Ausprobieren“, Merkliste.');
      expect(daten.ja).toBe('Einschalten');
      expect(daten.nein).toBe('Abbrechen');
    });

    it('Abbrechen setzt nichts', () => {
      laden(TEILS);
      dialog.open.and.returnValue({ afterClosed: () => of(false) } as unknown as MatDialogRef<unknown>);
      an(bereich('Beiträge und Startseite')).click();
      http.expectNone(`${URL}/bereich/beitraege`);
    });

    it('Bestätigen schaltet den Bereich ein', () => {
      laden(TEILS);
      dialog.open.and.returnValue({ afterClosed: () => of(true) } as unknown as MatDialogRef<unknown>);
      an(bereich('Beiträge und Startseite')).click();
      const anfrage = http.expectOne(`${URL}/bereich/beitraege`);
      expect(anfrage.request.body).toEqual({ an: true });
      anfrage.flush({ schalter: TEILS, einstellungen: [] });
    });
  });

  it('holt nach einem Fehler gleich den Stand, der Server kann teilweise gesetzt haben', () => {
    laden();
    an(bereich('Teams')).click();
    http.expectOne(`${URL}/bereich/teams`).flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(document.body.textContent).toContain('Bereich nicht gesetzt');
    http.expectOne(URL).flush({
      schalter: BESTAND.map((s) => (s.name === 'teams' ? { ...s, admin_wert: true } : s)),
      einstellungen: [],
    });
    fixture.detectChanges();
    expect(bereich('Teams').querySelector('[data-testid="bereich-zaehler"]')!.textContent!.trim()).toBe('1 von 2 an');
  });

  it('nennt im zugeklappten Bereich den Titel nur einmal', () => {
    laden();
    const bdk = seite().querySelector('[data-testid="bereich-zugeklappt"]') as HTMLElement;
    expect(bdk.querySelectorAll('.bereich-titel').length).toBe(0);
    expect(bdk.textContent!.match(/Veranstaltung \(BDK\)/g)!.length).toBe(1);
  });

  it('zeigt je Schalter Name, Erklärung, Obergrenze und den Hinweis', () => {
    laden();
    const mail = zeile('Update-Mail (Neuigkeiten per Mail)');
    expect(mail.querySelector('[data-testid="status"]')!.textContent).toContain('wartet auf Recht');
    expect(mail.textContent).toContain('Server erlaubt: nein');
    expect(mail.querySelector('[data-testid="dsfa-hinweis"]')!.textContent).toContain('DSFA beschlossen');
    expect(mail.querySelector('[data-testid="eigener-schalter"]')).not.toBeNull();
    // Ohne Obergrenze geht nur „aus“
    expect(stufe(mail, 'an').disabled).toBeTrue();
    expect(stufe(mail, 'aus').disabled).toBeFalse();
    expect(zeile('Merkliste').querySelector('[data-testid="gesperrt"]')).not.toBeNull();
    expect(zeile('Merkliste').querySelector('[data-testid="eigener-schalter"]')).toBeNull();
  });

  it('zeigt einen Schalter ohne Titel vom Server mit seinem technischen Namen', () => {
    laden([schalter({ name: 'alt', titel: undefined, gruppe: '' })]);
    expect(zeile('alt')).toBeTruthy();
    expect(bereich('weitere')).toBeTruthy();
  });

  it('klappt Details auf und nennt den Zustand', () => {
    laden();
    const z = zeile('Punkte fürs Häppchen');
    const auf = z.querySelector('[data-testid="aufklappen"]') as HTMLButtonElement;
    expect(auf.getAttribute('aria-expanded')).toBe('false');
    auf.click();
    fixture.detectChanges();
    expect(auf.getAttribute('aria-expanded')).toBe('true');
    expect((z.querySelector('[data-testid="details"]') as HTMLElement).hidden).toBeFalse();
    expect((z.querySelector('[data-testid="zustand"]') as HTMLElement).textContent!.trim()).toBe('Admin: aus · wirksam: aus');
  });

  it('erklärt, warum ein eingeschalteter Admin-Wert nicht wirkt', () => {
    laden([
      schalter({ name: 'teams', gruppe: 'teams', titel: 'Teams über Einladungen', paket: true }),
      schalter({ name: 'team_quests', gruppe: 'teams', titel: 'Team-Quests', admin_wert: true, voraussetzung: 'teams' }),
      schalter({ name: 'merkliste', titel: 'Merkliste', obergrenze: false, admin_wert: true }),
    ]);
    const zustand = (n: string) => (zeile(n).querySelector('[data-testid="zustand"]') as HTMLElement);
    expect(zustand('Team-Quests').hidden).toBeFalse();
    expect(zustand('Team-Quests').textContent!.trim()).toBe('Admin: an · wirksam: aus, weil Teams über Einladungen aus');
    expect(zustand('Merkliste').textContent!.trim()).toBe('Admin: an · wirksam: aus (Server erlaubt nicht)');
    expect(zeile('Team-Quests').querySelector('[data-testid="kopplung"]')!.textContent).toContain(
      'Wirkt nur zusammen mit: Teams über Einladungen.',
    );
  });

  it('nennt dem Screenreader den Schalter und beschreibt den Zustand', () => {
    laden();
    const z = zeile('Kontern-Häppchen der Woche');
    const gruppe = stufen(z);
    expect(gruppe.getAttribute('aria-label')).toBe('Kontern-Häppchen der Woche, Stufe');
    const zustand = z.querySelector('[data-testid="zustand"]') as HTMLElement;
    expect(gruppe.getAttribute('aria-describedby')!.split(' ')).toContain(zustand.id);
  });

  it('setzt einen einzelnen Schalter und nimmt ihn bei 409 zurück', () => {
    laden();
    stufe(zeile('Aufrufe pro Tag'), 'an').click();
    fixture.detectChanges();
    const anfrage = http.expectOne(`${URL}/aufrufe_zaehlen`);
    expect(anfrage.request.body).toEqual({ an: true });
    anfrage.flush({ detail: 'Der Server erlaubt diesen Schalter nicht.' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(gewaehlt(zeile('Aufrufe pro Tag'))).toEqual(['stufe-aus']);
    expect(document.body.textContent).toContain('Der Server erlaubt diesen Schalter nicht.');
  });

  describe('Stufen (Anteils-Schalter)', () => {
    const GESTAFFELT = [
      schalter({ name: 'blockieren', titel: 'Personen blockieren', gestaffelt: true, stufe: 'aus' }),
      schalter({ name: 'team_duelle', gruppe: 'teams', titel: 'Duell der Woche', gestaffelt: false, stufe: 'aus', einzeln: true }),
      schalter({ name: 'spickzettel_konto', gruppe: 'spielen', titel: 'Spickzettel im Konto', gestaffelt: true, stufe: 'haelfte', einzeln: true }),
    ];

    it('zeigt vier Stufen, nicht gestaffelte nur aus und an', () => {
      laden(GESTAFFELT);
      const texte = (n: string) =>
        Array.from(zeile(n).querySelectorAll('mat-button-toggle')).map((t) => t.textContent!.trim());
      expect(texte('Personen blockieren')).toEqual(['aus', 'intern', '50/50', 'an']);
      expect(texte('Duell der Woche')).toEqual(['aus', 'an']);
      expect(gewaehlt(zeile('Spickzettel im Konto'))).toEqual(['stufe-haelfte']);
    });

    it('nennt Stufe und Wirkung in Pille und Zustandszeile, auch zugeklappt', () => {
      laden(GESTAFFELT);
      const z = zeile('Spickzettel im Konto');
      expect(z.querySelector('[data-testid="status"]')!.textContent!.trim()).toBe('50/50');
      const zustand = z.querySelector('[data-testid="zustand"]') as HTMLElement;
      expect(zustand.hidden).toBeFalse();
      expect(zustand.textContent).toContain('Stufe: 50/50');
      expect(zustand.textContent).toContain('Abgemeldete sehen den alten Stand');
    });

    it('setzt intern über PUT …/stufe', () => {
      laden(GESTAFFELT);
      stufe(zeile('Personen blockieren'), 'intern').click();
      fixture.detectChanges();
      const anfrage = http.expectOne(`${URL}/blockieren/stufe`);
      expect(anfrage.request.method).toBe('PUT');
      expect(anfrage.request.body).toEqual({ stufe: 'intern' });
      anfrage.flush({ schalter: [{ ...GESTAFFELT[0], stufe: 'intern' }, GESTAFFELT[1], GESTAFFELT[2]] });
      fixture.detectChanges();

      expect(gewaehlt(zeile('Personen blockieren'))).toEqual(['stufe-intern']);
      expect(zeile('Personen blockieren').querySelector('[data-testid="status"]')!.textContent!.trim()).toBe('intern');
    });

    it('ohne Obergrenze geht nur „aus“', () => {
      laden([schalter({ name: 'blockieren', titel: 'Personen blockieren', gestaffelt: true, stufe: 'aus', obergrenze: false })]);
      const z = zeile('Personen blockieren');
      expect(stufe(z, 'aus').disabled).toBeFalse();
      expect(stufe(z, 'intern').disabled).toBeTrue();
      expect(stufe(z, 'haelfte').disabled).toBeTrue();
      expect(stufe(z, 'an').disabled).toBeTrue();
    });

    it('„Alle aus“ geht auch, wenn ein Schalter nur auf intern steht, und fragt dann nach', () => {
      laden([schalter({ name: 'blockieren', titel: 'Personen blockieren', gestaffelt: true, stufe: 'intern' })]);
      const b = bereich('Beiträge und Startseite');
      expect(b.querySelector('[data-testid="bereich-zaehler"]')!.textContent).toContain('1 auf intern oder 50/50');
      dialog.open.and.returnValue({ afterClosed: () => of(false) } as unknown as MatDialogRef<unknown>);
      aus(b).click();
      expect(dialog.open).toHaveBeenCalled();
      const daten = dialog.open.calls.mostRecent().args[1]!.data as { text: string };
      expect(daten.text).toContain('Personen blockieren');
    });
  });

  describe('intern-Liste', () => {
    function mitListe(intern: { kennung: string; anzeigename?: string | null }[]): void {
      http.expectOne(URL).flush({
        schalter: BESTAND,
        einstellungen: [],
        intern: intern.map((e) => ({ ...e, eingetragen_am: '2026-12-19T10:00:00Z' })),
      });
      fixture.detectChanges();
    }
    const karte = () => seite().querySelector('[data-testid="intern"]') as HTMLElement;

    it('zeigt Einträge mit Anzeigenamen und Kennung, sonst die kurze Kennung', () => {
      mitListe([
        { kennung: 'konto-1', anzeigename: 'Test A.' },
        { kennung: 'f3a9c1d2-7b4e-4c55-9a10-2e8d6b0c7f11', anzeigename: null },
      ]);
      const eintraege = Array.from(karte().querySelectorAll('[data-testid="intern-eintrag"]')).map((e) => e.textContent!);
      expect(eintraege[0]).toContain('Test A.');
      expect(eintraege[0]).toContain('konto-1');
      expect(eintraege[1]).toMatch(/Person [0-9a-f]{8}/);
      expect(karte().textContent).toContain('Admins sind immer intern');
    });

    it('trägt eine Kennung ein und leert das Feld', () => {
      mitListe([]);
      const knopf = karte().querySelector('[data-testid="intern-eintragen"]') as HTMLButtonElement;
      expect(knopf.disabled).toBeTrue();
      // Wie eine Eingabe (die Nachlade-Takte halten die Zone wach, whenStable kaeme nie)
      fixture.componentInstance.neueKennung = ' konto-2 ';
      fixture.detectChanges();
      expect(knopf.disabled).toBeFalse();
      knopf.click();
      fixture.detectChanges();

      const anfrage = http.expectOne(`${URL}/intern`);
      expect(anfrage.request.method).toBe('POST');
      expect(anfrage.request.body).toEqual({ kennung: 'konto-2' });
      anfrage.flush({ schalter: BESTAND, intern: [{ kennung: 'konto-2', eingetragen_am: '2026-12-19T10:00:00Z' }] });
      fixture.detectChanges();

      expect(fixture.componentInstance.neueKennung).toBe('');
      expect(karte().querySelectorAll('[data-testid="intern-eintrag"]').length).toBe(1);
    });

    it('trägt aus', () => {
      mitListe([{ kennung: 'konto-1', anzeigename: 'Test A.' }]);
      (karte().querySelector('[data-testid="intern-austragen"]') as HTMLButtonElement).click();
      const anfrage = http.expectOne(`${URL}/intern/konto-1`);
      expect(anfrage.request.method).toBe('DELETE');
      anfrage.flush({ schalter: BESTAND, intern: [] });
      fixture.detectChanges();

      expect(karte().querySelectorAll('[data-testid="intern-eintrag"]').length).toBe(0);
    });

    it('sagt, dass nur mit Zustimmung eingetragen wird', () => {
      mitListe([]);
      expect(karte().querySelector('[data-testid="intern-zustimmung"]')!.textContent).toContain('Nur mit Zustimmung der Person');
    });
  });

  describe('Widerspruchsliste (Art. 21)', () => {
    const karte = () => seite().querySelector('[data-testid="widerspruch"]') as HTMLElement;

    it('zeigt Einträge mit dem Tag des Eingangs', () => {
      http.expectOne(URL).flush({
        schalter: BESTAND,
        einstellungen: [],
        widerspruch: [{ kennung: 'konto-9', anzeigename: 'Test W.', eingegangen_am: '2026-12-18' }],
      });
      fixture.detectChanges();
      const eintrag = karte().querySelector('[data-testid="widerspruch-eintrag"]')!.textContent!;
      expect(eintrag).toContain('Test W.');
      expect(eintrag).toContain('18.12.2026');
      expect(karte().textContent).toContain('bisherigen Stand');
    });

    it('trägt mit Tag ein, ohne Tag ohne Feld, und trägt aus', () => {
      http.expectOne(URL).flush({ schalter: BESTAND, einstellungen: [] });
      fixture.detectChanges();
      const knopf = karte().querySelector('[data-testid="widerspruch-eintragen"]') as HTMLButtonElement;
      expect(knopf.disabled).toBeTrue();

      fixture.componentInstance.widerspruchKennung = ' konto-9 ';
      fixture.componentInstance.widerspruchTag = '2026-12-18';
      fixture.detectChanges();
      knopf.click();
      let anfrage = http.expectOne(`${URL}/widerspruch`);
      expect(anfrage.request.method).toBe('POST');
      expect(anfrage.request.body).toEqual({ kennung: 'konto-9', eingegangen_am: '2026-12-18' });
      anfrage.flush({ schalter: BESTAND, widerspruch: [{ kennung: 'konto-9', eingegangen_am: '2026-12-18' }] });
      fixture.detectChanges();
      expect(fixture.componentInstance.widerspruchKennung).toBe('');
      expect(fixture.componentInstance.widerspruchTag).toBe('');

      fixture.componentInstance.widerspruchKennung = 'konto-8';
      fixture.detectChanges();
      knopf.click();
      anfrage = http.expectOne(`${URL}/widerspruch`);
      expect(anfrage.request.body).toEqual({ kennung: 'konto-8' });
      anfrage.flush({ schalter: BESTAND, widerspruch: [{ kennung: 'konto-9', eingegangen_am: '2026-12-18' }] });
      fixture.detectChanges();

      (karte().querySelector('[data-testid="widerspruch-austragen"]') as HTMLButtonElement).click();
      anfrage = http.expectOne(`${URL}/widerspruch/konto-9`);
      expect(anfrage.request.method).toBe('DELETE');
      anfrage.flush({ schalter: BESTAND, widerspruch: [] });
      fixture.detectChanges();
      expect(karte().querySelectorAll('[data-testid="widerspruch-eintrag"]').length).toBe(0);
    });
  });

  it('behält aufgeklappte Bereichslisten beim Nachladen', () => {
    laden();
    const liste = () => bereich('Teams').querySelector('[data-testid="bereich-schalter-liste"]') as HTMLDetailsElement;
    liste().open = true;
    liste().dispatchEvent(new Event('toggle'));
    (fixture.componentInstance as unknown as { uebernehmen(d: unknown): void }).uebernehmen({
      schalter: BESTAND,
      einstellungen: [SAISON],
    });
    fixture.detectChanges();
    expect(liste().open).toBeTrue();
  });

  describe('Reiter Saisons', () => {
    const reiter = () => Array.from(seite().querySelectorAll<HTMLButtonElement>('[data-testid="reiter"]'));

    it('zeigt erst die Schalter, dann auf Klick die Saisons mit dem Rückfall-Saisonnamen', () => {
      laden();
      expect(reiter().map((r) => r.getAttribute('aria-selected'))).toEqual(['true', 'false']);
      expect(seite().querySelector('[data-testid="saisons-stub"]')).toBeNull();
      // Der Rückfall-Saisonname steht nicht bei den Schaltern
      expect(seite().querySelector('#tafel-schalter')!.textContent).not.toContain('Rückfall-Saisonname');

      reiter()[1].click();
      fixture.detectChanges();

      expect(reiter().map((r) => r.getAttribute('aria-selected'))).toEqual(['false', 'true']);
      expect((seite().querySelector('#tafel-schalter') as HTMLElement).hidden).toBeTrue();
      expect(seite().querySelector('[data-testid="saisons-stub"]')).not.toBeNull();
      expect(seite().querySelector('#tafel-saisons')!.textContent).toContain('Rückfall-Saisonname (nur ohne laufende Saison)');
    });

    it('wechselt mit den Pfeiltasten', () => {
      laden();
      reiter()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
      fixture.detectChanges();
      expect(fixture.componentInstance.reiter).toBe('saisons');
      expect(document.activeElement).toBe(reiter()[1]);
      expect(reiter()[1].getAttribute('tabindex')).toBe('0');
      expect(reiter()[0].getAttribute('tabindex')).toBe('-1');
    });

    it('Ende und Pos1 springen zum letzten und ersten Reiter', () => {
      laden();
      reiter()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
      fixture.detectChanges();
      expect(fixture.componentInstance.reiter).toBe('saisons');
      reiter()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }));
      fixture.detectChanges();
      expect(fixture.componentInstance.reiter).toBe('schalter');
      expect(document.activeElement).toBe(reiter()[0]);
    });
  });

  describe('Einstellungen', () => {
    function saisonFeld(): HTMLElement {
      fixture.componentInstance.reiter = 'saisons';
      fixture.detectChanges();
      return seite().querySelector('#tafel-saisons [data-testid="einstellung"]') as HTMLElement;
    }

    it('klappt den Rückfall-Saisonnamen zu, solange eine Saison läuft (Rundgang 2)', () => {
      laden(BESTAND, [{ ...SAISON, hinweis: 'Gilt gerade nicht: …', ersetzt: true }]);
      const zu = saisonFeld().querySelector('[data-testid="einstellung-zugeklappt"]') as HTMLDetailsElement;
      expect(zu.open).toBeFalse();
      expect(saisonFeld().querySelector('[data-testid="einstellung-hinweis"]')!.closest('details')).toBeNull();
    });

    it('zeigt die aktuelle Saison als Textfeld mit Standard und Grenze', async () => {
      laden();
      await Promise.resolve();
      fixture.detectChanges();
      const feld = saisonFeld().querySelector('input') as HTMLInputElement;
      await Promise.resolve();
      fixture.detectChanges();
      expect(saisonFeld().textContent).toContain('Standard: 2026');
      expect(feld.maxLength).toBe(20);
      expect((saisonFeld().querySelector('[data-testid="einstellung-speichern"]') as HTMLButtonElement).disabled).toBeTrue();
    });

    it('speichert und zeigt den Stand des Servers ohne Neuladen', () => {
      laden();
      const k = fixture.componentInstance;
      k.entwuerfe['aktuelle_saison'] = ' 2027 ';
      k.einstellungSpeichern(k.einstellungen[0]);

      const anfrage = http.expectOne(`${URL}/einstellungen/aktuelle_saison`);
      expect(anfrage.request.body).toEqual({ wert: '2027' });
      anfrage.flush({ schalter: BESTAND, einstellungen: [{ ...SAISON, wert: '2027' }] });
      fixture.detectChanges();

      expect(saisonFeld().querySelector('[data-testid="einstellung-stand"]')!.textContent).toContain('Gespeichert: 2027');
    });

    it('meldet einen ungültigen Wert (422)', () => {
      laden();
      const k = fixture.componentInstance;
      k.entwuerfe['aktuelle_saison'] = 'x';
      k.einstellungSpeichern(k.einstellungen[0]);
      http
        .expectOne(`${URL}/einstellungen/aktuelle_saison`)
        .flush({ detail: 'Ungueltiger Wert' }, { status: 422, statusText: 'Unprocessable Entity' });
      fixture.detectChanges();
      expect(document.body.textContent).toContain('Ungültiger Wert');
      expect(k.entwuerfe['aktuelle_saison']).toBe('x');
    });

    it('überschreibt beim Nachladen keine angefangene Eingabe', () => {
      laden();
      const k = fixture.componentInstance;
      k.entwuerfe['aktuelle_saison'] = 'Winter';
      (k as unknown as { uebernehmen(d: unknown): void }).uebernehmen({
        schalter: BESTAND,
        einstellungen: [{ ...SAISON, wert: '2028' }],
      });
      expect(k.entwuerfe['aktuelle_saison']).toBe('Winter');
    });

    it('stellt die Wartezeit der Startseite zugeklappt in den Bereich Beiträge', () => {
      laden(BESTAND, [{ name: 'satz_feed_wartezeit_stunden', erklaerung: 'Stunden.', wert: '24', standard: '24', max_laenge: 3 }]);
      const einst = bereich('Beiträge und Startseite').querySelector('[data-testid="bereich-einstellungen"]') as HTMLDetailsElement;
      expect(einst.open).toBeFalse();
      expect(einst.textContent).toContain('Wartezeit bis zur Startseite (Stunden)');
    });
  });
});
