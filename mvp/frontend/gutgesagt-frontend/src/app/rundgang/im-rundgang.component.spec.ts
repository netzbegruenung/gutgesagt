import { Location } from '@angular/common';
import { Component, DestroyRef, OnDestroy, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { RouteReuseStrategy, Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { BehaviorSubject, Subject } from 'rxjs';

import { AuthService, UserInfo } from '../auth/auth.service';
import { Art9EinwilligungService } from '../services/art9-einwilligung.service';
import { FunktionenService } from '../services/funktionen.service';
import { UsageTrackingService } from '../services/usage-tracking.service';
import { WegmarkenGeraetService } from '../shared/wegmarken-geraet/wegmarken-geraet.service';
import { LeerComponent } from '../testing/routen-ohne-waechter';
import { ImRundgangComponent } from './im-rundgang.component';
import { RundgangAusgang } from './rundgang-ausgang';
import { RundgangComponent } from './rundgang.component';
import { RundgangService } from './rundgang.service';

let zerstoert = 0;

/** Ein Formular, das seinen Text beim Verlassen nicht sichert. */
@Component({
  standalone: true,
  imports: [ImRundgangComponent],
  template: '<textarea></textarea><app-im-rundgang stelle="antwort"></app-im-rundgang>',
})
class FormularComponent implements OnDestroy {
  ngOnDestroy(): void {
    zerstoert++;
  }
}

/** Navigation, Zeitgeber nach dem Rückweg und Zurück im Browser durchlaufen lassen. */
const ruhe = () => new Promise((weiter) => setTimeout(weiter, 30));

describe('Im Rundgang zeigen', () => {
  let harness: RouterTestingHarness;
  let rundgang: RundgangService;
  let router: Router;
  let userInfo: BehaviorSubject<UserInfo | null>;
  const feld = () => document.querySelector('textarea');
  const link = () => document.querySelector<HTMLButtonElement>('.im-rundgang')!;

  beforeEach(async () => {
    zerstoert = 0;
    userInfo = new BehaviorSubject<UserInfo | null>({ isAuthenticated: true, userId: 'u1', userName: 'Test', claims: null });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          // Verzögert wie der echte Wächter, der die Sitzung beim Server prüft
          { path: 'formular', component: FormularComponent, canActivate: [() => new Promise<boolean>((ja) => setTimeout(() => ja(true), 15))] },
          { path: '**', component: LeerComponent },
        ]),
        { provide: RouteReuseStrategy, useExisting: RundgangAusgang },
        { provide: AuthService, useValue: { userInfo$: userInfo, getUserInfo: () => userInfo.value } },
        { provide: Art9EinwilligungService, useValue: { geklaert: () => 'u1', geklaert$: new BehaviorSubject('u1') } },
        { provide: FunktionenService, useValue: { an: () => signal(false).asReadonly() } },
        { provide: UsageTrackingService, useValue: { besuchStand$: new BehaviorSubject(null) } },
        { provide: WegmarkenGeraetService, useValue: { rundgangFertig: () => undefined } },
        { provide: MatDialog, useValue: { openDialogs: [], afterAllClosed: new Subject<void>() } },
      ],
    });
    harness = await RouterTestingHarness.create('/formular?aussage=a1');
    router = TestBed.inject(Router);
    router.setUpLocationChangeListener(); // für Zurück im Browser; sonst tut das der Start der App
    rundgang = TestBed.inject(RundgangService);
    rundgang.beobachten(TestBed.inject(DestroyRef));
    feld()!.value = 'angefangen';
    link().click();
    await ruhe();
  });

  it('beginnt beim passenden Schritt auf dessen Seite', () => {
    const stand = rundgang.aktiv()!;
    expect(stand.rundgang.id).toBe('mitmachen');
    expect(stand.rundgang.schritte[stand.index].titel).toBe('Weiterschreiben');
    expect(router.url).toMatch(/^\/result\?searchQuery=/);
    expect(feld()).toBeNull();
  });

  it('„Beenden“ führt zurück auf die Seite, der angefangene Text steht noch da', async () => {
    await rundgang.beenden();
    expect(rundgang.aktiv()).toBeNull();
    expect(router.url).toBe('/formular?aussage=a1');
    expect(feld()!.value).toBe('angefangen');
    expect(rundgang.ausloeser!.isConnected).toBeTrue();
    expect(zerstoert).toBe(0);
  });

  it('ebenso „Fertig“ am letzten Schritt, über mehrere Seiten hinweg', async () => {
    for (let i = 0; i < 3; i++) await rundgang.weiter();
    expect(rundgang.aktiv()).toBeNull();
    expect(feld()!.value).toBe('angefangen');
  });

  it('ein zweiter Druck auf „Beenden“, „Fertig“ oder „Zurück“ während des Rückwegs ändert nichts', async () => {
    void rundgang.beenden();
    void rundgang.weiter();
    void rundgang.zurueck();
    await rundgang.beenden();
    expect(rundgang.aktiv()).toBeNull();
    expect(router.url).toBe('/formular?aussage=a1');
    expect(feld()!.value).toBe('angefangen');
    expect(zerstoert).toBe(0);
  });

  it('gibt nach dem Ende den Fokus an den Link zurück und hält ihn nicht fest', async () => {
    await rundgang.beenden();
    const anzeige = TestBed.createComponent(RundgangComponent);
    // Ein zweites createComponent nimmt die Seite des ersten aus dem Dokument: beide wieder hinein
    document.body.append(harness.fixture.nativeElement, anzeige.nativeElement);
    anzeige.detectChanges();
    document.body.insertAdjacentHTML('beforeend', '<div data-rundgang="treffer" id="rundgang-ziel"><span data-rundgang="aufbauen">Ziel</span></div>');
    link().click();
    await ruhe();
    anzeige.detectChanges();
    await new Promise((weiter) => setTimeout(weiter, 300));
    expect(anzeige.nativeElement.querySelector('.blase')).not.toBeNull();
    await rundgang.beenden();
    anzeige.detectChanges();
    await ruhe();
    expect(document.activeElement).toBe(link());
    expect(rundgang.ausloeser).toBeNull();
    document.getElementById('rundgang-ziel')!.remove();
    anzeige.nativeElement.remove();
    harness.fixture.nativeElement.remove();
  });

  // In einem anderen Tab ab- und anders angemeldet: Die nächste Seite holt das neue Konto
  for (const [wer, info] of [
    ['einem anderen Konto', { isAuthenticated: true, userId: 'u2', userName: 'Andere', claims: null }],
    ['keinem Konto', { isAuthenticated: false, userId: null, userName: null, claims: null }],
  ] as [string, UserInfo][]) {
    it(`nach dem Wechsel zu ${wer} kommt der Text der vorigen Person nicht zurück`, async () => {
      userInfo.next(info);
      expect(zerstoert).toBe(1);
      await rundgang.beenden();
      expect(rundgang.aktiv()).toBeNull();
      expect(feld()?.value ?? '').toBe('');
      expect(rundgang.ausloeser).toBeNull();
    });
  }

  it('dieselbe Person noch einmal gemeldet lässt die Seite stehen', async () => {
    userInfo.next({ ...userInfo.value! });
    userInfo.next(null); // gerade unbekannt, kein Wechsel
    userInfo.next({ isAuthenticated: true, userId: 'u1', userName: 'Test', claims: null });
    await rundgang.beenden();
    expect(feld()!.value).toBe('angefangen');
  });

  it('Zurück im Browser beendet ihn; auf dem Weg zurück steht der Text wieder da', async () => {
    await rundgang.zurueck(); // Schritt davor: /contribute, eine zweite Seite im Verlauf
    const ort = TestBed.inject(Location);
    ort.back();
    await ruhe();
    expect(rundgang.aktiv()).toBeNull();
    expect(router.url).toMatch(/^\/result/);
    ort.back();
    await ruhe();
    expect(feld()!.value).toBe('angefangen');
  });

  it('danach ist das Verlassen wie sonst: Die Seite wird abgebaut und nicht wieder hervorgeholt', async () => {
    await rundgang.beenden();
    await router.navigateByUrl('/fangkorb');
    expect(zerstoert).toBe(1);
    await router.navigateByUrl('/formular?aussage=a1');
    expect(feld()!.value).toBe('');
  });

  it('geht jemand nach Zurück im Browser woanders hin, ist die abgestellte Seite weg', async () => {
    await rundgang.zurueck();
    TestBed.inject(Location).back();
    await ruhe();
    expect(zerstoert).toBe(0);
    await router.navigateByUrl('/fangkorb');
    expect(zerstoert).toBe(1);
  });
});
