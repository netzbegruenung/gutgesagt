import { restHoehe } from './start-netz.component';

describe('StartNetzComponent: Wegfallen ohne Rutschen (restHoehe)', () => {
  it('außer Sicht fällt der ganze Platz weg', () => {
    // 400 hoch, darunter noch 1000 Seite: das Fenster steht weit darüber
    expect(restHoehe(400, 500, 800, 2700)).toBe(0);
  });

  it('ganz oben auf der Seite kann nichts rutschen', () => {
    expect(restHoehe(400, 0, 800, 1000)).toBe(0);
  });

  it('am Seitenende bleibt so viel, wie sonst die Rollposition kappte; der Rest löst sich beim Rollen', () => {
    // Fenster unten am Ende: Fehlen 400 px, rutschte alles 400 px
    expect(restHoehe(400, 1200, 800, 2000)).toBe(400);
    // 150 px nach oben gerollt: 150 px dürfen weg
    expect(restHoehe(400, 1050, 800, 2000)).toBe(250);
  });
});
