using Xunit;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Security.Claims;
using System.Text.Json;
using System.Threading.Tasks;
using BFF.Tests.Logging;
using Microsoft.Extensions.Logging;

namespace BFF.Tests.Proxy;

/// <summary>
/// Der Auth-Gate der Proxy-Pipeline, durch die echte Pipeline geschickt.
///
/// Er stand bis zu dieser Aenderung in einem <c>if (useKeycloak)</c>; der else-Zweig
/// mappte den Proxy ohne jede Pruefung. Ob ueberhaupt etwas eine Anmeldung verlangt,
/// hing damit an einer Betriebsart-Variablen statt an der Endpunkt-Definition.
///
/// Diese Tests starten den vollstaendigen Host und stellen echte Requests. Das ist der
/// Unterschied zu einem Test, der die Entscheidungslogik nachbaut: sie werden rot, wenn
/// jemand den Gate aus <c>MapReverseProxy</c> entfernt oder ihn wieder hinter
/// <c>if (useKeycloak)</c> stellt -- genau die Regression, gegen die der Gate gebaut ist.
/// Ein nachgebauter Gate bliebe in beiden Faellen gruen.
///
/// Gelesen werden drei Antworten:
///   401  der Gate hat blockiert.
///   502  der Gate hat durchgelassen, YARP wollte weiterleiten und fand kein Backend.
///        BACKEND_URL zeigt absichtlich auf 127.0.0.1:1 -- die Verbindung wird sofort
///        abgelehnt, es gibt also nichts zu warten und nichts zu mocken.
///   200  kaeme nur von einem echten Backend und darf hier nicht auftreten.
/// </summary>
public class AuthGatePipelineTests
{
    private const string TestUserHeader = "X-Test-Authenticated-User";

    /// <summary>Rollen des Testnutzers, durch Komma getrennt: je Rolle ein Claim "role".</summary>
    private const string TestRollenHeader = "X-Test-Rollen";

    /// <summary>
    /// Setzt einen angemeldeten Nutzer, wenn der Testheader gesetzt ist.
    ///
    /// Laeuft vor UseAuthentication; deren Middleware ueberschreibt context.User nur,
    /// wenn ein Handler tatsaechlich ein Principal liefert, der hier gesetzte bleibt
    /// also stehen. Damit braucht der Test weder ein gueltiges Cookie noch Keycloak.
    /// </summary>
    private sealed class TestUserStartupFilter : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => builder =>
        {
            builder.Use(async (context, nextMiddleware) =>
            {
                if (context.Request.Headers.ContainsKey(TestUserHeader))
                {
                    var rollen = context.Request.Headers[TestRollenHeader].ToString()
                        .Split(',', StringSplitOptions.RemoveEmptyEntries)
                        .Select(rolle => new Claim("role", rolle));
                    context.User = new ClaimsPrincipal(
                        new ClaimsIdentity(rollen.Prepend(new Claim("sub", "test-user")), "TestAuth"));
                }

                await nextMiddleware();
            });

