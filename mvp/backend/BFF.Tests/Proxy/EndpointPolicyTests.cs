using Xunit;
using BFF.Proxy;

namespace BFF.Tests.Proxy;

/// <summary>
/// Die Mengen aus EndpointPolicy entscheiden, ob ein Pfad ohne Anmeldung erreichbar ist
/// (AllowAnonymous) und ob er am Rand ueberhaupt durchgelassen wird (Blocked).
///
/// Der wichtigste Test hier ist der auf den Query-String: alle vier fruheren Listen
/// haben mit Contains gearbeitet, womit ein angehaengtes "?next=/api/v1/search/" den
/// Auth-Gate geoeffnet haette.
/// </summary>
public class EndpointPolicyTests
{
    [Theory]
    [InlineData("/api/v1/search/searchbytext")]
    [InlineData("/api/v1/content/recent")]
    [InlineData("/api/v1/content/recent/fangkorb")]  // Fangkorb diese Woche, nur grobe Zahlen
    [InlineData("/api/v1/content/beitrag/33333333-3333-3333-3333-333333333333")]  // eigene Adresse (#300)
    [InlineData("/api/v1/usage/content/abc/usage")]
    [InlineData("/api/v1/usage/trending")]
    [InlineData("/api/v1/usage/trending/woche")]  // "Diese Woche oft genutzt" (#364)
    [InlineData("/api/v1/usage/punkte/status")]  // Schalter der Punkte (UX-Review B20)
    [InlineData("/api/v1/funktionen")]           // oeffentliche Schalter (#756)
    [InlineData("/api/v1/saisons/aktuell")]      // Saisonbalken, nur Summen (#782)
    [InlineData("/api/v1/konter-probe")]         // Konter-Probe ohne Konto (#786)
    [InlineData("/api/v1/anregungen")]           // Anregungen, nur lesend (#804)
    [InlineData("/api/v1/update-mail/abbestellen")] // Abmeldelink der Update-Mail
    [InlineData("/api/v1/update-mail/datenschutz")] // Absatz der Datenschutzerklaerung
    [InlineData("/api/v1/merkliste/datenschutz")]   // Absatz der Datenschutzerklaerung
    [InlineData("/api/v1/spickzettel/datenschutz")] // Absatz der Datenschutzerklaerung
    [InlineData("/api/v1/blockieren/datenschutz")]  // Absatz der Datenschutzerklaerung
    [InlineData("/api/v1/uebung-wunsch/stand")]  // "Das will ich": Stand, Zahl ab 5
    [InlineData("/api/v1/uebung-einreichen/stand")]  // Absatz der Datenschutzerklaerung
    [InlineData("/api/v1/saal-spruch/heute")]    // Saal-Spruch, nur Text
    [InlineData("/api/v1/haeppchen/woche")]      // Kontern-Haeppchen, nur Uebungstext
    [InlineData("/api/v1/haeppchen/gezaehlt")]   // Wochenzahl geuebter Haeppchen (#935)
    [InlineData("/api/v1/moderation/report")]
    [InlineData("/api/v1/metrics/getmetrics")]   // Bestandszaehler der Startseite
    [InlineData("/api/v1/metrics/getMetrics")]   // Schreibweise darf keine Rolle spielen
    [InlineData("/api/v1/feedback/senden")]      // Feedback auch von Besuchern
    [InlineData("/api/v1/suchrueckmeldung/senden")]  // Suchrueckmeldung auch von Besuchern
    [InlineData("/api/v1/einladungen/pruefen")]  // Einladung oeffnen, noch ohne Konto (#429)
    [InlineData("/api/v1/einladungen/einloesen")]
    [InlineData("/api/v1/varianten/0b8f6c1e-3d2a-4f5b-9c7e-1a2b3c4d5e6f")]  // "N Varianten" (#356)
    [InlineData("/api/v1/statement/aehnliche")]  // "Nicht dabei?" auch fuer Besucher (#642)
    [InlineData("/api/v1/nachbarn/aussage/33333333-3333-3333-3333-333333333333")]  // Netz (detail_netz)
    [InlineData("/api/v1/nachbarn/beitrag/33333333-3333-3333-3333-333333333333")]
    [InlineData("/api/v1/voting/votes/batch")]   // eigene Stimmen der Karten, ohne Anmeldung {}
    public void IsAnonymousAllowed_TrueForPublicPaths(string path)
    {
        Assert.True(EndpointPolicy.IsAnonymousAllowed(path));
    }

