import { Location } from '@angular/common';
import { Component, DestroyRef, OnDestroy, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { RouteReuseStrategy, Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { BehaviorSubject, Subject } from 'rxjs';

import { AuthService } from '../auth/auth.service';
import { Art9EinwilligungService } from '../services/art9-einwilligung.service';
import { FunktionenService } from '../services/funktionen.service';
import { UsageTrackingService } from '../services/usage-tracking.service';
import { WegmarkenGeraetService } from '../shared/wegmarken-geraet/wegmarken-geraet.service';
import { LeerComponent } from '../testing/routen-ohne-waechter';
import { ImRundgangComponent } from './im-rundgang.component';
import { RundgangAusgang } from './rundgang-ausgang';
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
  const seite = () => harness.routeNativeElement as HTMLElement;
  const feld = () => document.querySelector('textarea');
  const link = () => seite().parentElement!.querySelector<HTMLButtonElement>('.im-rundgang')!;

  beforeEach(async () => {
    zerstoert = 0;
    const info = { isAuthenticated: true, userId: 'u1', userName: 'Test', claims: null };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'formular', component: FormularComponent },
          { path: '**', component: LeerComponent },
        ]),
        { provide: RouteReuseStrategy, useExisting: RundgangAusgang },
        { provide: AuthService, useValue: { userInfo$: new BehaviorSubject(info), getUserInfo: () => info } },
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
    expect(stand.rundgang.schritte[stand.index].titel).toBe('Antwort schreiben');
    expect(router.url).toBe('/contribute');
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
    for (let i = 0; i < 4; i++) await rundgang.weiter();
    expect(rundgang.aktiv()).toBeNull();
    expect(feld()!.value).toBe('angefangen');
  });

  it('Zurück im Browser beendet ihn; auf dem Weg zurück steht der Text wieder da', async () => {
    await rundgang.weiter(); // /result
    const ort = TestBed.inject(Location);
    ort.back();
    await ruhe();
    expect(rundgang.aktiv()).toBeNull();
    expect(router.url).toBe('/contribute');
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
    await rundgang.weiter();
    TestBed.inject(Location).back();
    await ruhe();
    expect(zerstoert).toBe(0);
    await router.navigateByUrl('/fangkorb');
    expect(zerstoert).toBe(1);
  });
});
