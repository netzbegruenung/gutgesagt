import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, Router, Routes } from '@angular/router';
import { AuthGuard, MIT_KONTO_VORSCHAU } from './auth/auth.guard';
import { mitKontoVorschauGuard } from './mit-konto/mit-konto.guard';
import { RedaktionGuard } from './auth/redaktion.guard';
import { AdminGuard } from './auth/admin.guard';
import { PublicGuard, sitzungNebenher } from './auth/public.guard';
import { ShareTargetGuard } from './share-target/share-target.guard';
import { abkuerzungGuard } from './abkuerzung/abkuerzung.guard';
import { probierenGuard } from './probieren/probieren.guard';
import {
    gespeichertEltern,
    vonBraunbrocken,
    hierFehltEltern,
    themaAus,
    vonHierFehltEineAntwort,
} from './beitragsformular/beitrag-gespeichert/gespeichert-adresse';
import { ROUTES } from './shared/constants/app.constants';
import { startGuard } from './start-einfach/start.guard';
import { ohneSuchtextZumStart } from './result-view/ohne-suchtext.guard';
import { SUCHTEXT_PARAM } from './shared/formular-adresse';
import { EINWURF_PARAM, alteEinwurfAdresseUmleiten } from './destillieren/einwurf-adresse';
import { netzVorab } from './netz/netz-vorab';

/**
 * Das Ziel des Zurueck-Pfeils: eine Ebene hoeher in der Hierarchie, nicht der
 * letzte Schritt der History. Entweder ein fester Pfad oder - wo das Ziel vom
 * Kontext abhaengt - eine Funktion ueber den Snapshot der Route.
 *
 * Der Pfeil im Kopf liest das ueber NavigationService.goBack(); das System-Zurueck
 * (Browser, Android-Geste) bleibt davon unberuehrt und folgt weiter der History.
 */
export type ElternZiel = string | ((snapshot: ActivatedRouteSnapshot) => string | unknown[]);

/**
 * Query-Parameter, die einen Unter-Screen auf derselben Seite bezeichnen
 * (``data.schliesst``). Ist einer davon gesetzt, schliesst der Pfeil zuerst ihn,
 * statt die Seite zu verlassen - erst der zweite Tipp geht eine Ebene hoch.
 *
 * Derzeit traegt keine Route das: Der einzige Nutzer war ``?form=`` auf
 * /contribute, und die Formulare sind inzwischen eigene Seiten. Die Mechanik im
 * NavigationService bleibt fuer den naechsten Unter-Screen.
 */
export type SchliesstParameter = string[];

/**
 * Beitragsformulare: Aus dem Destillier-Ablauf heraus fuehrt der Pfeil zurueck zum
 * Einwurf, vom Weg „Antworten“ an einem Braunbrocken in den Fangkorb, sonst auf die
 * Beitragen-Seite.
 */
function formularEltern(snapshot: ActivatedRouteSnapshot): string | unknown[] {
  const einwurfId = snapshot.queryParamMap.get(EINWURF_PARAM);
  if (einwurfId) {
    return ['/destillieren', einwurfId];
  }
  if (vonBraunbrocken(snapshot.queryParamMap)) {
    return ROUTES.RAW_INPUT_LIST;
  }
  return vonHierFehltEineAntwort(snapshot.queryParamMap) ? hierFehltEltern(snapshot.queryParamMap) : '/mitschreiben/fund';
}

/** Aussage: von der Themenseite (?thema=) zurueck zum Thema, sonst zur Suche. */
function aussageEltern(snapshot: ActivatedRouteSnapshot): string {
  const thema = themaAus(snapshot.queryParamMap);
  return thema ? `${ROUTES.THEMA}/${thema}` : '/search';
}

/**
 * Einwerfen: Der Pfeil fuehrt auf die Beitragen-Seite - dort steht das Einwerfen als
 * erster Schritt der Kette, und von dort kommt der haeufigste Weg hierher (Kachel,
 * Menue, Knopf im Kopf).
 *
 * Ausnahme ist der FAB im Fangkorb: Wer dort einwirft, will zurueck in die Liste, in
 * der der Einwurf gleich liegt. Der FAB sagt das ueber ``?von=fangkorb``
 * (zumEinwerfen in fangkorb.component.ts).
 */
function einwerfenEltern(snapshot: ActivatedRouteSnapshot): string {
  return snapshot.queryParamMap.get('von') === 'fangkorb' ? '/fangkorb' : '/mitschreiben/fund';
}

