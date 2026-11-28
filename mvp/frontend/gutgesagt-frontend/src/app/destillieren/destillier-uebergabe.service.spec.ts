import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subject, of, throwError } from 'rxjs';

import { DestillierUebergabeService, Vorbefuellung } from './destillier-uebergabe.service';
import { Einwurf, EinwurfService } from '../services/einwurf.service';
import { LoggingService } from '../services/logging.service';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';

describe('DestillierUebergabeService', () => {
  let service: DestillierUebergabeService;
  let einwurfService: jasmine.SpyObj<EinwurfService>;
  let router: jasmine.SpyObj<Router>;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let meilensteinHinweis: jasmine.SpyObj<MeilensteinHinweisService>;

  beforeEach(() => {
    einwurfService = jasmine.createSpyObj('EinwurfService', ['einwurfLaden', 'updateStatus', 'themenGespeichert']);
    einwurfService.themenGespeichert.and.returnValue(of(undefined));
    router = jasmine.createSpyObj('Router', ['navigate']);
    snackBar = jasmine.createSpyObj('MatSnackBar', ['open']);
    meilensteinHinweis = jasmine.createSpyObj<MeilensteinHinweisService>('MeilensteinHinweisService', ['pruefen']);

    TestBed.configureTestingModule({
      providers: [
        DestillierUebergabeService,
        { provide: EinwurfService, useValue: einwurfService },
        { provide: Router, useValue: router },
        { provide: MatSnackBar, useValue: snackBar },
        { provide: MeilensteinHinweisService, useValue: meilensteinHinweis },
        { provide: LoggingService, useValue: jasmine.createSpyObj('LoggingService', ['error']) },
      ],
    });
    service = TestBed.inject(DestillierUebergabeService);
  });

  it('laedt den Einwurf erst, wenn geaenderte Themen gespeichert sind (Vorauswahl der Aussage)', () => {
    const gespeichert = new Subject<void>();
    einwurfService.themenGespeichert.and.returnValue(gespeichert);
    einwurfService.einwurfLaden.and.returnValue(of({ id: 'id-1', url: null, own_draft: null } as Einwurf));

    service.vorbefuellungLaden('id-1').subscribe();
    expect(einwurfService.einwurfLaden).not.toHaveBeenCalled();
    gespeichert.next();

    expect(einwurfService.themenGespeichert).toHaveBeenCalledOnceWith('id-1');
    expect(einwurfService.einwurfLaden).toHaveBeenCalledOnceWith('id-1');
  });

  it('macht den eigenen Satz zum Titel und den bereinigten Link zur Herkunft', () => {
    einwurfService.einwurfLaden.and.returnValue(
      of({
        id: 'id-1',
        url: 'https://www.instagram.com/reel/ABC/?igsh=xyz&utm_source=ig',
        own_draft: 'Waermepumpe lohnt sich auch im Altbau',
      } as Einwurf),
    );
    let ergebnis: Vorbefuellung | undefined;

    service.vorbefuellungLaden('id-1').subscribe((v) => (ergebnis = v));

    expect(ergebnis).toEqual(jasmine.objectContaining({
      einwurfId: 'id-1',
      titel: 'Waermepumpe lohnt sich auch im Altbau',
      url: 'https://www.instagram.com/reel/ABC/',
    }));
    // Der Kopf ueber dem Formular: der Einwurf als Karte mit dem einen Satz
    expect(ergebnis!.kopf!.einwurfAngaben!.einwurfId).toBe('id-1');
    expect(ergebnis!.kopf!.einwurfAngaben!.kopfSatz).toBe('Waermepumpe lohnt sich auch im Altbau');
  });

  it('reicht die Themen des Einwurfs als Schluessel weiter, ohne Themen leer', () => {
    einwurfService.einwurfLaden.and.returnValues(
      of({ id: 'id-1', url: null, themen: [{ schluessel: 'verkehr', name: 'Verkehr' }] } as Einwurf),
      of({ id: 'id-2', url: null } as Einwurf),
    );
    const ergebnisse: Vorbefuellung[] = [];

    service.vorbefuellungLaden('id-1').subscribe((v) => ergebnisse.push(v));
    service.vorbefuellungLaden('id-2').subscribe((v) => ergebnisse.push(v));

    expect(ergebnisse.map((v) => v.themen)).toEqual([['verkehr'], []]);
  });

  it('nimmt mit Satz-ID den fremden Satz als Titel, ohne ihn den eigenen (Entscheidung 28.11.2026)', () => {
    const einwurf = {
      id: 'id-1',
      url: null,
      own_draft: 'Mein Satz',
      drafts: [
        { id: 's-fremd', user_id: null, user_name: 'Lena', ist_eigener_satz: false, sentence: 'Satz von Lena', updated_at: '' },
      ],
    } as unknown as Einwurf;
    einwurfService.einwurfLaden.and.returnValue(of(einwurf));
    const ergebnis: Array<[string, string | null | undefined]> = [];

    service.vorbefuellungLaden('id-1', 's-fremd').subscribe((v) => ergebnis.push([v.titel, v.satzId]));
    service.vorbefuellungLaden('id-1', 's-weg').subscribe((v) => ergebnis.push([v.titel, v.satzId]));
    service.vorbefuellungLaden('id-1').subscribe((v) => ergebnis.push([v.titel, v.satzId]));

    // Ein geloeschter Satz faellt auf den eigenen zurueck, auch fuer die Verknuepfung
    expect(ergebnis).toEqual([['Satz von Lena', 's-fremd'], ['Mein Satz', null], ['Mein Satz', null]]);
  });

  it('gibt den gewaehlten Satz an die Verknuepfung weiter', () => {
    einwurfService.updateStatus.and.returnValue(of({} as any));

    service.mitBeitragVerknuepfen('id-1', 'k-1', 'commentary', 's-fremd').subscribe();

    expect(einwurfService.updateStatus).toHaveBeenCalledOnceWith('id-1', 'processed', 'k-1', 'commentary', 's-fremd');
  });

  it('verknuepft ohne Sprung und meldet, ob es geklappt hat', () => {
    einwurfService.updateStatus.and.returnValues(of({} as any), throwError(() => new Error('500')));
    const ergebnisse: boolean[] = [];

    service.mitBeitragVerknuepfen('id-1', 'k-1', 'commentary').subscribe((ok) => ergebnisse.push(ok));
    service.mitBeitragVerknuepfen('id-1', 'k-1', 'commentary').subscribe((ok) => ergebnisse.push(ok));

    expect(einwurfService.updateStatus).toHaveBeenCalledWith('id-1', 'processed', 'k-1', 'commentary', null);
    expect(ergebnisse).toEqual([true, false]);
    // Nur nach dem geglueckten Verknuepfen ein Blick auf neue Meilensteine (#351).
    expect(meilensteinHinweis.pruefen).toHaveBeenCalledTimes(1);
    expect(router.navigate).not.toHaveBeenCalled();
    expect(snackBar.open).not.toHaveBeenCalled();
  });

  it('laesst Titel und Herkunft leer, wenn es keinen eigenen Satz und keinen Link gibt', () => {
    einwurfService.einwurfLaden.and.returnValue(
      of({ id: 'id-1', url: null, own_draft: null } as Einwurf),
    );
    let ergebnis: Vorbefuellung | undefined;

    service.vorbefuellungLaden('id-1').subscribe((v) => (ergebnis = v));

    expect(ergebnis).toEqual(jasmine.objectContaining({ einwurfId: 'id-1', titel: '', url: null }));
    expect(ergebnis!.kopf!.einwurfAngaben!.kopfSatz).toBeUndefined();
  });

  it('bleibt nach dem Ausformulieren in der Serie beim Ausformulieren', () => {
    service.zumNaechstenAusformulieren('id-1');

    expect(router.navigate).toHaveBeenCalledOnceWith(['/destillieren'], {
      queryParams: { nach: 'id-1', reihe: 'ausformulieren' },
    });
  });

  it('reicht den Tab der Handlung an die Destillier-Ansicht weiter', () => {
    service.zumNaechsten('id-1', 'destillieren');

    expect(router.navigate).toHaveBeenCalledOnceWith(['/destillieren'], {
      queryParams: { nach: 'id-1', tab: 'destillieren' },
    });
  });

});
