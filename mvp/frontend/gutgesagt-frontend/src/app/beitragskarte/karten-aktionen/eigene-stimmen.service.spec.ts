import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { AuthService } from '../../auth/auth.service';
import { VotingService } from '../../services/voting.service';
import { EigeneStimmenService } from './eigene-stimmen.service';

describe('EigeneStimmenService', () => {
  let batch: jasmine.Spy;

  beforeEach(() => {
    batch = jasmine.createSpy('getUserVotesBatch').and.returnValue(of({ b1: 'like' }));
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { getUserInfo: () => ({ isAuthenticated: true, userId: 'kim-1' }) } },
        { provide: VotingService, useValue: { getUserVotesBatch: batch } },
      ],
    });
  });

  it('fragt alle Karten eines Durchlaufs in einer Anfrage ab', async () => {
    const service = TestBed.inject(EigeneStimmenService);
    const antworten: unknown[] = [];
    service.laden('b1').subscribe((s) => antworten.push(s));
    service.laden('b2').subscribe((s) => antworten.push(s));
    await Promise.resolve();
    expect(batch).toHaveBeenCalledOnceWith(['b1', 'b2']);
    expect(antworten).toEqual(['like', null]);
  });

  it('fragt nicht mehr, wenn die App im selben Durchlauf endet (NG0205)', async () => {
    TestBed.inject(EigeneStimmenService).laden('b1').subscribe();
    TestBed.resetTestingModule();
    await Promise.resolve();
    expect(batch).not.toHaveBeenCalled();
  });
});
