import { Component, DestroyRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, provideRouter, Router } from '@angular/router';
import { BehaviorSubject, Subject } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { FunktionenService } from '../services/funktionen.service';
import { ProbeBandComponent } from './probe-band.component';
import { ProbeKnopfComponent } from './probe-knopf.component';
import { probeNachAnmeldung } from './probe-nach-anmeldung';
import { PROBE_SCHLUESSEL } from './probe-speicher';
import { aufProbeSeite, ProbeService, UEBERNEHMEN_PFAD } from './probe.service';

@Component({ standalone: true, template: '' })
class LeerComponent {}

type Info = { isAuthenticated: boolean } | null;

const KOMMENTAR = { art: 'kommentar' as const, titel: 'Titel', text: 'Ein Text hier' };

describe('Probiermodus: Band, Knopf und Rückkehr nach der Anmeldung', () => {
  let info: BehaviorSubject<Info>;
  let schalter: ReturnType<typeof signal<boolean>>;

  beforeEach(() => {
    sessionStorage.removeItem(PROBE_SCHLUESSEL);
    info = new BehaviorSubject<Info>({ isAuthenticated: false });
    schalter = signal(true);
  });

  afterEach(() => sessionStorage.removeItem(PROBE_SCHLUESSEL));

  it('aufProbeSeite: die Seiten der Probe, nicht die Übernahme und nicht echte Seiten', () => {
    expect(aufProbeSeite('/probieren')).toBeTrue();
    expect(aufProbeSeite('/probieren/meine?fertig=1')).toBeTrue();
    expect(aufProbeSeite(UEBERNEHMEN_PFAD)).toBeFalse();
    expect(aufProbeSeite('/search')).toBeFalse();
    expect(aufProbeSeite('/probierenx')).toBeFalse();
  });

  describe('Band und Knopf', () => {
    let router: Router;

    beforeEach(async () => {
      await TestBed.configureTestingModule({
        imports: [ProbeBandComponent, ProbeKnopfComponent],
        providers: [
          provideRouter([{ path: '**', component: LeerComponent }]),
          { provide: AuthService, useValue: { userInfo$: info.asObservable() } },
          { provide: FunktionenService, useValue: { an: () => schalter } },
        ],
      }).compileComponents();
      router = TestBed.inject(Router);
      TestBed.inject(ProbeService).starten();
    });

    async function zeigt(adresse: string): Promise<{ band: boolean; knopf: boolean }> {
      await router.navigateByUrl(adresse);
      const band = TestBed.createComponent(ProbeBandComponent);
      const knopf = TestBed.createComponent(ProbeKnopfComponent);
      band.detectChanges();
      knopf.detectChanges();
      return {
        band: !!band.nativeElement.querySelector('[data-testid="probe-band"]'),
        knopf: !!knopf.nativeElement.querySelector('[data-testid="probe-knopf"]'),
      };
    }

    it('auf den Seiten der Probe: Band statt Knopf', async () => {
      expect(await zeigt('/probieren/kommentar')).toEqual({ band: true, knopf: false });
    });

    it('auf echten Seiten: kein Band (dort gilt, was immer gilt), der Knopf führt zurück', async () => {
      expect(await zeigt('/search')).toEqual({ band: false, knopf: true });
    });

    it('Schalter aus: weder Band noch Knopf', async () => {
      schalter.set(false);
      expect(await zeigt('/probieren/kommentar')).toEqual({ band: false, knopf: false });
    });

    // Sebastian 09.12.: „Ausprobieren nicht so prominent mobil“. Am Handy nur der Weg zurück
    describe('nurLaufend (Kopf am Handy)', () => {
      async function knopfNurLaufend(adresse: string): Promise<boolean> {
        await router.navigateByUrl(adresse);
        const knopf = TestBed.createComponent(ProbeKnopfComponent);
        knopf.componentRef.setInput('nurLaufend', true);
        knopf.detectChanges();
        return !!knopf.nativeElement.querySelector('[data-testid="probe-knopf"]');
      }

      it('fehlt, solange keine Probe läuft', async () => {
        TestBed.inject(ProbeService).verwerfen();
        expect(await knopfNurLaufend('/search')).toBeFalse();
      });

      it('führt bei laufender Probe zurück', async () => {
        expect(await knopfNurLaufend('/search')).toBeTrue();
      });

      it('fehlt auch bei laufender Probe mit Schalter aus', async () => {
        schalter.set(false);
        expect(await knopfNurLaufend('/search')).toBeFalse();
      });
    });

    it('ohne nurLaufend (Desktop): auch ohne laufende Probe da', async () => {
      TestBed.inject(ProbeService).verwerfen();
      expect((await zeigt('/search')).knopf).toBeTrue();
    });

    it('angemeldet: kein Band', async () => {
      info.next({ isAuthenticated: true });
      expect((await zeigt('/probieren/kommentar')).band).toBeFalse();
    });
  });

  describe('probeNachAnmeldung', () => {
    let events: Subject<unknown>;
    let navigateByUrl: jasmine.Spy;
    let probe: ProbeService;

    beforeEach(() => {
      events = new Subject();
      navigateByUrl = jasmine.createSpy('navigateByUrl').and.resolveTo(true);
      TestBed.configureTestingModule({
        providers: [
          { provide: Router, useValue: { events, navigateByUrl } },
          { provide: AuthService, useValue: { userInfo$: info.asObservable() } },
        ],
      });
      probe = TestBed.inject(ProbeService);
      TestBed.runInInjectionContext(() => probeNachAnmeldung(TestBed.inject(DestroyRef)));
    });

    function gehe(adresse: string): void {
      events.next(new NavigationEnd(1, adresse, adresse));
    }

    it('erst nach den Einwilligungen auf die Übernahme, und nur einmal je Anmeldung', () => {
      probe.starten();
      probe.ablegen(KOMMENTAR);
      info.next({ isAuthenticated: true });
      gehe('/einwilligung?returnUrl=%2Fsearch');
      expect(navigateByUrl).not.toHaveBeenCalled();
      gehe('/search');
      expect(navigateByUrl).toHaveBeenCalledOnceWith(UEBERNEHMEN_PFAD);
      gehe('/contributions');
      expect(navigateByUrl).toHaveBeenCalledTimes(1);
    });

    it('ohne Anmeldung nichts', () => {
      probe.starten();
      probe.ablegen(KOMMENTAR);
      gehe('/search');
      expect(navigateByUrl).not.toHaveBeenCalled();
    });

    it('angemeldet ohne Proben: die Probe endet still', () => {
      probe.starten();
      info.next({ isAuthenticated: true });
      gehe('/search');
      expect(probe.aktiv()).toBeFalse();
      expect(navigateByUrl).not.toHaveBeenCalled();
    });
  });
});