/**
 * Alte Adressen der Seite „Meine Beiträge“ (/contributions?tab=…) gehen an ihre neuen Orte;
 * ohne Tab oder mit tab=aussagen bleibt es bei der Seite. Übrige Query-Parameter bleiben.
 */
const TAB_ZIELE: Record<string, string> = {
    einwuerfe: '/mitschreiben/fund',
    gemerkt: '/search',
    spickzettel: '/ueben',
};

export const alteTabsWeiterleiten = (route: ActivatedRouteSnapshot) => {
    const tab = route.queryParamMap.get('tab');
    const ziel = tab ? TAB_ZIELE[tab] : undefined;
    if (!ziel) {
        return true;
    }
    const { tab: _tab, ...rest } = route.queryParams;
    return inject(Router).createUrlTree([ziel], {
        queryParams: tab === 'spickzettel' ? { ...rest, tab } : rest,
        fragment: tab === 'gemerkt' ? 'gemerkt' : undefined,
    });
};

export const routes: Routes = [
    {
        path: 'search',
        loadComponent: () => import('./search-view/search-view.component').then(m => m.SearchViewComponent),
        canActivate: [startGuard]
        // Die Startseite selbst hat kein Elternziel und keinen Pfeil.
    },
    {
        path: 'result',
        loadComponent: () => import('./result-view/result-view.component').then(m => m.ResultViewComponent),
        canActivate: [sitzungNebenher, ohneSuchtextZumStart],
        // Auch /result?searchQuery=x -> /result ohne Text geht auf den Start (#642).
        // Nur dann: Sonst liefe auch die Sitzungspruefung bei jeder neuen Suche erneut (check-session).
        runGuardsAndResolvers: (_von, nach) => !nach.queryParamMap.get(SUCHTEXT_PARAM)?.trim(),
        data: { parent: '/search' }
    },
    // Alte Adresse der Beitragen-Seite: Die umgebaute Seite heißt jetzt Fund (Bau 2); Query-Parameter bleiben.
    { path: 'contribute', redirectTo: '/mitschreiben/fund', pathMatch: 'full' },
    {
        // Landung der Perle Mitschreiben (Bau 2)
        path: 'mitschreiben',
        loadComponent: () => import('./mitschreiben/mitschreiben-landung.component').then(m => m.MitschreibenLandungComponent),
        canActivate: [AuthGuard],
        data: { [MIT_KONTO_VORSCHAU]: true, parent: '/search' }
    },
    {
        // Fund-Seite, gleiche Guards
        path: 'mitschreiben/fund',
        loadComponent: () => import('./mitschreiben/mitschreiben-fund.component').then(m => m.MitschreibenFundComponent),
        canActivate: [AuthGuard],
        data: { [MIT_KONTO_VORSCHAU]: true, parent: '/search' }
    },
    {
        path: 'einwerfen',
        loadComponent: () => import('./einwerfen/einwerfen.component').then(m => m.EinwerfenComponent),
        canActivate: [AuthGuard],
        data: { [MIT_KONTO_VORSCHAU]: true, parent: einwerfenEltern }
    },
    {
        path: 'fangkorb',
        loadComponent: () => import('./fangkorb/fangkorb.component').then(m => m.FangkorbComponent),
        canActivate: [AuthGuard],
        data: { [MIT_KONTO_VORSCHAU]: true, parent: '/search' }
    },
    {
        // Ohne ID: oeffnet den naechsten offenen Einwurf oder zeigt "Hier wartet gerade nichts."
        path: 'destillieren',
        loadComponent: () => import('./destillieren/destillieren.component').then(m => m.DestillierenComponent),
        canActivate: [AuthGuard],
        data: { parent: '/fangkorb' }
    },
    {
        path: 'destillieren/:id',
        loadComponent: () => import('./destillieren/destillieren.component').then(m => m.DestillierenComponent),
        canActivate: [AuthGuard],
        data: { parent: '/fangkorb' }
    },
    {
        path: 'contributions',
        loadComponent: () => import('./meine-beitraege/meine-beitraege.component').then(m => m.MeineBeitraegeComponent),
        canActivate: [alteTabsWeiterleiten, AuthGuard],
        data: { parent: '/search' }
    },
    {
        // Spielgefuehl, Meilensteine, Punkte, Rangliste und „Meine Teams“ als eigene Seite (Sebastian
        // 01.12.); ?tab= waehlt den Reiter (FORTSCHRITT_TAB_PARAM: rangliste, teams, meilensteine;
        // punkte fuehrt zu rangliste).
        path: 'fortschritt',
        loadComponent: () => import('./fortschritt/fortschritt.component').then(m => m.FortschrittComponent),
        canActivate: [AuthGuard],
        data: { parent: '/search' }
    },
    {
        // Die Varianten eines Beitrags (#356), Ziel von "N Varianten" an der Karte;
        // auch fuer Besucher, die die Karte in der Suche sehen.
        path: 'varianten/:id',
        loadComponent: () => import('./varianten/varianten.component').then(m => m.VariantenComponent),
        canActivate: [PublicGuard],
        data: { parent: '/search' }
    },
    // Kontern-Häppchen der Woche (Schalter haeppchen) wohnen jetzt unter Üben; Query-Parameter bleiben.
    { path: 'haeppchen', redirectTo: '/ueben', pathMatch: 'full' },
    {
        // Landung der Perle Üben (Bau 3): ohne Konto, Tipp nur im Browser.
        path: 'ueben',
        loadComponent: () => import('./ueben/ueben.component').then(m => m.UebenComponent),
        canActivate: [PublicGuard],
        data: { parent: '/search' }
    },
    {
        // Übung einreichen (Schalter uebung_einreichen)
        path: 'ueben/einreichen',
        loadComponent: () => import('./uebung-einreichen/uebung-einreichen.component').then(m => m.UebungEinreichenComponent),
        canActivate: [AuthGuard],
        data: { parent: '/ueben' }
    },
    {
        // Rolle Redaktion oder Admin
        path: 'redaktion',
        loadComponent: () => import('./uebung-einreichen/redaktion.component').then(m => m.RedaktionComponent),
        canActivate: [RedaktionGuard],
        data: { parent: '/search' }
    },
    {
        // Probiermodus nach dem Anmelden (Jura-Akte 09.12.2026, Bedingung 5): je Entwurf
        // „Veröffentlichen“ oder „Verwerfen“, erst nach den Einwilligungen
        path: 'probieren/uebernehmen',
        loadComponent: () => import('./probieren/probe-uebernehmen.component').then(m => m.ProbeUebernehmenComponent),
        canActivate: [AuthGuard],
        data: { parent: '/search' }
    },
    {
        // Probiermodus „Ausprobieren“ (Schalter probiermodus): ohne Konto, nur im Tab, keine
        // Anfrage an den Server; der Guard prüft Schalter und Anmeldung
        path: 'probieren',
        loadComponent: () => import('./probieren/probieren.component').then(m => m.ProbierenComponent),
        canActivate: [probierenGuard],
        data: { parent: '/search' }
    },
    {
        path: 'probieren/:ansicht',
        loadComponent: () => import('./probieren/probieren.component').then(m => m.ProbierenComponent),
        canActivate: [probierenGuard],
        data: { parent: '/probieren' }
    },
    {
        // Anregungen (#804, Schalter anregungen): ohne Konto lesbar, die Seite prüft den Schalter selbst
        path: 'anregungen',
        loadComponent: () => import('./anregungen/anregungen.component').then(m => m.AnregungenComponent),
        canActivate: [PublicGuard],
        data: { parent: '/search' }
    },
    {
        // Konter-Probe (#786): ohne Konto spielbar (Basisfunktion seit dem Schalter-Umbau).
        path: 'konter-probe',
        loadComponent: () => import('./konter-probe/konter-probe.component').then(m => m.KonterProbeComponent),
        canActivate: [PublicGuard],
        data: { parent: '/search' }
    },
    {
        path: 'hier-fehlt-eine-antwort',
        loadComponent: () => import('./hier-fehlt-eine-antwort/hier-fehlt-eine-antwort.component').then(m => m.HierFehltEineAntwortComponent),
        canActivate: [AuthGuard],
        data: { parent: '/search' }
    },
    {
        // Themen-Runde (Schalter sortierrunde): Aussagen ohne Thema zuordnen
        path: 'sortieren',
        loadComponent: () => import('./sortierrunde/sortierrunde.component').then(m => m.SortierrundeComponent),
        canActivate: [AuthGuard],
        data: { parent: '/mitschreiben/fund' }
    },
    {
        // Themenseite: Ziel der Themenkarten auf der Startseite (22.12.2026)
        path: 'thema/:schluessel',
        loadComponent: () => import('./thema/thema-seite.component').then(m => m.ThemaSeiteComponent),
        canActivate: [PublicGuard],
        data: { parent: '/search' }
    },
    // Gartenansicht (#783): fuer alle, Besucher sehen nur Zahlen (Schalter gartenansicht)
    {
        path: 'garten',
        loadComponent: () => import('./garten/gartenansicht.component').then(m => m.GartenansichtComponent),
        canActivate: [PublicGuard],
        data: { parent: '/search' }
    },
    // Diese Routen lesen ?einwurf= (Formular, Ergebnisseite, beim Bild-Formular nur der
    // Pfeil); alteEinwurfAdresseUmleiten schreibt aeltere Adressen vorher um
    // (destillieren/einwurf-adresse.ts).
    {
        path: 'workflow/add-commentary',
        loadComponent: () => import('./add-commentary-workflow/add-commentary-workflow.component').then(m => m.AddCommentaryWorkflowComponent),
        canActivate: [alteEinwurfAdresseUmleiten, AuthGuard],
        data: { parent: formularEltern }
    },
    {
        // Nach dem Speichern; der Pfeil fuehrt dorthin, woher das Formular kam, nicht zurueck hinein.
        path: 'workflow/add-commentary/gespeichert/:id',
        loadComponent: () => import('./beitragsformular/beitrag-gespeichert/beitrag-gespeichert.component').then(m => m.BeitragGespeichertComponent),
        canActivate: [alteEinwurfAdresseUmleiten, AuthGuard],
        data: { parent: gespeichertEltern, typ: 'commentary' }
    },
    {
        path: 'workflow/add-generictext/gespeichert/:id',
        loadComponent: () => import('./beitragsformular/beitrag-gespeichert/beitrag-gespeichert.component').then(m => m.BeitragGespeichertComponent),
        canActivate: [alteEinwurfAdresseUmleiten, AuthGuard],
        data: { parent: gespeichertEltern, typ: 'generictext' }
    },
    {
        path: 'workflow/add-generictext',
        loadComponent: () => import('./add-generictext-workflow/add-generictext-workflow.component').then(m => m.AddGenerictextWorkflowComponent),
        canActivate: [alteEinwurfAdresseUmleiten, AuthGuard],
        data: { parent: formularEltern }
    },
    {
        path: 'workflow/add-post',
        loadComponent: () => import('./add-post-workflow/add-post-workflow.component').then(m => m.AddPostWorkflowComponent),
        canActivate: [alteEinwurfAdresseUmleiten, AuthGuard],
        data: { parent: formularEltern }
    },
    {
        path: 'workflow/add-post/gespeichert/:id',
        loadComponent: () => import('./beitragsformular/beitrag-gespeichert/beitrag-gespeichert.component').then(m => m.BeitragGespeichertComponent),
        canActivate: [alteEinwurfAdresseUmleiten, AuthGuard],
        data: { parent: gespeichertEltern, typ: 'post' }
    },
    {
        path: 'workflow/add-image/gespeichert/:id',
        loadComponent: () => import('./beitragsformular/beitrag-gespeichert/beitrag-gespeichert.component').then(m => m.BeitragGespeichertComponent),
        canActivate: [alteEinwurfAdresseUmleiten, AuthGuard],
        data: { parent: gespeichertEltern, typ: 'image' }
    },
    {
        path: 'workflow/add-image',
        loadComponent: () => import('./add-image-workflow/add-image-workflow.component').then(m => m.AddImageWorkflowComponent),
        canActivate: [alteEinwurfAdresseUmleiten, AuthGuard],
        data: { parent: formularEltern }
    },
    {
        // Ziel des Android-Teilen-Menues (share_target im Manifest).
        //
        // Der Guard leitet ohne Zwischenseite auf /einwerfen weiter und legt die
        // geteilten Daten unterwegs ab; die Komponente hier wird nur gerendert,
        // wenn ?debug in der Adresse steht. Dass die Route ueberhaupt eine
        // Komponente hat, ist also der Diagnose-Fall, nicht der Normalfall.
        //
        // Ohne AuthGuard: den stellt /einwerfen, und weil die Nutzlast im
        // sessionStorage liegt statt in der Adresse, ueberlebt sie den Umweg
        // ueber /login von selbst.
        path: 'teilen',
        canActivate: [ShareTargetGuard],
        loadComponent: () => import('./share-target-debug/share-target-debug.component').then(m => m.ShareTargetDebugComponent),
        data: { parent: '/einwerfen' }
    },
    {
        // App-Abkuerzungen (shortcuts im Manifest, #757): Der Guard leitet immer weiter,
        // unbekannte Namen auf die Startseite. Keine Komponente.
        path: 'abkuerzung/:name',
        canActivate: [abkuerzungGuard],
        children: []
    },
    {
        // Was ein Konto bringt, fuer Besucher vor der Anmeldung (Entscheidung 17.11.): Ziel des
        // AuthGuard an den Einstiegen ins Mitmachen (MIT_KONTO_VORSCHAU) und, mit
        // ?ansicht=rundgang, der Rundgang Selbst beitragen ohne Konto. Angemeldete gehen
        // gleich auf ?ziel=.
        path: 'mit-konto',
        loadComponent: () => import('./mit-konto/mit-konto.component').then(m => m.MitKontoComponent),
        canActivate: [mitKontoVorschauGuard],
        data: { parent: '/search' }
    },
    {
        path: 'login',
        loadComponent: () => import('./login/login-selector.component').then(m => m.LoginSelectorComponent),
        data: { parent: '/search' }
    },
    {
        path: 'login/managed',
        loadComponent: () => import('./login/login.component').then(m => m.LoginComponent),
        data: { parent: '/login' }
    },
    {
        // Ziel des Links in der Mail "Passwort festlegen": startet gleich die Anmeldung.
        // Die volle Adresse steht in den Valid Redirect URIs des Clients (ANMELDEN_PFAD in
        // infrastructure/keycloak_konten.py).
        path: 'einladung/anmelden',
        loadComponent: () => import('./einladung/einladung-anmelden.component').then(m => m.EinladungAnmeldenComponent),
        data: { parent: '/search' }
    },
    {
        // Begruessung nach dem ersten Anmelden ueber eine Einladung ohne Team (UX-Review 25.11.)
        path: 'willkommen',
        loadComponent: () => import('./einladung/willkommen.component').then(m => m.WillkommenComponent),
        canActivate: [AuthGuard],
        data: { parent: '/search' }
    },
    {
        // Einladung einloesen (#429); der Code steht hinter #, siehe einladungslink.
        path: 'einladung',
        loadComponent: () => import('./einladung/einladung.component').then(m => m.EinladungComponent),
        canActivate: [PublicGuard],
        data: { parent: '/search' }
    },
    {
        path: 'about',
        loadComponent: () => import('./about/about.component').then(m => m.AboutComponent),
        canActivate: [PublicGuard],
        data: { parent: '/search' }
    },
    {
        path: 'impressum',
        loadComponent: () => import('./impressum/impressum.component').then(m => m.ImpressumComponent),
        canActivate: [PublicGuard],
        data: { parent: '/search' }
    },
    {
        path: 'datenschutz',
        loadComponent: () => import('./datenschutz/datenschutz.component').then(m => m.DatenschutzComponent),
        canActivate: [PublicGuard],
        data: { parent: '/search' }
    },
    {
        path: 'nutzungsbedingungen',
        loadComponent: () => import('./nutzungsbedingungen/nutzungsbedingungen.component').then(m => m.NutzungsbedingungenComponent),
        canActivate: [PublicGuard],
        data: { parent: '/search' }
    },
    {
        // Abmeldelink der Update-Mail: ohne Anmeldung, das Token steht hinter "#t="
        path: 'update-mail/abbestellen',
        loadComponent: () => import('./update-mail-abbestellen/update-mail-abbestellen.component').then(m => m.UpdateMailAbbestellenComponent),
        canActivate: [PublicGuard],
        data: { parent: '/search' }
    },
    {
        // Art.-9-Einwilligung (#489): einwilligen nach dem ersten Anmelden, spaeter
        // Stand ansehen und widerrufen (Profilmenue "Datenschutz-Einstellungen", #644).
        path: 'einwilligung',
        loadComponent: () => import('./einwilligung/einwilligung.component').then(m => m.EinwilligungComponent),
        canActivate: [AuthGuard],
        data: { parent: '/search' }
    },
    {
        // Eigene Texte vor Widerruf-Ende und Konto-Löschen ("Was soll ganz weg?"), ohne Einwilligung
        path: 'einwilligung/texte',
        loadComponent: () => import('./eigene-texte/eigene-texte.component').then(m => m.EigeneTexteComponent),
        canActivate: [AuthGuard],
        data: { parent: '/einwilligung' }
    },
    {
        // Die Kinder erben das Elternziel: goBack sucht vom tiefsten Snapshot
        // aufwaerts, bis es eines findet.
        path: 'admin',
        loadComponent: () => import('./admin/admin-layout.component').then(m => m.AdminLayoutComponent),
        canActivate: [AdminGuard],
        data: { parent: '/search' },
        children: [
            {
                path: 'dashboard',
                loadComponent: () => import('./admin/mvp-dashboard/mvp-dashboard.component').then(m => m.MvpDashboardComponent)
            },
            {
                path: 'moderation',
                loadComponent: () => import('./admin/content-moderation/content-moderation.component').then(m => m.ContentModerationComponent)
            },
            {
                path: 'themen',
                loadComponent: () => import('./admin/themen-zuordnen/themen-zuordnen.component').then(m => m.ThemenZuordnenComponent)
            },
            {
                // Kontern-Häppchen und Aktionen, früher Saal-Sprüche (Sebastian 09.12.2026: eigene Seite)
                path: 'haeppchen',
                loadComponent: () => import('./admin/haeppchen-pflege/haeppchen-pflege.component').then(m => m.HaeppchenPflegeComponent)
            },
            {
                path: 'schalter',
                loadComponent: () => import('./admin/schalter/schalter.component').then(m => m.SchalterComponent)
            },
            {
                // Eigene Seiten statt Karten in der Übersicht (01.12.); die Übersicht zeigt Kurzkacheln
                path: 'einladungen',
                loadComponent: () => import('./admin/einladungen/einladungen.component').then(m => m.EinladungenComponent)
            },
            {
                // Update-Mail (Schalter update_mail): schreiben, Vorschau, Test, Versand
                path: 'update-mail',
                loadComponent: () => import('./admin/update-mail/update-mail.component').then(m => m.UpdateMailAdminComponent)
            },
            {
                // Zwei Konten einer Person zusammenführen (nur auf ihren Wunsch)
                path: 'konten',
                loadComponent: () => import('./admin/konten-zusammenfuehren/konten-zusammenfuehren.component').then(m => m.KontenZusammenfuehrenComponent)
            },
            {
                path: 'links',
                loadComponent: () => import('./admin/herkunft-pruefen/herkunft-pruefen.component').then(m => m.HerkunftPruefenComponent)
            },
            {
                path: '',
                redirectTo: 'dashboard',
                pathMatch: 'full'
            }
        ]
    },
    { path: '', redirectTo: '/search', pathMatch: 'full' }, // Default route
    {
        // Nach der Startseiten-Weiterleitung: Der Rahmen hat den leeren Pfad und wuerde sonst "/" fangen.
        // Beitrags- und Aussageseite in einem Rahmen, der das Netz traegt (netz/netz-rahmen):
        // Wechsel zwischen ihnen tauschen nur den Inhalt, das Netz bleibt und gleitet um.
        // PublicGuard am Rahmen: Die Sitzung prueft der Einstieg einmal (check-session), nicht
        // jeder Schritt im Netz (wie /result, #642); die Seiten sind oeffentlich.
        path: '',
        loadComponent: () => import('./netz/netz-rahmen.component').then(m => m.NetzRahmenComponent),
        canActivate: [PublicGuard],
        children: [
            {
                // Die eigene Adresse eines Beitrags, fuer alle Beitragstypen (#300). Oeffentlich
                // wie die Suche: Sichtbare Beitraege koennen auch Besucher finden und kopieren.
                path: 'beitrag/:id',
                loadComponent: () => import('./beitrag-ansicht/beitrag-ansicht.component').then(m => m.BeitragAnsichtComponent),
                resolve: { vorab: netzVorab },
                data: { parent: '/search' }
            },
            {
                // Die eigene Seite einer Aussage mit bester Antwort, Merkmalen und Netz (Schalter
                // detail_netz); bei Schalter aus "nicht verfuegbar". Oeffentlich wie die Suche.
                path: 'aussage/:id',
                loadComponent: () => import('./netz/aussage-ansicht.component').then(m => m.AussageAnsichtComponent),
                resolve: { vorab: netzVorab },
                data: { parent: aussageEltern }
            },
        ]
    },
    { path: '**', redirectTo: '/search' } // Fallback route - redirect to search for anonymous users
];