    [Theory]
    [InlineData("/api/v1/statement/addstatement")]
    [InlineData("/api/v1/statement/searchStatements")]  // nur /aehnliche ist offen (#642)
    [InlineData("/api/v1/statement/aehnlichesuche")]    // Segmentgrenze
    [InlineData("/api/v1/nachbarnliste")]               // Segmentgrenze des Netzes
    [InlineData("/api/v1/contribution/getcontributionsofuser")]
    [InlineData("/api/v1/moderation/reports")]   // Plural: Admin-Liste, nicht /report
    [InlineData("/api/v1/usage/cleanup/run")]
    [InlineData("/api/v1/metrics/mvp-dashboard")]  // admin-only, anders als /getMetrics
    [InlineData("/api/v1/metrics/teamlinks")]      // Dashboard der Bilanz, admin-only
    [InlineData("/api/v1/metrics/haeppchen-wiederkehr")]
    [InlineData("/api/v1/metrics/bilanz/tage")]
    [InlineData("/api/v1/metrics/wochenzahlen")]
    [InlineData("/api/v1/metrics/wochenzahlen/tage")]
    [InlineData("/api/v1/metrics/vorgaenge")]
    [InlineData("/api/v1/metrics/einstieg")]
    [InlineData("/api/v1/feedback")]             // Admin-Liste, anders als /senden
    [InlineData("/api/v1/feedback/11111111-1111-1111-1111-111111111111")]  // erledigt, loeschen (#425)
    [InlineData("/api/v1/suchrueckmeldung")]       // Admin-Liste "Unpassende Treffer"
    [InlineData("/api/v1/suchrueckmeldung/11111111-1111-1111-1111-111111111111")]  // erledigt, loeschen
    [InlineData("/api/v1/einladungen")]          // Verwalten nur fuer Admins (#429)
    [InlineData("/api/v1/einladungen/33333333-3333-3333-3333-333333333333")]
    [InlineData("/api/v1/content/33333333-3333-3333-3333-333333333333")]  // Loeschen durch den Autor
    [InlineData("/api/v1/content/beitraege")]    // Segmentgrenze
    [InlineData("/api/v1/usage/users/me/punkte")]  // nur /punkte/status ist offen (B20)
    [InlineData("/api/v1/usage/punkte/statusx")]   // Segmentgrenze
    [InlineData("/api/v1/aufrufe")]                 // Tageszahlen nur fuer Admins (#761)
    [InlineData("/api/v1/funktionenx")]            // Segmentgrenze (#756)
    [InlineData("/api/v1/konter-probenx")]         // Segmentgrenze (#786)
    [InlineData("/api/v1/anregungenx")]            // Segmentgrenze (#804)
    [InlineData("/api/v1/update-mail/einwilligung")] // nur Abbestellen und der DSE-Stand sind offen
    [InlineData("/api/v1/moderation/update-mail")]  // Admin-Seite der Update-Mail
    [InlineData("/api/v1/blockieren")]             // Liste und Blockieren nur angemeldet; nur der DSE-Stand ist offen
    [InlineData("/api/v1/blockieren/44444444-4444-4444-8444-444444444444")]  // Aufheben
    [InlineData("/api/v1/uebung-wunsch")]          // Stimme nur angemeldet; nur der Stand ist offen
    [InlineData("/api/v1/uebung-einreichen")]      // eigene Uebungen nur angemeldet
    [InlineData("/api/v1/redaktion/uebungen")]     // Rolle Redaktion, prueft der Suchdienst
    [InlineData("/api/v1/moderation/uebung-wuensche")]  // alle Stimmen loeschen, nur Admins
    [InlineData("/api/v1/moderation/schalter")]    // Admin-Seite der Schalter (#708)
    [InlineData("/api/v1/saisons")]                // nur /aktuell ist offen (#782)
    [InlineData("/api/v1/moderation/saisons")]     // Pflege der Saisons, admin-only
    [InlineData("/api/v1/saal-spruch")]            // nur /heute ist offen
    [InlineData("/api/v1/saal-spruch/heutex")]     // Segmentgrenze
    [InlineData("/api/v1/moderation/saal-sprueche")]  // Pflege der Saal-Sprueche, admin-only
    [InlineData("/api/v1/haeppchen")]              // nur /woche und /gezaehlt sind offen
    [InlineData("/api/v1/spickzettel")]            // nur /datenschutz ist offen
    [InlineData("/api/v1/haeppchen/wochex")]       // Segmentgrenze
    [InlineData("/api/v1/moderation/haeppchen")]   // Pflege der Haeppchen, admin-only
    [InlineData("/api/v1/voting/content/33333333-3333-3333-3333-333333333333/like")]  // Abstimmen nur angemeldet
    [InlineData("/api/v1/voting/votes/batchx")]    // Segmentgrenze
    public void IsAnonymousAllowed_FalseForProtectedPaths(string path)
    {
        Assert.False(EndpointPolicy.IsAnonymousAllowed(path));
    }

