import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { delay } from 'rxjs/operators';

import { AuthService } from '../auth/auth.service';
import { AussageNetz, NachbarnService } from '../netz/netz';
import { StartNetzBildComponent } from './start-netz-bild.component';

describe('StartNetzBildComponent', () => {
  const netz = {
    aktiv: true,
    aussage: { id: 'a-1', text: 'Die Mitte' },
    nachbarn: [{ id: 'k-1', art: 'commentary', text: 'Antwort', kante: 'antwort' }],
    paare: [],
  } as unknown as AussageNetz;
  let vorab: jasmine.Spy;

  beforeEach(() => {
    vorab = jasmine.createSpy('vorab').and.returnValue(of(netz));
    TestBed.configureTestingModule({
      imports: [StartNetzBildComponent],
      providers: [
        provideRouter([]),
        { provide: NachbarnService, useValue: { vorab, vorladen: () => undefined } },
        { provide: AuthService, useValue: { getCurrentUserId: () => null } },
      ],
    });
  });

  function anlegen() {
    const f = TestBed.createComponent(StartNetzBildComponent);
    f.componentRef.setInput('aussage', { id: 'a-1', text: 'Die Mitte' });
    f.detectChanges();
    return f;
  }

  it('blendet beim ersten Mal ein, bei der Rückkehr (StartMerker) steht es sofort da', fakeAsync(() => {
    vorab.and.returnValue(of(netz).pipe(delay(10)));
    const erst = anlegen();
    tick(10);
    erst.detectChanges();
    expect(erst.nativeElement.querySelector('.abschluss').classList).not.toContain('sofort');
    erst.destroy();
    const wieder = anlegen();
    expect(wieder.nativeElement.querySelector('.abschluss').classList).toContain('sofort');
    tick(10);
    wieder.destroy();
  }));

  it('ohne Antwort darauf fällt es weg', () => {
    vorab.and.returnValue(of({ ...netz, nachbarn: [{ id: 'a-2', art: 'aussage', text: 'X', kante: 'aehnlich' }] }));
    const f = TestBed.createComponent(StartNetzBildComponent);
    let leer = false;
    f.componentInstance.leer.subscribe(() => (leer = true));
    f.componentRef.setInput('aussage', { id: 'a-9', text: 'Andere' });
    f.detectChanges();
    expect(leer).toBeTrue();
    expect(f.nativeElement.querySelector('.abschluss')).toBeNull();
  });
});
