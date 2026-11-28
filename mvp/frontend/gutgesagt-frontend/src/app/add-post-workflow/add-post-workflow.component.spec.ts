import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BehaviorSubject, of } from 'rxjs';
import { ActivatedRoute, ParamMap, Router, convertToParamMap, provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';

import { AddPostWorkflowComponent } from './add-post-workflow.component';
import { DestillierUebergabeService } from '../destillieren/destillier-uebergabe.service';
import { EINWURF_PARAM, SATZ_PARAM } from '../destillieren/einwurf-adresse';

describe('AddPostWorkflowComponent', () => {
  let fixture: ComponentFixture<AddPostWorkflowComponent>;
  let component: AddPostWorkflowComponent;
  let params: BehaviorSubject<ParamMap>;
  let uebergabe: jasmine.SpyObj<DestillierUebergabeService>;

  const GESPEICHERT = { id: 'p-1', aussage: { id: '', text: '' }, verknuepft: true };

  beforeEach(async () => {
    params = new BehaviorSubject(convertToParamMap({}));
    uebergabe = jasmine.createSpyObj<DestillierUebergabeService>('DestillierUebergabeService', [
      'vorbefuellungLaden',
      'mitBeitragVerknuepfen',
    ]);
    uebergabe.vorbefuellungLaden.and.returnValue(
      of({ einwurfId: 'e-1', titel: 'Der Satz', url: 'https://www.instagram.com/p/abc/' }),
    );
    uebergabe.mitBeitragVerknuepfen.and.returnValue(of(true));

    await TestBed.configureTestingModule({
      imports: [AddPostWorkflowComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: DestillierUebergabeService, useValue: uebergabe },
      ],
    })
      .overrideProvider(ActivatedRoute, { useValue: { queryParamMap: params } })
      .compileComponents();

    fixture = TestBed.createComponent(AddPostWorkflowComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('fuehrt nach dem Verfassen auf die Ergebnisseite des Posts', () => {
    const navigieren = spyOn(TestBed.inject(Router), 'navigate');

    component.onSuccess(GESPEICHERT);

    expect(uebergabe.mitBeitragVerknuepfen).not.toHaveBeenCalled();
    expect(navigieren).toHaveBeenCalledOnceWith(['/workflow/add-post', 'gespeichert', 'p-1'], {
      queryParams: {},
      state: { verknuepft: true },
      replaceUrl: true,
    });
  });

  it('gibt der Ergebnisseite mit, auf welche Aussage der Post antwortet (#619)', () => {
    const navigieren = spyOn(TestBed.inject(Router), 'navigate');

    component.onSuccess({ id: 'p-1', aussage: { id: 'a-1', text: 'Solar lohnt sich nicht' }, verknuepft: true });

    expect(navigieren.calls.mostRecent().args[1]?.state).toEqual({
      aussage: { id: 'a-1', text: 'Solar lohnt sich nicht' },
      verknuepft: true,
    });
  });

  it('befuellt aus dem Einwurf vor und verknuepft ihn nach dem Speichern mit dem Post', () => {
    params.next(convertToParamMap({ [EINWURF_PARAM]: 'e-1' }));
    const navigieren = spyOn(TestBed.inject(Router), 'navigate');

    expect(component.vorbefuellung?.titel).toBe('Der Satz');

    component.onSuccess(GESPEICHERT);

    expect(uebergabe.mitBeitragVerknuepfen).toHaveBeenCalledOnceWith('e-1', 'p-1', 'post', null);
    expect(navigieren).toHaveBeenCalledOnceWith(['/workflow/add-post', 'gespeichert', 'p-1'], {
      queryParams: { [EINWURF_PARAM]: 'e-1' },
      state: { verknuepft: true, einwurfVerknuepft: true },
      replaceUrl: true,
    });
  });

  it('nimmt einen gewaehlten fremden Satz aus der Adresse fuer Vorbefuellung und Verknuepfung', () => {
    uebergabe.vorbefuellungLaden.and.returnValue(of({ einwurfId: 'e-1', titel: 'Satz von Lena', url: null, satzId: 's-fremd' }));
    params.next(convertToParamMap({ [EINWURF_PARAM]: 'e-1', [SATZ_PARAM]: 's-fremd' }));
    spyOn(TestBed.inject(Router), 'navigate');

    component.onSuccess(GESPEICHERT);

    expect(uebergabe.vorbefuellungLaden).toHaveBeenCalledWith('e-1', 's-fremd');
    expect(uebergabe.mitBeitragVerknuepfen).toHaveBeenCalledOnceWith('e-1', 'p-1', 'post', 's-fremd');
  });

  it('verknuepft ohne Satz-ID, wenn es den gewaehlten Satz nicht mehr gibt (kein 422)', () => {
    uebergabe.vorbefuellungLaden.and.returnValue(of({ einwurfId: 'e-1', titel: 'Mein Satz', url: null, satzId: null }));
    params.next(convertToParamMap({ [EINWURF_PARAM]: 'e-1', [SATZ_PARAM]: 's-weg' }));
    spyOn(TestBed.inject(Router), 'navigate');

    component.onSuccess(GESPEICHERT);

    expect(uebergabe.mitBeitragVerknuepfen).toHaveBeenCalledOnceWith('e-1', 'p-1', 'post', null);
  });
});
