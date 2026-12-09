import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { SchalterComponent } from './schalter.component';
import { SaisonsComponent } from '../saisons/saisons.component';
import { Einstellung, Schalter } from '../../services/moderation.service';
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
  erklaerung: 'BDK-Ende.',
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
  schalter({ name: 'team_live', gruppe: 'veranstaltung', titel: 'Team-Fortschritt quasi-live', voraussetzung: 'teams' }),
];

describe('SchalterComponent', () => {
  let fixture: ComponentFixture<SchalterComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SchalterComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    })
      .overrideComponent(SchalterComponent, {
        remove: { imports: [SaisonsComponent] },
        add: { imports: [SaisonsStubComponent] },
      })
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
    const b = alle.find((x) => x.querySelector('h3')?.textContent?.trim() === titel);
    if (!b) {
      throw new Error(`Bereich ${titel} fehlt`);
    }
    return b;
  }

  function zeile(name: string): HTMLElement {
    const z = Array.from(seite().querySelectorAll<HTMLElement>('[data-testid="schalter"]')).find(
      (x) => x.querySelector('h4')?.textContent?.trim() === name,
    );
    if (!z) {
      throw new Error(`Zeile ${name} fehlt`);
    }
    return z;
  }

  const knopf = (el: HTMLElement) => el.querySelector('mat-slide-toggle button') as HTMLButtonElement;
  const bereichKnopf = (b: HTMLElement) =>
    b.querySelector('[data-testid="bereich-schalter"] button') as HTMLButtonElement | null;

  it('zeigt je Bereich eine Karte in der Reihenfolge des Servers', () => {
    laden();
    const titel = Array.from(seite().querySelectorAll('[data-testid="bereich"] h3')).map((h) => h.textContent!.trim());
    expect(titel).toEqual(['Teams', 'Spielen', 'Beiträge und Startseite', 'Zählen und Mail']);
    expect(bereich('Spielen').querySelector('[data-testid="bereich-zaehler"]')!.textContent).toContain('2 von 3 an');
  });

  it('klappt die Veranstaltung (BDK) mit ihrem Enddatum ganz zu', () => {
    laden();
    const bdk = seite().querySelector('[data-testid="bereich-zugeklappt"]') as HTMLDetailsElement;
    expect(bdk.open).toBeFalse();
    expect(bdk.querySelector('summary')!.textContent).toContain('Veranstaltung (BDK)');
    expect(bdk.textContent).toContain('Team-Fortschritt quasi-live');
    expect(bdk.querySelector('[data-testid="bereich-einstellungen"]')!.textContent).toContain('Team-Fortschritt quasi-live bis (BDK-Ende)');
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

  it('nennt den Zustand des Bereichs am Bereichsschalter', () => {
    laden();
    expect(bereich('Teams').querySelector('[data-testid="bereich-schalter"]')!.textContent).toContain('Alle aus');
    expect(bereich('Spielen').querySelector('[data-testid="bereich-schalter"]')!.textContent).toContain('Alle an');
    expect(bereichKnopf(bereich('Spielen'))!.getAttribute('aria-checked')).toBe('true');
    expect(bereichKnopf(bereich('Teams'))!.getAttribute('aria-label')).toBe('Bereich Teams: alle Schalter');
  });

  it('zeigt „teils an“, wenn nur ein Teil an ist', () => {
    laden([
      schalter({ name: 'teams', gruppe: 'teams', admin_wert: true, wirksam: true }),
      schalter({ name: 'team_quests', gruppe: 'teams' }),
    ]);
    expect(bereich('Teams').querySelector('[data-testid="bereich-schalter"]')!.textContent).toContain('Teils an (1 von 2)');
    expect(bereichKnopf(bereich('Teams'))!.getAttribute('aria-checked')).toBe('false');
  });

  it('sperrt den Bereichsschalter, wenn der Server keinen weiteren erlaubt', () => {
    laden();
    // Beiträge: nur die Merkliste, ohne Obergrenze
    expect(bereichKnopf(bereich('Beiträge und Startseite'))!.disabled).toBeTrue();
    expect(bereichKnopf(bereich('Teams'))!.disabled).toBeFalse();
  });

  it('ohne Schalter für den Bereichsschalter kein Bereichsschalter', () => {
    laden([schalter({ name: 'update_mail', gruppe: 'zaehlen', einzeln: true })]);
    expect(bereichKnopf(bereich('Zählen und Mail'))).toBeNull();
  });

  it('setzt einen Bereich mit einem Aufruf und meldet, wie viele sich geändert haben', () => {
    laden();
    bereichKnopf(bereich('Teams'))!.click();
    fixture.detectChanges();

    const anfrage = http.expectOne(`${URL}/bereich/teams`);
    expect(anfrage.request.method).toBe('PUT');
    expect(anfrage.request.body).toEqual({ an: true });
    anfrage.flush({
      schalter: BESTAND.map((s) =>
        s.gruppe === 'teams' ? { ...s, admin_wert: true, wirksam: true } : s,
      ),
      einstellungen: [SAISON, BDK_ENDE],
    });
    fixture.detectChanges();

    expect(bereichKnopf(bereich('Teams'))!.getAttribute('aria-checked')).toBe('true');
    expect(document.body.textContent).toContain('Teams: 2 Schalter eingeschaltet.');
  });

  it('nimmt den Bereichsschalter bei einem Fehler zurück', () => {
    laden();
    bereichKnopf(bereich('Teams'))!.click();
    fixture.detectChanges();
    http.expectOne(`${URL}/bereich/teams`).flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(bereichKnopf(bereich('Teams'))!.getAttribute('aria-checked')).toBe('false');
    expect(document.body.textContent).toContain('Bereich nicht gesetzt');
  });

  it('zeigt je Schalter Name, Erklärung, Obergrenze und den Hinweis', () => {
    laden();
    const mail = zeile('Update-Mail (Neuigkeiten per Mail)');
    expect(mail.querySelector('[data-testid="status"]')!.textContent).toContain('wartet auf Recht');
    expect(mail.textContent).toContain('Server erlaubt: nein');
    expect(mail.querySelector('[data-testid="dsfa-hinweis"]')!.textContent).toContain('DSFA beschlossen');
    expect(mail.querySelector('[data-testid="eigener-schalter"]')).not.toBeNull();
    expect(knopf(mail).disabled).toBeTrue();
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
    const button = knopf(z);
    expect(button.getAttribute('aria-label')).toBe('Kontern-Häppchen der Woche, Admin');
    const zustand = z.querySelector('[data-testid="zustand"]') as HTMLElement;
    expect(button.getAttribute('aria-describedby')!.split(' ')).toContain(zustand.id);
  });

  it('setzt einen einzelnen Schalter und nimmt ihn bei 409 zurück', () => {
    laden();
    knopf(zeile('Aufrufe pro Tag')).click();
    fixture.detectChanges();
    http
      .expectOne(`${URL}/aufrufe_zaehlen`)
      .flush({ detail: 'Der Server erlaubt diesen Schalter nicht.' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(knopf(zeile('Aufrufe pro Tag')).getAttribute('aria-checked')).toBe('false');
    expect(document.body.textContent).toContain('Der Server erlaubt diesen Schalter nicht.');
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
