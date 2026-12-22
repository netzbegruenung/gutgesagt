import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { ANMELDEN_KNOPF, MitKontoComponent, SEITE_TITEL, VORSCHAU_ETIKETT } from './mit-konto.component';
import { FarbschemaService } from '../services/farbschema.service';
import { ABLEGEN_VORSCHAU, BEISPIEL_ETIKETT, MITSCHREIBEN_VORSCHAU, MODERATION_SCHRITTE, MODERATION_TITEL, VORSCHAU_SCHRITTE } from './vorschau-schritte';
import { signal } from '@angular/core';
import { FunktionenService } from '../services/funktionen.service';

describe('MitKontoComponent', () => {
  let fixture: ComponentFixture<MitKontoComponent>;
  let http: HttpTestingController;
  let query: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  function starten(params: Record<string, string>): HTMLElement {
    query = new BehaviorSubject(convertToParamMap(params));
    TestBed.configureTestingModule({
      imports: [MitKontoComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { queryParamMap: query, snapshot: { queryParamMap: query.value } } },
        // Gartenansicht aus (#783): kein Abruf der Schalter, garten/mit-konto-satz.spec prueft beide Stellungen
        { provide: FunktionenService, useValue: { an: () => signal(false) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MitKontoComponent);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  afterEach(() => {
    http.verify();
  });

  describe('Vorschau einer Seite', () => {
    for (const [ziel, vorschau] of [['/einwerfen?von=x', ABLEGEN_VORSCHAU], ['/fangkorb', MITSCHREIBEN_VORSCHAU], ['/contribute', MITSCHREIBEN_VORSCHAU]] as const) {
      it(`zeigt für ${ziel} ein Bild der Seite und drei Sätze`, () => {
        const seite = starten({ ziel });
        expect(text(seite.querySelector('.mk-titel'))).toBe(SEITE_TITEL);
        expect(Array.from(seite.querySelectorAll('.mk-saetze li')).map(text)).toEqual([...vorschau.saetze]);
        const bild = seite.querySelector('.mk-seite-bild img') as HTMLImageElement;
        expect(bild.alt).toBe(`Vorschau: ${vorschau.alt}`);
        expect(bild.getAttribute('src')).toMatch(new RegExp(`^vorschau/${vorschau.name}-(hell|dunkel)-v1\\.webp$`));
        expect(text(seite.querySelector('.mk-etikett'))).toBe(VORSCHAU_ETIKETT);
      });
    }

    it('zeigt im Dunkeln das dunkle Bild', () => {
      const seite = starten({ ziel: '/fangkorb' });
      const farbschema = TestBed.inject(FarbschemaService);
      const name = () => (seite.querySelector('.mk-seite-bild img') as HTMLImageElement).getAttribute('src');
      const vorher = farbschema.dunkel();
      farbschema.umschalten();
      fixture.detectChanges();
      expect(name()).toContain(vorher ? '-hell-' : '-dunkel-');
      farbschema.umschalten();
    });

    // Entscheidung 20.11.: zur Login-Auswahl mit beiden Wegen, wie der Knopf im Kopf
    it('führt zur Login-Auswahl, mit Ziel, ohne Sprung zu Keycloak', () => {
      const seite = starten({ ziel: '/einwerfen?von=fangkorb' });
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const knopf = seite.querySelector('.mk-anmelden') as HTMLButtonElement;
      expect(text(knopf)).toContain(ANMELDEN_KNOPF);
      knopf.click();
      expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/einwerfen?von=fangkorb' } });
      http.expectNone(() => true);
    });

    it('bietet den Weg zu „Noch kein Konto?“ auf der Anmeldung', () => {
      const seite = starten({ ziel: '/contribute' });
      const kontoWeg = seite.querySelector('.mk-konto-weg a') as HTMLAnchorElement;
      expect(kontoWeg.getAttribute('href')).toBe('/login?returnUrl=%2Fcontribute#noch-kein-konto');
    });

    it('nimmt ein fremdes Ziel nicht an', () => {
      const seite = starten({ ziel: '//fremd.example' });
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      (seite.querySelector('.mk-anmelden') as HTMLButtonElement).click();
      expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/contribute' } });
    });
  });

  describe('Rundgang ohne Konto', () => {
    it('zeigt dieselben Schritte einzeln und die Anmeldung erst am Ende', () => {
      const seite = starten({ ansicht: 'rundgang', ziel: '/contribute' });
      expect(seite.querySelectorAll('.mk-schritt').length).toBe(0);
      VORSCHAU_SCHRITTE.forEach((s, i) => {
        expect(text(seite.querySelector('.mk-geschichte .mk-schritt-titel'))).toBe(`Schritt ${i + 1} von 3: ${s.titel}`);
        expect(text(seite.querySelector('.mk-geschichte .mk-schritt-satz'))).toBe(s.satz);
        expect((seite.querySelector('.mk-geschichte img') as HTMLImageElement).alt).toBe(`Vorschau: ${s.alt}`);
        expect(text(seite.querySelector('.mk-zaehler'))).toBe(`Schritt ${i + 1} von 3`);
        const punkte = Array.from(seite.querySelectorAll('.mk-punkt'));
        expect(punkte.map((p) => p.classList.contains('aktiv'))).toEqual([0, 1, 2].map((j) => j === i));
        expect(!!seite.querySelector('.mk-zurueck')).toBe(i > 0);
        const weiter = seite.querySelector('.mk-weiter') as HTMLButtonElement | null;
        if (i < 2) {
          expect(seite.querySelector('.mk-anmelden')).toBeNull();
          weiter!.click();
          fixture.detectChanges();
        } else {
          expect(weiter).toBeNull();
          expect(text(seite.querySelector('.mk-anmelden'))).toContain(ANMELDEN_KNOPF);
          expect(seite.querySelector('.mk-weiter-suchen')).not.toBeNull();
        }
      });
    });

    it('blättert zurück und setzt den Fokus auf den Titel des Bildes', async () => {
      const seite = starten({ ansicht: 'rundgang' });
      (seite.querySelector('.mk-weiter') as HTMLButtonElement).click();
      fixture.detectChanges();
      await Promise.resolve();
      expect(document.activeElement).toBe(seite.querySelector('.mk-geschichte .mk-schritt-titel'));
      (seite.querySelector('.mk-zurueck') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(text(seite.querySelector('.mk-geschichte .mk-schritt-titel'))).toContain(VORSCHAU_SCHRITTE[0].titel);
    });
  });

  describe('Vorschau „So moderieren wir“ (07.12.2026)', () => {
    it('zeigt die Beispiele Bild für Bild, jedes als „Beispiel“ gekennzeichnet, ohne Anmelden', () => {
      const seite = starten({ ansicht: 'moderation' });
      expect(text(seite.querySelector('.mk-titel'))).toBe(MODERATION_TITEL);
      expect(seite.querySelector('.mk-vorschau-satz')).toBeNull();
      MODERATION_SCHRITTE.forEach((s, i) => {
        expect(text(seite.querySelector('.mk-geschichte .mk-schritt-titel'))).toBe(`Schritt ${i + 1} von ${MODERATION_SCHRITTE.length}: ${s.titel}`);
        expect(text(seite.querySelector('.mk-etikett'))).toBe(BEISPIEL_ETIKETT);
        const bild = seite.querySelector('.mk-geschichte img') as HTMLImageElement;
        expect(bild.alt).toBe(`${BEISPIEL_ETIKETT}: ${s.alt}`);
        expect(bild.getAttribute('src')).toBe(s.bild);
        expect(seite.querySelector('.mk-anmelden')).toBeNull();
        (seite.querySelector('.mk-weiter') as HTMLButtonElement | null)?.click();
        fixture.detectChanges();
      });
      expect(seite.querySelector('.mk-weiter')).toBeNull();
      expect(text(seite.querySelector('.mk-ueber'))).toBe('Über Gut gesagt');
      expect(seite.querySelector('.mk-weiter-suchen')).not.toBeNull();
    });

    it('hat höchstens fünf Bilder, alle mit eigener Datei unter vorschau/', () => {
      starten({ ansicht: 'moderation' });
      expect(MODERATION_SCHRITTE.length).toBeLessThanOrEqual(5);
      expect(new Set(MODERATION_SCHRITTE.map((s) => s.bild)).size).toBe(MODERATION_SCHRITTE.length);
      for (const s of MODERATION_SCHRITTE) expect(s.bild).toMatch(/^vorschau\/moderation-[a-z]+-v\d+\.webp$/);
    });
  });
});