    [Theory]
    [InlineData("/api/v1/seeding/start")]
    [InlineData("/api/v1/seeding/reset")]
    [InlineData("/api/v1/seeding/stop")]
    [InlineData("/api/v1/seeding/status")]
    [InlineData("/api/v1/test/headers")]
    [InlineData("/metrics")]                     // Betriebskennzahlen des Suchdienstes (#420)
    [InlineData("/METRICS")]
    [InlineData("/api/v1/linkvorschau/beitrag/33333333-3333-3333-3333-333333333333")]  // #360
    [InlineData("/api/v1/linkvorschau/ergebnis")]
    [InlineData("/api/v1/linkvorschau/aussage/33333333-3333-3333-3333-333333333333")]
    [InlineData("/api/v1/stats")]                // Betriebsdaten des Suchdienstes, ungenutzt
    [InlineData("/API/V1/Stats/")]
    [InlineData("/api/v1%2Fstats")]              // kodierter Schraegstrich
    [InlineData("/api/v1%2fseeding/reset")]
    [InlineData("/docs")]                        // Schnittstellenbeschreibung des Suchdienstes
    [InlineData("/docs/oauth2-redirect")]
    [InlineData("/redoc")]
    [InlineData("/openapi.json")]
    [InlineData("/OpenAPI.json")]
    public void IsBlocked_TrueForInternalEndpoints(string path)
    {
        Assert.True(EndpointPolicy.IsBlocked(path));
    }

    [Theory]
    [InlineData("/api/v1/search/searchbytext")]
    [InlineData("/api/v1/statement/addstatement")]
    [InlineData("/api/v1/health")]
    [InlineData("/api/v1/metrics/getMetrics")]   // fachliche Kennzahlen, nicht /metrics
    [InlineData("/metricsfoo")]                  // Segmentgrenze
    [InlineData("/api/v1/statsx")]               // Segmentgrenze
    [InlineData("/docsx")]                       // Segmentgrenze
    [InlineData("/api/v1/docs")]                 // nur die Wurzelpfade des Suchdienstes
    [InlineData("/api/v1/moderation/stats")]     // Meldungszahlen, admin-only im Suchdienst
    [InlineData("/api/v1/content/beitrag/33333333-3333-3333-3333-333333333333")]  // die Ansicht selbst
    public void IsBlocked_FalseForRegularEndpoints(string path)
    {
        Assert.False(EndpointPolicy.IsBlocked(path));
    }

    [Fact]
    public void Matches_IsCaseInsensitive()
    {
        Assert.True(EndpointPolicy.IsAnonymousAllowed("/API/V1/Search/SearchByText"));
        Assert.True(EndpointPolicy.IsBlocked("/API/V1/Seeding/Start"));
    }

    [Theory]
    [InlineData("/api/v1/moderation/reports/api/v1/search/")]
    [InlineData("/api/v1/usage/cleanup/run/api/v1/search/")]
    public void Matches_DoesNotMatchInTheMiddleOfAPath(string path)
    {
        // Mit Contains waere das ein Auth-Bypass in einer Zeile gewesen.
        Assert.False(EndpointPolicy.IsAnonymousAllowed(path));
    }

    [Fact]
    public void Matches_QueryStringCannotOpenTheGate()
    {
        // HttpRequest.Path liefert den Pfad ohne Query. Faende jemand doch einen Weg,
        // den Query-String mit hereinzureichen, darf er den Gate nicht oeffnen.
        Assert.False(EndpointPolicy.IsAnonymousAllowed("/api/v1/statement/addstatement?next=/api/v1/search/"));
        Assert.False(EndpointPolicy.IsAnonymousAllowed("/api/v1/usage/cleanup/run?x=/api/v1/usage/trending"));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    public void Matches_HandlesEmptyPath(string? path)
    {
        Assert.False(EndpointPolicy.IsAnonymousAllowed(path));
        Assert.False(EndpointPolicy.IsBlocked(path));
    }
}