            next(builder);
        };
    }

    // internal: SchutzKopfPipelineTests startet denselben Host.
    internal static WebApplicationFactory<Program> CreateHost(
        bool useKeycloak, string? adminUserIds = null, ILoggerProvider? logs = null) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            // Die Werte hier ueberschreiben BFF/appsettings.json, damit ein spaeter
            // geaenderter Konfigurationswert diese Tests nicht stillschweigend umdeutet.
            // Ganz hermetisch ist das nicht: die Datei liegt per ProjectReference im
            // Testverzeichnis (= Content-Root), ihre Log-Regeln gelten also mit.
            builder.UseContentRoot(AppContext.BaseDirectory);
            builder.UseEnvironment("Development");
            builder.UseSetting("USE_KEYCLOAK", useKeycloak ? "true" : "false");
            builder.UseSetting("FRONTEND_URL", "http://localhost:4200");

            // Kein erreichbares Backend: alles, was den Gate passiert, endet in 502.
            builder.UseSetting("BACKEND_URL", "http://127.0.0.1:1");

            // Nur setzen, wenn ein Test die Allowlist braucht: im Betrieb ist die ungesetzte
            // Variable der Normalfall, und genau den soll der Negativfall abbilden.
            if (adminUserIds is not null)
            {
                builder.UseSetting("ADMIN_USER_IDS", adminUserIds);
            }

            // Nur Attrappen. Die Authority muss https sein, sonst wirft der
            // OpenIdConnect-Handler beim ersten Request, bevor der Gate laeuft.
            // Metadaten holt er erst bei einem Challenge, also geht hier nichts ins Netz.
            builder.UseSetting("Keycloak:Authority", "https://keycloak.invalid/realms/test");
            builder.UseSetting("Keycloak:ClientId", "test-client");
            builder.UseSetting("Keycloak:ClientSecret", "test-secret");

            // Sonst legt der Testhost den DataProtection-Schluesselring unter /keys an.
            builder.UseSetting(
                "DATAPROTECTION_KEYS_PATH",
                Path.Combine(Path.GetTempPath(), "gutgesagt-bff-test-keys"));

            builder.ConfigureTestServices(services =>
            {
                services.AddSingleton<IStartupFilter, TestUserStartupFilter>();
                if (logs is not null)
                {
                    services.AddSingleton(logs);
                }
            });
        });

    private static async Task<HttpStatusCode> Request(bool useKeycloak, string path, bool authenticated)
    {
        using var factory = CreateHost(useKeycloak);
        using var client = factory.CreateClient(
            new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        if (authenticated)
        {
            request.Headers.Add(TestUserHeader, "1");
        }

        using var response = await client.SendAsync(request);
        return response.StatusCode;
    }

    public static TheoryData<string, bool> PublicPathsBothModes()
    {
        var data = new TheoryData<string, bool>();
        foreach (var path in new[]
                 {
                     "/api/v1/search/searchByText",
                     "/api/v1/content/recent",
                     "/api/v1/content/beitrag/33333333-3333-3333-3333-333333333333",
                     "/api/v1/usage/content/abc/usage",
                     "/api/v1/usage/trending",
                     "/api/v1/moderation/report",
                     "/api/v1/metrics/getMetrics"
                 })
        {
            data.Add(path, true);
            data.Add(path, false);
        }

        return data;
    }

    public static TheoryData<string, bool> ProtectedPathsBothModes()
    {
        var data = new TheoryData<string, bool>();
        foreach (var path in new[]
                 {
                     "/api/v1/statement/addStatement",
                     "/api/v1/commentary/addCommentary",
                     "/api/v1/generic_text/addGenericText",
                     "/api/v1/contribution/getContributionsOfUser",
                     "/api/v1/rawinput/addRawInput",
                     "/api/v1/voting/like",
                     "/api/v1/moderation/reports",
                     "/api/v1/usage/cleanup/run",
                     "/api/v1/metrics/mvp-dashboard",
                     "/api/v1/metrics/helpful-rate"
                 })
        {
            data.Add(path, true);
            data.Add(path, false);
        }

        return data;
    }

    [Theory]
    [MemberData(nameof(PublicPathsBothModes))]
    public async Task PublicEndpoint_PassesTheGateAnonymously_InBothAuthModes(string path, bool useKeycloak)
    {
        Assert.Equal(HttpStatusCode.BadGateway, await Request(useKeycloak, path, authenticated: false));
    }

    [Theory]
    [MemberData(nameof(ProtectedPathsBothModes))]
    public async Task ProtectedEndpoint_IsUnauthorizedAnonymously_InBothAuthModes(string path, bool useKeycloak)
    {
        Assert.Equal(HttpStatusCode.Unauthorized, await Request(useKeycloak, path, authenticated: false));
    }

    [Theory]
    [MemberData(nameof(ProtectedPathsBothModes))]
    public async Task ProtectedEndpoint_PassesTheGateWhenAuthenticated_InBothAuthModes(string path, bool useKeycloak)
    {
        Assert.Equal(HttpStatusCode.BadGateway, await Request(useKeycloak, path, authenticated: true));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task QueryString_CannotOpenTheGate(bool useKeycloak)
    {
        // Mit dem frueheren Contains waere das ein Auth-Bypass in einer Zeile gewesen.
        // Hier geprueft am echten Request, nicht nur an EndpointPolicy.
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            await Request(useKeycloak, "/api/v1/statement/addStatement?next=/api/v1/search/", authenticated: false));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task ModerationReport_IsPublic_ButReportsListIsNot(bool useKeycloak)
    {
        // Die Segmentgrenze in EndpointPolicy.Matches, an der echten Pipeline nachgewiesen.
        Assert.Equal(
            HttpStatusCode.BadGateway,
            await Request(useKeycloak, "/api/v1/moderation/report", authenticated: false));
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            await Request(useKeycloak, "/api/v1/moderation/reports", authenticated: false));
    }

    [Theory]
    [InlineData("/metrics", true, true)]
    [InlineData("/metrics", true, false)]
    [InlineData("/metrics", false, true)]
    [InlineData("/metrics", false, false)]
    [InlineData("/metrics/", true, true)]
    [InlineData("/Metrics", false, true)]
    public async Task Betriebskennzahlen_SindVonAussenGesperrt_AuchFuerAngemeldete(
        string path, bool useKeycloak, bool authenticated)
    {
        // /metrics des Suchdienstes ist fuer den Scraper im internen Netz (#420). YARP
        // leitet jeden Pfad weiter; ohne den Eintrag in EndpointPolicy.Blocked kaeme hier
        // 502 (weitergeleitet) statt 404 an, fuer Angemeldete wie fuer Besucher.
        Assert.Equal(HttpStatusCode.NotFound, await Request(useKeycloak, path, authenticated));
    }

    [Theory]
    [InlineData("/api/v1/linkvorschau/ergebnis", true, true)]
    [InlineData("/api/v1/linkvorschau/ergebnis", false, false)]
    [InlineData("/api/v1/linkvorschau/beitrag/33333333-3333-3333-3333-333333333333", true, false)]
    [InlineData("/api/v1/linkvorschau/aussage/33333333-3333-3333-3333-333333333333", true, false)]
    [InlineData("/API/V1/Linkvorschau/ergebnis", false, true)]
    public async Task Linkvorschau_IstVonAussenGesperrt_AuchFuerAngemeldete(
        string path, bool useKeycloak, bool authenticated)
    {
        // Nur fuer den Frontend-nginx im internen Netz (#360); am Rand 404, nicht
        // weitergeleitet, fuer Angemeldete wie fuer Besucher.
        Assert.Equal(HttpStatusCode.NotFound, await Request(useKeycloak, path, authenticated));
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(false, false)]
    [InlineData(true, true)]
    [InlineData(false, true)]
    public async Task Stats_IstVonAussenGesperrt_AuchFuerAngemeldete(bool useKeycloak, bool authenticated)
    {
        // GET /api/v1/stats gab ohne Anmeldung die interne Qdrant-Adresse, die Zahl der
        // Abstimmenden, Platte, Speicher und das letzte Backup heraus. Niemand im Repo ruft
        // den Pfad auf. Ohne den Eintrag in EndpointPolicy.Blocked leitete YARP ihn fuer
        // Angemeldete an den Suchdienst weiter (502 hier), dessen /stats keine Anmeldung prueft.
        Assert.Equal(HttpStatusCode.NotFound, await Request(useKeycloak, "/api/v1/stats", authenticated));
    }

    [Theory]
    [InlineData("/api/v1%2Fstats")]
    [InlineData("/api/v1%2fseeding/reset")]
    [InlineData("/api%2Fv1%2Flinkvorschau/ergebnis")]
    [InlineData("/%6Detrics")]
    public async Task Sperrliste_GiltAuchFuerKodierteSchraegstriche(string path)
    {
        // Kestrel laesst %2F im Request.Path kodiert stehen. Ohne Dekodieren fiele
        // "/api/v1%2Fstats" nicht unter die Sperre, Angemeldete wuerden weitergeleitet, und
        // uvicorn dekodiert den Pfad vor dem Routing zu /api/v1/stats.
        Assert.Equal(HttpStatusCode.NotFound, await Request(useKeycloak: true, path, authenticated: true));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Health_OhneBackend_NenntKeineInterna(bool useKeycloak)
    {
        // /api/v1/health bleibt ohne Anmeldung erreichbar (Monitoring). Faellt der Suchdienst
        // aus, darf die Antwort weder die Fehlermeldung der Verbindung noch die Adresse des
        // Suchdienstes tragen; hier zeigt BACKEND_URL auf 127.0.0.1:1.
        using var factory = CreateHost(useKeycloak);
        using var client = factory.CreateClient(
            new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

        using var response = await client.GetAsync("/api/v1/health");
        var body = await response.Content.ReadAsStringAsync();

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.DoesNotContain("127.0.0.1", body);
        Assert.DoesNotContain("error", body, StringComparison.OrdinalIgnoreCase);
        using var payload = JsonDocument.Parse(body);
        Assert.Equal("unhealthy", payload.RootElement.GetProperty("status").GetString());
    }

    /// <summary>
    /// Liest isAdmin aus /api/user-info -- ueber denselben Host und denselben Testnutzer
    /// (sub=test-user) wie die Gate-Tests oben.
    ///
    /// Nicht geprueft wird die Entscheidung selbst; die liegt in AdminPolicy und ist dort
    /// am reinen Aufruf abgedeckt. Geprueft wird die Verdrahtung dazwischen: dass Program.cs
    /// die Konfiguration unter genau dem Namen ADMIN_USER_IDS liest und die zerlegte Liste
    /// in der Closure von /api/user-info ankommt. Ein Tippfehler im Schluessel liesse jeden
    /// anderen Test gruen -- die Liste waere still leer, und das Frontend zeichnete seinen
    /// AdminGuard fuer niemanden.
    ///
    /// USE_KEYCLOAK=true, obwohl die Betriebsart fuer /api/user-info nichts entscheidet.
    /// </summary>
    private static async Task<bool> UserInfoIsAdmin(string? adminUserIds)
    {
        using var factory = CreateHost(useKeycloak: true, adminUserIds);
        using var client = factory.CreateClient(
            new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/user-info");
        request.Headers.Add(TestUserHeader, "1");

        using var response = await client.SendAsync(request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        using var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return payload.RootElement.GetProperty("isAdmin").GetBoolean();
    }

    [Fact]
    public async Task UserInfo_ReportsAdmin_WhenTheUserIdIsListedInAdminUserIds()
    {
        // test-user ist der sub-Claim des Testnutzers und damit genau der Wert, den
        // ClaimUtilities.GetUserId gegen die Allowlist haelt.
        Assert.True(await UserInfoIsAdmin("test-user"));
    }

    [Fact]
    public async Task UserInfo_ReportsNoAdmin_WhenAdminUserIdsIsUnset()
    {
        // Der Normalfall, und das unveraenderte Verhalten von vor der Variablen: ohne
        // Allowlist entscheidet allein der Claim, und der Testnutzer traegt keinen.
        Assert.False(await UserInfoIsAdmin(adminUserIds: null));
    }

    /// <summary>
    /// Der Keycloak-Mapper schreibt je Rolle einen Claim "role". Zwei davon duerfen die Antwort
    /// nicht umwerfen: Das Frontend kaeme sonst nicht ueber die Anmeldung hinaus. Je Typ bleibt
    /// ein Text, die Rechte stehen in isAdmin und isRedaktion.
    /// </summary>
    [Fact]
    public async Task UserInfo_ZweiRollen_AntwortetMitEinemTextJeClaim()
    {
        using var factory = CreateHost(useKeycloak: true);
        using var client = factory.CreateClient(
            new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/user-info");
        request.Headers.Add(TestUserHeader, "1");
        request.Headers.Add(TestRollenHeader, "offline_access,redaktion");

        using var response = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.True(payload.RootElement.GetProperty("isRedaktion").GetBoolean());
        var claims = payload.RootElement.GetProperty("claims");
        Assert.Equal("test-user", claims.GetProperty("sub").GetString());
        Assert.Equal("offline_access", claims.GetProperty("role").GetString());
    }

    /// <summary>
    /// Die beiden Anmelde-Pruefungen antworten Besuchern mit 200 und isAuthenticated = false,
    /// nie mit 401. Das Frontend fragt sie bei jedem Seitenaufruf; am IPv4-Gateway sperrt
    /// fail2ban eine IP nach 20 Antworten 401 in 5 Minuten, und im Saal-WLAN teilen sich
    /// hunderte Besucher eine IP. In beiden Betriebsarten, weil die Endpunkte vor dem Proxy
    /// gemappt sind und keine davon abhaengt.
    /// </summary>
    [Theory]
    [InlineData("/api/check-session", false, false)]
    [InlineData("/api/check-session", false, true)]
    [InlineData("/api/check-session", true, false)]
    [InlineData("/api/check-session", true, true)]
    [InlineData("/api/user-info", false, false)]
    [InlineData("/api/user-info", false, true)]
    [InlineData("/api/user-info", true, false)]
    [InlineData("/api/user-info", true, true)]
    public async Task SessionCheck_Answers200WithIsAuthenticated(string path, bool authenticated, bool useKeycloak)
    {
        using var factory = CreateHost(useKeycloak);
        using var client = factory.CreateClient(
            new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        if (authenticated)
        {
            request.Headers.Add(TestUserHeader, "1");
        }

        using var response = await client.SendAsync(request);

        Assert.Equal(authenticated, await SitzungsAntwort.AngemeldetAsync(response));
    }

    [Fact]
    public async Task UserInfo_ForAVisitor_CarriesNoPersonAndNoAdmin()
    {
        using var factory = CreateHost(useKeycloak: true, adminUserIds: "test-user");
        using var client = factory.CreateClient(
            new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

        using var response = await client.GetAsync("/api/user-info");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var root = payload.RootElement;
        Assert.False(root.GetProperty("isAuthenticated").GetBoolean());
        Assert.False(root.GetProperty("isAdmin").GetBoolean());
        Assert.Equal(JsonValueKind.Null, root.GetProperty("userId").ValueKind);
        Assert.Equal(JsonValueKind.Null, root.GetProperty("userName").ValueKind);
        Assert.Equal(JsonValueKind.Null, root.GetProperty("claims").ValueKind);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("Information")]
    public async Task ProxiedRequest_DoesNotPutTheTargetUrlIntoTheLog(string? levelFromOutside)
    {
        // YARP schreibt jede Weiterleitung samt Ziel-URL auf Information ("Proxying to ...").
        // Seit #284 traegt kein Pfad des Frontends die Kennung; die Zeile soll aber auch
        // dann nicht entstehen, wenn ein kuenftiger Pfad es doch tut. Dasselbe gilt fuer
        // "Request starting ..." von ASP.NET Core. Program.cs hebt Yarp und
        // Microsoft.AspNetCore im Code auf Warning (#277), also auch dann, wenn die
        // Konfiguration (appsettings.json, Logging__LogLevel__...) diese Kategorien
        // herabsetzt. Geprueft an der echten Pipeline und ueber alle Kategorien.
        var logs = new CapturingLoggerProvider();
        using var host = CreateHost(useKeycloak: true, logs: logs);
        using var fromOutside = levelFromOutside is null
            ? null
            : host.WithWebHostBuilder(builder =>
            {
                builder.UseSetting("Logging:LogLevel:Yarp", levelFromOutside);
                builder.UseSetting("Logging:LogLevel:Microsoft.AspNetCore", levelFromOutside);
            });
        var factory = fromOutside ?? host;
        using var client = factory.CreateClient(
            new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/beispiel/test-user");
        request.Headers.Add(TestUserHeader, "1");
        using var response = await client.SendAsync(request);

        // 502: YARP hat weitergeleitet (und kein Backend gefunden), die Zeile waere also entstanden.
        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.DoesNotContain("test-user", logs.TextAtOrAbove(LogLevel.Information));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Search_WritesNoLogLine(bool authenticated)
    {
        // Eine Zeile je Suche traegt die genaue Uhrzeit. Je Tag durchgezaehlt passt sie
        // zum Anlagezeitpunkt der Aussage, die dieselbe Suche anlegt (#275). Ab
        // Information darf der Suchweg deshalb gar nichts schreiben, nicht nur keine
        // Kennung.
        var logs = new CapturingLoggerProvider();
        using var host = CreateHost(useKeycloak: true, logs: logs);
        using var client = host.CreateClient(
            new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        using var warmup = await client.GetAsync("/api/check-session");
        var beforeSearch = logs.Entries.Count;

        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/search/searchByText")
        {
            Content = new StringContent("{\"query_text\":\"Waermepumpe\",\"limit\":5}"),
        };
        if (authenticated)
        {
            request.Headers.Add(TestUserHeader, "1");
        }
        using var response = await client.SendAsync(request);

        // 502: YARP hat weitergeleitet, der ganze Suchweg im BFF ist gelaufen. Dass kein
        // Backend antwortet, meldet YARP als Warnung; die entsteht nur hier im Test.
        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        var lines = logs.Entries.Skip(beforeSearch)
            .Where(e => e.Level >= LogLevel.Information)
            .Where(e => !(e.Category == "Yarp.ReverseProxy.Forwarder.HttpForwarder"
                          && e.Level == LogLevel.Warning))
            .Select(e => $"{e.Category} {e.Level}: {e.Message}");
        Assert.Equal("", string.Join(Environment.NewLine, lines));
    }

    // ---- Herkunft: was etwas aendert, kommt nur aus der eigenen App ----
    //
    // Das Anmelde-Cookie reist im Keycloak-Betrieb mit SameSite=None auch mit Anfragen fremder
    // Seiten, und der Suchdienst liest einen Koerper ohne Content-Type als JSON. Die
    // Proxy-Strecke fragt deshalb EigeneHerkunft, bevor sie etwas weiterleitet, das nicht nur
    // liest. Gelesen wird wie oben: 403 = abgewiesen, 502 = durchgelassen (kein Backend).
    // Der Testhost antwortet unter "localhost"; FRONTEND_URL ist http://localhost:4200.

    private static async Task<HttpStatusCode> Aendern(
        bool useKeycloak,
        HttpMethod methode,
        string path,
        bool authenticated,
        string? origin,
        string? fetchSite = null,
        string? rollen = null)
    {
        using var factory = CreateHost(useKeycloak);
        using var client = factory.CreateClient(
            new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

        using var request = new HttpRequestMessage(methode, path);
        if (authenticated)
        {
            request.Headers.Add(TestUserHeader, "1");
        }
        if (rollen is not null)
        {
            request.Headers.Add(TestRollenHeader, rollen);
        }
        if (origin is not null)
        {
            request.Headers.TryAddWithoutValidation("Origin", origin);
        }
        if (fetchSite is not null)
        {
            request.Headers.TryAddWithoutValidation("Sec-Fetch-Site", fetchSite);
        }
        if (methode != HttpMethod.Get && methode != HttpMethod.Head)
        {
            // Ohne Content-Type, wie ihn eine fremde Seite per fetch(no-cors) mit einem Blob
            // ohne Typ schickt: genau der Koerper, den der Suchdienst als JSON liest.
            request.Content = new ByteArrayContent("{\"bestaetigt\": true}"u8.ToArray());
        }

        using var response = await client.SendAsync(request);
        return response.StatusCode;
    }

    public static TheoryData<string, string, bool> AenderndeAnfragen()
    {
        var data = new TheoryData<string, string, bool>();
        foreach (var useKeycloak in new[] { true, false })
        {
            data.Add("POST", "/api/v1/konto/loeschantrag", useKeycloak);
            data.Add("POST", "/api/v1/beispiel/ohne-koerper", useKeycloak);
            data.Add("PUT", "/api/v1/beispiel/test-user", useKeycloak);
            data.Add("PATCH", "/api/v1/beispiel/test-user", useKeycloak);
            data.Add("DELETE", "/api/v1/beispiel/test-user", useKeycloak);
        }
        return data;
    }

    [Theory]
    [MemberData(nameof(AenderndeAnfragen))]
    public async Task AenderndeAnfrage_VonFremderSeite_WirdAbgewiesen_AuchAngemeldet(
        string methode, string path, bool useKeycloak)
    {
        Assert.Equal(
            HttpStatusCode.Forbidden,
            await Aendern(useKeycloak, new HttpMethod(methode), path, authenticated: true,
                origin: "https://fremd.example", fetchSite: "cross-site"));
    }

    [Theory]
    // Fremde Seite, Browser meldet nichts ausser dem Origin
    [InlineData("https://fremd.example", null)]
    // Sieht aus wie die eigene Adresse, ist es nicht
    [InlineData("http://localhost.fremd.example", null)]
    // Sandbox oder Weiterleitung ueber eine fremde Seite
    [InlineData("null", null)]
    // Formular ohne Origin, der Browser meldet aber "cross-site"
    [InlineData(null, "cross-site")]
    public async Task Post_VonFremderSeite_WirdAbgewiesen_InJederForm(string? origin, string? fetchSite)
    {
        Assert.Equal(
            HttpStatusCode.Forbidden,
            await Aendern(useKeycloak: true, HttpMethod.Post, "/api/v1/konto/loeschantrag",
                authenticated: true, origin: origin, fetchSite: fetchSite));
    }

    [Theory]
    [MemberData(nameof(AenderndeAnfragen))]
    public async Task AenderndeAnfrage_AusDerEigenenApp_GehtDurch(
        string methode, string path, bool useKeycloak)
    {
        // FRONTEND_URL: der Weg, wenn das Frontend das BFF unter eigener Adresse aufruft.
        Assert.Equal(
            HttpStatusCode.BadGateway,
            await Aendern(useKeycloak, new HttpMethod(methode), path, authenticated: true,
                origin: "http://localhost:4200", fetchSite: "same-site"));
    }

    [Theory]
    // Ueber den nginx des Frontends: gleicher Host wie die Anfrage, anderer Port
    [InlineData("http://localhost:8080", "same-origin")]
    // Werkzeug ohne Browser: kein Origin, kein Sec-Fetch-Site
    [InlineData(null, null)]
    public async Task Post_VomEigenenHostOderOhneBrowser_GehtDurch(string? origin, string? fetchSite)
    {
        Assert.Equal(
            HttpStatusCode.BadGateway,
            await Aendern(useKeycloak: true, HttpMethod.Post, "/api/v1/konto/loeschantrag",
                authenticated: true, origin: origin, fetchSite: fetchSite));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Post_VonFremderSeite_WirdAuchOhneAnmeldungAbgewiesen(bool useKeycloak)
    {
        // Die Suche ist ohne Konto offen. Trotzdem soll keine fremde Seite im Namen ihrer
        // Besucher suchen, melden oder abstimmen: 403, nicht 401 und nicht weitergeleitet.
        Assert.Equal(
            HttpStatusCode.Forbidden,
            await Aendern(useKeycloak, HttpMethod.Post, "/api/v1/search/searchByText",
                authenticated: false, origin: "https://fremd.example"));
    }

    [Theory]
    [InlineData("GET")]
    [InlineData("HEAD")]
    public async Task Lesen_VonFremderSeite_BleibtWieBisher(string methode)
    {
        // Lesen aendert nichts; dass die fremde Seite die Antwort nicht sieht, regelt CORS.
        Assert.Equal(
            HttpStatusCode.BadGateway,
            await Aendern(useKeycloak: true, new HttpMethod(methode), "/api/v1/beispiel/test-user",
                authenticated: true, origin: "https://fremd.example", fetchSite: "cross-site"));
    }

    [Theory]
    [InlineData("https://fremd.example", HttpStatusCode.Forbidden)]
    [InlineData("http://localhost:4200", HttpStatusCode.BadGateway)]
    public async Task AdminRoute_NurAusDerEigenenApp(string origin, HttpStatusCode erwartet)
    {
        // Der Fall aus der Meldung: Schalter der Moderation mit dem Cookie einer Admin-Person.
        using var factory = CreateHost(useKeycloak: true, adminUserIds: "test-user");
        using var client = factory.CreateClient(
            new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/moderation/schalter/intern")
        {
            Content = new ByteArrayContent("{}"u8.ToArray()),
        };
        request.Headers.Add(TestUserHeader, "1");
        request.Headers.TryAddWithoutValidation("Origin", origin);

        using var response = await client.SendAsync(request);
        Assert.Equal(erwartet, response.StatusCode);
    }

    [Fact]
    public async Task AbgewieseneAnfrage_SchreibtEineWarnungOhnePfad()
    {
        var logs = new CapturingLoggerProvider();
        using var host = CreateHost(useKeycloak: true, logs: logs);
        using var client = host.CreateClient(
            new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/konto/loeschantrag");
        request.Headers.Add(TestUserHeader, "1");
        request.Headers.TryAddWithoutValidation("Origin", "https://fremd.example");
        using var response = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        var warnungen = logs.TextAtOrAbove(LogLevel.Warning);
        Assert.Contains("https://fremd.example", warnungen);
        Assert.DoesNotContain("loeschantrag", warnungen);
        Assert.DoesNotContain("test-user", warnungen);
    }
}
