import { FormControl, FormGroup } from '@angular/forms';

import { Vorbefuellen } from './vorbefuellen';

describe('Vorbefuellen aus dem Fund', () => {
  let form: FormGroup;
  let ausFund: Vorbefuellen;

  beforeEach(() => {
    form = new FormGroup({ title: new FormControl(''), references: new FormControl<unknown[]>([]) });
    ausFund = new Vorbefuellen(form);
  });

  it('füllt leere Felder', () => {
    ausFund.einsetzen({ title: 'Satz', references: [1] });

    expect(form.value).toEqual({ title: 'Satz', references: [1] });
  });

  it('lässt Eigenes stehen, auch wenn es per patchValue kam (pristine)', () => {
    form.patchValue({ title: 'Eigener', references: [2] });

    ausFund.einsetzen({ title: 'Satz', references: [1] });

    expect(form.value).toEqual({ title: 'Eigener', references: [2] });
  });

  it('füllt ein von der Person geleertes Feld nicht wieder', () => {
    ausFund.einsetzen({ title: 'Satz' });
    form.get('title')!.setValue('');
    form.get('title')!.markAsDirty();

    ausFund.einsetzen({ title: 'Satz' });

    expect(form.value.title).toBe('');
  });

  it('ersetzt, was es selbst oder das Formular eingesetzt hat', () => {
    ausFund.einsetzen({ title: 'Satz 1', references: [1] });
    ausFund.einsetzen({ title: 'Satz 2', references: [] });
    expect(form.value).toEqual({ title: 'Satz 2', references: [] });

    form.patchValue({ title: 'Aus dem Text' });
    ausFund.einsetzen({ title: 'Satz 3' }, { title: 'Aus dem Text' });
    expect(form.value.title).toBe('Satz 3');
  });
});
