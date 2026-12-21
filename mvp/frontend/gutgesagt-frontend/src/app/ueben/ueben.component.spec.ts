import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { HaeppchenGeraet } from '../haeppchen/haeppchen-geraet';

import { FunktionenService } from '../services/funktionen.service';
import { HAEPPCHEN_GERAET } from '../shared/geraetespeicher-schalter';
import { UEBEN_TAB_PARAM, UebenComponent } from './ueben.component';

@Component({ selector: 'app-haeppchen', standalone: true, template: '<p data-testid="haeppchen-stub">Häppchen</p>' })
class HaeppchenStub {}
@Component({ selector: 'app-spickzettel-reiter', standalone: true, template: '<p data-testid="spick-stub">Spickzettel</p>' })
class SpickStub {}

describe('UebenComponent: Üben mit zwei Reitern, ohne Schrittreihe', () => {
  let fixture: ComponentFixture<UebenComponent>;
  let el: HTMLElement;
  let query: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let navigiert: jasmine.Spy;

  let eintraege: ReturnType<typeof signal<number>>;

  function starten(opt: { tab?: string; schalter?: boolean; speicher?: boolean; eintraege?: number } = {}): void {
    eintraege = signal(opt.eintraege ?? 1);
    query = new BehaviorSubject(convertToParamMap(opt.tab ? { [UEBEN_TAB_PARAM]: opt.tab } : {}));
    TestBed.overrideComponent(UebenComponent, { set: { imports: [HaeppchenStub, SpickStub] } });
    TestBed.configureTestingModule({
      imports: [UebenComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: query.asObservable(), snapshot: { queryParamMap: query.value } } },
        { provide: FunktionenService, useValue: { an: () => signal(opt.schalter ?? true) } },
        { provide: HAEPPCHEN_GERAET, useValue: opt.speicher ?? true },
        { provide: HaeppchenGeraet, useValue: { regelnStand: signal(0), regelnImSpickzettel: () => eintraege() } },
      ],
    });
    navigiert = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(UebenComponent);
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  const tabs = () => Array.from(el.querySelectorAll<HTMLButtonElement>('[role="tab"]'));

  it('zeigt Häppchen und Spickzettel als zwei Reiter, Häppchen gewählt, der Spickzettel noch nicht geladen', () => {
    starten();
    expect(tabs().map((t) => t.textContent?.trim())).toEqual(['Häppchen', 'Spickzettel']);
    expect(tabs().map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false']);
    expect(el.querySelector('#ueben-bereich-haeppchen')?.hasAttribute('hidden')).toBeFalse();
    expect(el.querySelector('[data-testid="spick-stub"]')).toBeNull();
    expect(el.querySelector('.pfad')).withContext('keine Schrittreihe').toBeNull();
  });

  it('?tab=spickzettel öffnet den Spickzettel; die Häppchen bleiben im Dokument', () => {
    starten({ tab: 'spickzettel' });
    expect(tabs()[1].getAttribute('aria-selected')).toBe('true');
    expect(el.querySelector('[data-testid="spick-stub"]')).not.toBeNull();
    expect(el.querySelector('#ueben-bereich-haeppchen')?.hasAttribute('hidden')).toBeTrue();
    expect(el.querySelector('[data-testid="haeppchen-stub"]')).not.toBeNull();
  });

  it('ein Tipp auf den Reiter wechselt in der Adresse; Häppchen steht nicht darin', () => {
    starten();
    tabs()[1].click();
    expect(navigiert.calls.mostRecent().args[1].queryParams).toEqual({ [UEBEN_TAB_PARAM]: 'spickzettel' });
    query.next(convertToParamMap({ [UEBEN_TAB_PARAM]: 'spickzettel' }));
    fixture.detectChanges();
    tabs()[0].click();
    expect(navigiert.calls.mostRecent().args[1].queryParams).toEqual({ [UEBEN_TAB_PARAM]: null });
  });

  it('Pfeiltaste wechselt den Reiter, nur der gewählte ist ein Tab-Stopp', () => {
    starten();
    expect(tabs().map((t) => t.tabIndex)).toEqual([0, -1]);
    tabs()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(navigiert.calls.mostRecent().args[1].queryParams).toEqual({ [UEBEN_TAB_PARAM]: 'spickzettel' });
  });

  it('ohne Spickzettel (Schalter aus oder Speicher gesperrt) gibt es nur die Häppchen, ohne Reiterzeile', () => {
    starten({ schalter: false, tab: 'spickzettel' });
    expect(tabs().length).toBe(0);
    expect(el.querySelector('#ueben-bereich-haeppchen')?.hasAttribute('hidden')).toBeFalse();
    expect(el.querySelector('[data-testid="spick-stub"]')).toBeNull();
  });

  it('ohne Eintrag gibt es keinen Reiter „Spickzettel“, nur die Häppchen', () => {
    starten({ eintraege: 0 });
    expect(tabs().length).toBe(0);
    expect(el.querySelector('#ueben-bereich-haeppchen')?.hasAttribute('hidden')).toBeFalse();
    expect(el.querySelector('[data-testid="spick-stub"]')).toBeNull();
  });

  it('der Direktlink ?tab=spickzettel ohne Eintrag zeigt einen Leerzustand mit dem Weg zu den Häppchen', () => {
    starten({ tab: 'spickzettel', eintraege: 0 });
    expect(tabs().length).toBe(0);
    expect(el.querySelector('[data-testid="spick-stub"]')).toBeNull();
    expect(el.querySelector('[data-testid="spick-leer"]')?.textContent).toContain('Noch nichts gemerkt');
    (el.querySelector('.leer-knopf') as HTMLButtonElement).click();
    expect(navigiert.calls.mostRecent().args[1].queryParams).toEqual({ [UEBEN_TAB_PARAM]: null });
  });
});
