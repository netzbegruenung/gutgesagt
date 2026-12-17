import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { delay } from 'rxjs/operators';

import { AuthService } from '../auth/auth.service';
import { AussageNetz, NachbarnService } from '../netz/netz';
import { StartNetzVollComponent } from './start-netz-voll.component';

describe('StartNetzVollComponent', () => {
  const netz = {
    aktiv: true,
    aussage: { id: 'a-1', text: 'Die Mitte' },
    nachbarn: [
      { id: 'k-1', art: 'commentary', text: 'Antwort', kante: 'antwort' },
      { id: 'a-2', art: 'aussage', text: 'Verwandt', kante: 'thema' },
    ],
    paare: [],
  } as unknown as AussageNetz;
  let vorab: jasmine.Spy;

  beforeEach(() => {
    vorab = jasmine.createSpy('vorab').and.returnValue(of(netz));
    TestBed.configureTestingModule({
      imports: [StartNetzVollComponent],
      providers: [
        provideRouter([]),
        { provide: NachbarnService, useValue: { vorab, vorladen: () => undefined } },
        { provide: AuthService, useValue: { getCurrentUserId: () => null } },
      ],
    });
  });

  function anlegen() {
    const f = TestBed.createComponent(StartNetzVollComponent);
    f.componentRef.setInput('aussage', { id: 'a-1', text: 'Die Mitte' });
    f.detectChanges();
    return f;
  }

  it('zeigt das volle Netz wie auf der Aussageseite: Beschriftung, Zeichenerklaerung, Zoom, Vollbild, ohne Knopf darunter', () => {
    const el: HTMLElement = anlegen().nativeElement;
    expect(el.querySelector('app-netz')).not.toBeNull();
    expect(el.querySelectorAll('.zeichen li').length).toBeGreaterThan(0);
    expect(el.querySelector('.zeichen button')).toBeNull();
    expect(el.querySelector('.zoom-knopf[aria-label^="Vergrößern"]')).not.toBeNull();
    expect(el.querySelector('.vollbild-knopf')).not.toBeNull();
    expect(el.querySelector('.ist-zentrum .k-label')?.textContent).toContain('Die Mitte');
    expect(el.querySelector('[data-testid="start-netz-knopf"]')).toBeNull();
  });

  describe('Einladung zum Antippen', () => {
    let rueckruf: IntersectionObserverCallback | null;
    let optionen: IntersectionObserverInit | undefined;
    let getrennt: jasmine.Spy;

    beforeEach(() => {
      rueckruf = null;
      getrennt = jasmine.createSpy('disconnect');
      // Eine function, kein Pfeil: Die Komponente ruft sie mit new auf
      spyOn(window, 'IntersectionObserver').and.callFake(function (cb: IntersectionObserverCallback, opt?: IntersectionObserverInit) {
        rueckruf = cb;
        optionen = opt;
        return { observe: () => undefined, disconnect: getrennt, unobserve: () => undefined, takeRecords: () => [] } as unknown as IntersectionObserver;
      } as unknown as () => IntersectionObserver);
    });

    function sichtbar(ja: boolean): void {
      rueckruf!([{ isIntersecting: ja } as IntersectionObserverEntry], {} as IntersectionObserver);
    }

    it('steht als kurzer, leiser Satz ueber dem Netz, kein Knopf', () => {
      const el: HTMLElement = anlegen().nativeElement;
      const satz = el.querySelector('[data-testid="netz-einladung"]')!;
      expect(satz.tagName).toBe('P');
      expect(satz.textContent!.trim()).toBe('Tipp einen Stern an');
      expect(satz.textContent!.trim().split(' ').length).toBeLessThanOrEqual(5);
      expect(satz.compareDocumentPosition(el.querySelector('app-netz')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('laesst die Mitte erst aufleuchten, wenn das Netz zur Haelfte sichtbar ist, und nur einmal', () => {
      const f = anlegen();
      const abschluss = () => (f.nativeElement as HTMLElement).querySelector('.abschluss')!;
      expect(optionen?.threshold).toBe(0.5);
      expect(abschluss().classList).not.toContain('einladen');
      sichtbar(false);
      f.detectChanges();
      expect(abschluss().classList).not.toContain('einladen');
      sichtbar(true);
      f.detectChanges();
      expect(abschluss().classList).toContain('einladen');
      expect(getrennt).toHaveBeenCalled();
      expect(window.IntersectionObserver).toHaveBeenCalledTimes(1);
    });

    it('leuchtet die Mitte als Stern auf (Animation an ihrer Form), die Punkte zeigen die Hand', () => {
      const f = anlegen();
      document.body.appendChild(f.nativeElement);
      sichtbar(true);
      f.detectChanges();
      const form = (f.nativeElement as HTMLElement).querySelector('.knoten.ist-zentrum .k-form')!;
      const bewegt = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const name = getComputedStyle(form).animationName;
      // Angular haengt dem Namen der Keyframes die Kennung der Komponente an
      if (bewegt) {
        expect(name).toContain('start-netz-einladen');
      } else {
        expect(name).toBe('none');
      }
      expect(getComputedStyle((f.nativeElement as HTMLElement).querySelector('.knoten[data-knoten="k-1"]')!).cursor).toBe('pointer');
      (f.nativeElement as HTMLElement).remove();
    });
  });

  it('die Mitte fuehrt zur Aussage: ein Link fuer Tastatur und Screenreader, Klick und Enter', () => {
    const f = anlegen();
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const mitte = (f.nativeElement as HTMLElement).querySelector<SVGGElement>('.ist-zentrum')!;
    expect(mitte.getAttribute('role')).toBe('link');
    expect(mitte.getAttribute('tabindex')).toBe('0');
    expect(mitte.getAttribute('aria-label')).toContain('Die Mitte');
    expect(mitte.getAttribute('aria-label')).toContain('Enter öffnet ihre Seite');
    mitte.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(navigate).toHaveBeenCalledWith(['/aussage', 'a-1']);
    navigate.calls.reset();
    mitte.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(navigate).toHaveBeenCalledWith(['/aussage', 'a-1']);
  });

  it('ein Punkt hebt sich beim ersten Antippen hervor und fuehrt beim zweiten zu seiner Seite', () => {
    const f = anlegen();
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const punkt = (f.nativeElement as HTMLElement).querySelector<SVGGElement>('.knoten[data-knoten="k-1"]')!;
    punkt.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    f.detectChanges();
    expect(navigate).not.toHaveBeenCalled();
    expect((f.nativeElement as HTMLElement).querySelector('.wahl-karte')?.textContent).toContain('Öffnen');
    punkt.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(navigate).toHaveBeenCalledWith(['/beitrag', 'k-1']);
  });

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
    const f = TestBed.createComponent(StartNetzVollComponent);
    let leer = false;
    f.componentInstance.leer.subscribe(() => (leer = true));
    f.componentRef.setInput('aussage', { id: 'a-9', text: 'Andere' });
    f.detectChanges();
    expect(leer).toBeTrue();
    expect(f.nativeElement.querySelector('.abschluss')).toBeNull();
  });
});
