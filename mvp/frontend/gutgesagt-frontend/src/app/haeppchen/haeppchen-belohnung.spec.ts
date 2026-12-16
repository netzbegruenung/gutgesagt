import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { BehaviorSubject, NEVER, Subject, of } from 'rxjs';

import { AuthService, UserInfo } from '../auth/auth.service';
import { FunktionenService } from '../services/funktionen.service';
import { HaeppchenService, HaeppchenStand } from '../services/haeppchen.service';
import { RanglisteService } from '../services/rangliste.service';
import { TeamsService } from '../services/teams.service';
import { HaeppchenBelohnung } from './haeppchen-belohnung';

describe('HaeppchenBelohnung: Punkte, Team und Mini-Rangliste nach einem Häppchen', () => {
  let haeppchen: jasmine.SpyObj<HaeppchenService>;
  let teams: jasmine.SpyObj<TeamsService>;
  let rangliste: jasmine.SpyObj<RanglisteService>;
  let schalter: boolean;
  let angemeldet: boolean;

  const stand = (sammelt: boolean): HaeppchenStand => ({
    sammelt, punkte_dazu: sammelt ? 15 : 0, punkte_woche: null, punkte_beste: 15, punkte_dranbleiben: 5, haeppchen_gesamt: 1,
    meilenstein_name: 'Drei Häppchen', meilenstein_schwelle: 3, meilenstein_neu: false, erledigt_diese_woche: [],
  });

  function belohnung(): HaeppchenBelohnung {
    TestBed.configureTestingModule({
      providers: [
        HaeppchenBelohnung,
        { provide: HaeppchenService, useValue: haeppchen },
        { provide: TeamsService, useValue: teams },
        { provide: RanglisteService, useValue: rangliste },
        { provide: FunktionenService, useValue: { an: () => signal(schalter) } },
        {
          provide: AuthService,
          useValue: { userInfo$: new BehaviorSubject<UserInfo | null>({ isAuthenticated: angemeldet, userId: 'kim', userName: null, claims: null }) },
        },
      ],
    });
    return TestBed.inject(HaeppchenBelohnung);
  }

  beforeEach(() => {
    schalter = true;
    angemeldet = true;
    haeppchen = jasmine.createSpyObj<HaeppchenService>('HaeppchenService', ['geuebt']);
    teams = jasmine.createSpyObj<TeamsService>('TeamsService', ['meine']);
    rangliste = jasmine.createSpyObj<RanglisteService>('RanglisteService', ['laden']);
    teams.meine.and.returnValue(of({ aktuelle_saison: '2026', oeffentlich_verfuegbar: false, oeffentlich_zeigen: null, oeffentlich_kennung: null, oeffentlich_text: null, teams: [] }));
  });

  it('Schalter aus oder ohne Anmeldung: nichts gemeldet', () => {
    schalter = false;
    belohnung().melden('2026-12-07', 'antworten', true);
    expect(haeppchen.geuebt).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    schalter = true;
    angemeldet = false;
    const b = belohnung();
    b.melden('2026-12-07', 'antworten', true);
    expect(haeppchen.geuebt).not.toHaveBeenCalled();
    expect(b.laedt()).toBeFalse();
  });

  it('Meldung nicht angenommen (null): kein Team, „zählt fürs Team“ stünde falsch', () => {
    haeppchen.geuebt.and.returnValue(of(null));
    const b = belohnung();
    b.melden('2026-12-07', 'antworten', true);
    expect(teams.meine).not.toHaveBeenCalled();
    expect(b.team()).toBeNull();
    expect(b.laedt()).toBeFalse();
  });

  it('Spielgefühl Aus: keine Rangliste, Stand ohne Punkte', () => {
    haeppchen.geuebt.and.returnValue(of(stand(false)));
    const b = belohnung();
    b.melden('2026-12-07', 'antworten', false);
    expect(haeppchen.geuebt).toHaveBeenCalledWith('2026-12-07', 'antworten', false);
    expect(rangliste.laden).not.toHaveBeenCalled();
    expect(b.sammelt()).toBeFalse();
    expect(b.rang()).toBeNull();
  });

  it('beim nächsten Häppchen steht nicht erst der Stand des vorigen da', () => {
    haeppchen.geuebt.and.returnValues(of(stand(false)), NEVER);
    const b = belohnung();
    b.melden('2026-12-07', 'antworten', true);
    expect(b.stand()).not.toBeNull();
    b.melden('2026-12-07', 'nachfragen', true);
    expect([b.stand(), b.team(), b.rang(), b.laedt()]).toEqual([null, null, null, true]);
  });

  it('eine späte Antwort des vorigen Häppchens überschreibt den neuen Stand nicht', () => {
    const alt = new Subject<HaeppchenStand | null>();
    haeppchen.geuebt.and.returnValues(alt, NEVER);
    const b = belohnung();
    b.melden('2026-12-07', 'antworten', true);
    b.melden('2026-12-07', 'nachfragen', true);
    alt.next(stand(false));
    expect([b.stand(), b.laedt()]).toEqual([null, true]);
  });

  it('mitspielend: die ersten drei und der eigene Platz', () => {
    haeppchen.geuebt.and.returnValue(of(stand(true)));
    rangliste.laden.and.returnValue(
      of({
        gefragt: true, teilnehmen: true, mit_anzeigename: false, voraussetzungen: true, ranglistenname: 'Dachs 5', anzeigename: null,
        saison: null, eigene_punkte: 125, vergangene: [], min_teilnehmende: 5, aktueller_wortlaut: { kennung: 'r1', text: '' },
        rangliste: {
          oben: [1, 2, 3, 4].map((platz) => ({ platz, name: `P${platz}`, punkte: 500 - platz, ich: false })),
          eigener: { platz: 18, name: 'Dachs 5', punkte: 125, ich: true },
          teilnehmende: 30,
        },
      }),
    );
    const b = belohnung();
    b.melden('2026-12-07', 'antworten', true);
    expect(b.rang()?.oben.length).toBe(3);
    expect(b.rang()?.eigener?.platz).toBe(18);
  });
});
