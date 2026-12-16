using Xunit;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;
using Microsoft.Net.Http.Headers;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using BFF.Controllers;
using BFF.Tests.Logging;
using Microsoft.Extensions.Logging;

namespace BFF.Tests.Controllers;

/// <summary>
/// Die Keycloak-Anmeldung, einmal ganz durch die echte Pipeline: Challenge ueber
/// /api/auth/login/keycloak, Rueckkehr auf /signin-oidc, Einloesen des Codes.
///
/// Keycloak selbst ist eine Attrappe: eine feste OIDC-Konfiguration und ein Token-Endpunkt
/// im Backchannel, der ein mit einem Testschluessel signiertes ID-Token ausgibt. Alles
/// andere -- Correlation- und Nonce-Cookie, Validierung, Ticket, Anmelde-Cookie -- ist der
/// Code, der auch auf Test laeuft.
///
/// Anlass: Das Anmelde-Cookie ging ohne Expires raus, weil das Ticket nicht persistent war.
/// Ein solches Sitzungs-Cookie verwirft Android mit dem PWA-Prozess, und die Nutzerin musste
/// sich nach jedem App-Wechsel neu anmelden. Die Tests lesen deshalb den Set-Cookie-Header
/// selbst, nicht das Ticket.
/// </summary>
public class KeycloakLoginCookieTests
{
    // internal fuer SitzungNachKontoloeschungTests: Deren Host muss das Cookie von hier
    // entschluesseln koennen und dieselbe Keycloak-Konfiguration haben.
    internal const string Authority = "https://keycloak.invalid/realms/test";
    internal const string ClientId = "test-client";
    internal static readonly string SchluesselringPfad =
        Path.Combine(Path.GetTempPath(), "gutgesagt-bff-test-keys");
    internal const string FrontendUrl = "http://localhost:4200";

    /// <summary>Die Kennung (<c>sub</c>), die die Keycloak-Attrappe ausstellt.</summary>
    internal const string Kennung = "keycloak-user-1";

    internal sealed class FakeTokenEndpoint : HttpMessageHandler
    {
        public string? Nonce { get; set; }
        public required SigningCredentials Credentials { get; init; }

        /// <summary>Formular des letzten Pushed Authorization Request, falls einer kam.</summary>
        public Dictionary<string, string>? ParRequest { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            if (request.RequestUri!.AbsoluteUri == ParEndpoint)
            {
                var form = await request.Content!.ReadAsStringAsync(cancellationToken);
                ParRequest = QueryHelpers.ParseQuery(form).ToDictionary(p => p.Key, p => p.Value.ToString());
                return new HttpResponseMessage(HttpStatusCode.Created)
                {
                    Content = new StringContent(
                        "{\"request_uri\":\"urn:ietf:params:oauth:request_uri:test\",\"expires_in\":60}",
                        Encoding.UTF8, "application/json")
                };
            }

            const string accessToken = "test-access-token";
            var hash = SHA256.HashData(Encoding.ASCII.GetBytes(accessToken));
            var now = DateTime.UtcNow;

            var idToken = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
            {
                Issuer = Authority,
                Audience = ClientId,
                IssuedAt = now,
                NotBefore = now,
                Expires = now.AddMinutes(5),
                SigningCredentials = Credentials,
                Claims = new Dictionary<string, object>
                {
                    ["sub"] = Kennung,
                    ["nonce"] = Nonce!,
                    ["at_hash"] = Base64UrlEncoder.Encode(hash.AsSpan(0, hash.Length / 2).ToArray()),
                    ["name"] = "Test Nutzerin",
                    ["email"] = "nutzerin@example.org"
                }
            });

            var body = JsonSerializer.Serialize(new
            {
                access_token = accessToken,
                token_type = "Bearer",
                expires_in = 300,
                id_token = idToken
            });

            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(body, Encoding.UTF8, "application/json")
            };
        }
    }

    private const string ParEndpoint = Authority + "/protocol/openid-connect/ext/par/request";

    /// <summary>Abmelde-Endpunkt der Attrappe (end_session_endpoint der Discovery).</summary>
    internal const string EndSessionEndpoint = Authority + "/protocol/openid-connect/logout";

    internal static (WebApplicationFactory<Program> Factory, FakeTokenEndpoint Endpoint) CreateHost(
        string authority = Authority, bool mitPar = false, bool mitEndSession = true)
    {
        var key = new RsaSecurityKey(RSA.Create(2048)) { KeyId = "test-key" };
        var endpoint = new FakeTokenEndpoint
        {
            Credentials = new SigningCredentials(key, SecurityAlgorithms.RsaSha256)
        };

        var configuration = new OpenIdConnectConfiguration
        {
            Issuer = Authority,
            AuthorizationEndpoint = Authority + "/protocol/openid-connect/auth",
            TokenEndpoint = Authority + "/protocol/openid-connect/token"
        };
        if (mitEndSession)
        {
            configuration.EndSessionEndpoint = EndSessionEndpoint;
        }
        configuration.SigningKeys.Add(key);
        if (mitPar)
        {
            // Wie Keycloak: die Discovery nennt einen PAR-Endpunkt, und der OIDC-Handler von
            // .NET 9 schickt die Parameter dann im Backchannel statt in der Adresse.
            configuration.PushedAuthorizationRequestEndpoint = ParEndpoint;
        }

        var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            // Hermetisch wie AuthGatePipelineTests: nur die Werte hier, keine appsettings.json.
            builder.UseContentRoot(AppContext.BaseDirectory);
            builder.UseEnvironment("Development");
            builder.UseSetting("USE_KEYCLOAK", "true");
            builder.UseSetting("FRONTEND_URL", FrontendUrl);
            builder.UseSetting("BACKEND_URL", "http://127.0.0.1:1");
            builder.UseSetting("Keycloak:Authority", authority);
            builder.UseSetting("Keycloak:ClientId", ClientId);
            builder.UseSetting("Keycloak:ClientSecret", "test-secret");
            builder.UseSetting("DATAPROTECTION_KEYS_PATH", SchluesselringPfad);

            // Registriert nach AddOpenIdConnect, laeuft also nach dessen PostConfigure und
            // ersetzt den ConfigurationManager, der sonst die Metadaten aus dem Netz holen wuerde.
            builder.ConfigureTestServices(services =>
                services.PostConfigure<OpenIdConnectOptions>(OpenIdConnectDefaults.AuthenticationScheme, options =>
                {
                    options.Configuration = configuration;
                    options.ConfigurationManager = new StaticConfigurationManager<OpenIdConnectConfiguration>(configuration);
                    options.Backchannel = new HttpClient(endpoint);
                }));
        });

        return (factory, endpoint);
    }

    /// <summary>
    /// Spielt die Anmeldung durch und gibt die Antwort von /signin-oidc zurueck. Auch fuer
    /// SitzungNachKontoloeschungTests, die ein echtes Keycloak-Cookie brauchen.
    /// </summary>
    internal static async Task<HttpResponseMessage> LoginAsync(string? returnUrl, string authority = Authority, string? weg = null)
    {
        var (host, endpoint) = CreateHost(authority);
        using var factory = host;
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            HandleCookies = false
        });

        return await LoginMitAsync(client, endpoint, returnUrl, weg);
    }

    /// <summary>Die Anmeldung auf einem Host, der danach weiterlaeuft (KeycloakAbmeldenTests).</summary>
    internal static async Task<HttpResponseMessage> LoginMitAsync(HttpClient client, FakeTokenEndpoint endpoint, string? returnUrl, string? weg = null)
    {
        using var challenge = await client.GetAsync(LoginPath(returnUrl, weg));
        Assert.Equal(HttpStatusCode.Redirect, challenge.StatusCode);

        var authorize = QueryHelpers.ParseQuery(challenge.Headers.Location!.Query);
        endpoint.Nonce = authorize["nonce"];

        // Correlation- und Nonce-Cookie von Hand zurueckgeben, damit der Test nicht davon
        // abhaengt, ob der Cookie-Container ohne HTTPS mitspielt.
        var cookies = SetCookieHeaderValue.ParseList(challenge.Headers.GetValues("Set-Cookie").ToList())
            .Select(c => $"{c.Name}={c.Value}");

        using var callback = new HttpRequestMessage(HttpMethod.Post, "/signin-oidc")
        {
            Content = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["code"] = "test-code",
                ["state"] = authorize["state"]!
            })
        };
        callback.Headers.Add("Cookie", string.Join("; ", cookies));

        return await client.SendAsync(callback);
    }

    private static string LoginPath(string? returnUrl, string? weg)
    {
        var query = new List<string>();
        if (returnUrl is not null) query.Add("returnUrl=" + Uri.EscapeDataString(returnUrl));
        if (weg is not null) query.Add("weg=" + Uri.EscapeDataString(weg));
        return "/api/auth/login/keycloak" + (query.Count == 0 ? "" : "?" + string.Join("&", query));
    }

    /// <summary>Nur die Challenge: die Query der Weiterleitung zum Authorization-Endpunkt.</summary>
    private static async Task<Dictionary<string, Microsoft.Extensions.Primitives.StringValues>> AuthorizeQueryAsync(string? weg)
    {
        var (host, _) = CreateHost();
        using var factory = host;
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            HandleCookies = false
        });

        using var challenge = await client.GetAsync(LoginPath("/fangkorb", weg));
        Assert.Equal(HttpStatusCode.Redirect, challenge.StatusCode);
        return QueryHelpers.ParseQuery(challenge.Headers.Location!.Query);
    }

    internal static SetCookieHeaderValue AuthCookie(HttpResponseMessage response)
    {
        Assert.True(response.Headers.TryGetValues("Set-Cookie", out var values), "no Set-Cookie on the callback");
        var authCookies = SetCookieHeaderValue.ParseList(values!.ToList())
            .Where(c => c.Name == "GutGesagtAuthCookie")
            .ToList();

        // Genau eines: frueher stellte OnTokenValidated ein zweites aus, das das des Handlers
        // ueberschrieb.
        return Assert.Single(authCookies);
    }

    [Fact]
    public async Task KeycloakLogin_IssuesPersistentCookie_ValidForFourteenDays()
    {
        using var response = await LoginAsync(returnUrl: null);

        var cookie = AuthCookie(response);
        Assert.NotNull(cookie.Expires);
        var remaining = cookie.Expires!.Value - DateTimeOffset.UtcNow;
        Assert.InRange(remaining, TimeSpan.FromDays(14) - TimeSpan.FromMinutes(5), TimeSpan.FromDays(14));
    }

    [Fact]
    public async Task KeycloakLogin_ReturnsToReturnUrl()
    {
        using var response = await LoginAsync(returnUrl: "/einwerfen?quelle=teilen");

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Equal(FrontendUrl + "/einwerfen?quelle=teilen", response.Headers.Location!.OriginalString);
        AuthCookie(response);
    }

    /// <summary>
    /// Die Authority kommt aus der Konfiguration (#429, eigener Realm). Keycloak stellt den
    /// Issuer ohne Schraegstrich am Ende aus; ein Schraegstrich in der Konfiguration darf die
    /// Pruefung des Issuers nicht scheitern lassen.
    /// </summary>
    [Fact]
    public async Task KeycloakLogin_AuthorityWithTrailingSlash_StillSignsIn()
    {
        using var response = await LoginAsync(returnUrl: null, authority: Authority + "/");

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        AuthCookie(response);
    }

    [Fact]
    public async Task KeycloakLogin_WithoutReturnUrl_ReturnsToFrontend()
    {
        using var response = await LoginAsync(returnUrl: null);

        Assert.Equal(FrontendUrl, response.Headers.Location!.OriginalString);
    }

    [Theory]
    [InlineData(null, FrontendUrl)]
    [InlineData("", FrontendUrl)]
    [InlineData("/", FrontendUrl + "/")]
    [InlineData("/fangkorb", FrontendUrl + "/fangkorb")]
    [InlineData("https://evil.example/", FrontendUrl)]
    [InlineData("//evil.example/", FrontendUrl)]
    [InlineData("/\\evil.example/", FrontendUrl)]
    [InlineData("einwerfen", FrontendUrl)]
    [InlineData("/einwerfen\r\nSet-Cookie: x=y", FrontendUrl)]
    public void LoginRedirectTarget_OnlyAcceptsPathsInsideTheFrontend(string? returnUrl, string expected)
    {
        Assert.Equal(expected, AuthController.LoginRedirectTarget(FrontendUrl + "/", returnUrl));
    }

    // Anmeldung auf /login (20.11.): "Mit Netzbegruenung anmelden" springt ueber die
    // Anmeldeseite des Realms gleich zur Netzbegruenung; ohne weg bleibt es bei der Seite
    // mit E-Mail und Passwort fuer Einladungskonten.
    [Fact]
    public async Task KeycloakChallenge_WegNetzbegruenung_SendsIdpHint()
    {
        var authorize = await AuthorizeQueryAsync(weg: "netzbegruenung");

        Assert.Equal("netzbegruenung", authorize["kc_idp_hint"].ToString());
    }

    /// <summary>
    /// Keycloak nennt in der Discovery einen PAR-Endpunkt; .NET 9 schickt die Parameter dann im
    /// Backchannel, und die Adresse fuer den Browser traegt nur noch request_uri. Der Hint muss
    /// deshalb im PAR-Formular stehen (Keycloak liest ihn dort ab 26.6).
    /// </summary>
    [Fact]
    public async Task KeycloakChallenge_WithPar_SendsIdpHintInPushedRequest()
    {
        var (host, endpoint) = CreateHost(mitPar: true);
        using var factory = host;
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            HandleCookies = false
        });

        using var challenge = await client.GetAsync(LoginPath("/fangkorb", "netzbegruenung"));

        Assert.Equal(HttpStatusCode.Redirect, challenge.StatusCode);
        Assert.NotNull(endpoint.ParRequest);
        Assert.Equal("netzbegruenung", endpoint.ParRequest!["kc_idp_hint"]);
        Assert.Equal("urn:ietf:params:oauth:request_uri:test",
            QueryHelpers.ParseQuery(challenge.Headers.Location!.Query)["request_uri"].ToString());
    }

    [Fact]
    public async Task KeycloakChallenge_WithPar_WithoutWeg_SendsNoIdpHint()
    {
        var (host, endpoint) = CreateHost(mitPar: true);
        using var factory = host;
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            HandleCookies = false
        });

        using var challenge = await client.GetAsync(LoginPath("/fangkorb", weg: null));

        Assert.Equal(HttpStatusCode.Redirect, challenge.StatusCode);
        Assert.NotNull(endpoint.ParRequest);
        Assert.False(endpoint.ParRequest!.ContainsKey("kc_idp_hint"));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("Netzbegruenung")]
    [InlineData("google")]
    [InlineData("netzbegruenung&kc_idp_hint=google")]
    public async Task KeycloakChallenge_WithoutKnownWeg_SendsNoIdpHint(string? weg)
    {
        var authorize = await AuthorizeQueryAsync(weg);

        Assert.False(authorize.ContainsKey("kc_idp_hint"), $"kc_idp_hint for weg={weg ?? "null"}");
    }

    [Fact]
    public async Task KeycloakLogin_WegNetzbegruenung_StillReturnsToReturnUrl()
    {
        using var response = await LoginAsync(returnUrl: "/fangkorb", weg: "netzbegruenung");

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Equal(FrontendUrl + "/fangkorb", response.Headers.Location!.OriginalString);
        AuthCookie(response);
    }

    /// <summary>
    /// Bricht jemand bei der Netzbegruenung ab oder lehnt Keycloak ab, kommt der Browser mit
    /// error=access_denied auf /signin-oidc zurueck. Frueher endete das mit 500; jetzt geht es
    /// auf /login mit Meldung (16.12.2026), ohne Anmelde-Cookie.
    /// </summary>
    [Fact]
    public async Task KeycloakCallback_AccessDenied_ReturnsToLoginWithNotice()
    {
        var (host, _) = CreateHost();
        using var factory = host;
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            HandleCookies = false
        });

        using var challenge = await client.GetAsync(LoginPath("/fangkorb", "netzbegruenung"));
        var authorize = QueryHelpers.ParseQuery(challenge.Headers.Location!.Query);
        var cookies = SetCookieHeaderValue.ParseList(challenge.Headers.GetValues("Set-Cookie").ToList())
            .Select(c => $"{c.Name}={c.Value}");

        using var callback = new HttpRequestMessage(HttpMethod.Post, "/signin-oidc")
        {
            Content = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["error"] = "access_denied",
                ["state"] = authorize["state"]!
            })
        };
        callback.Headers.Add("Cookie", string.Join("; ", cookies));
        using var response = await client.SendAsync(callback);

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Equal(FrontendUrl + "/login?anmeldung=abgebrochen", response.Headers.Location!.OriginalString);
        Assert.Equal(FrontendUrl + AuthController.AnmeldungAbgebrochenZiel, response.Headers.Location!.OriginalString);
        Assert.False(
            response.Headers.TryGetValues("Set-Cookie", out var gesetzt)
                && gesetzt.Any(c => c.StartsWith("GutGesagtAuthCookie=", StringComparison.Ordinal)
                    && !c.Contains("expires=Thu, 01 Jan 1970", StringComparison.OrdinalIgnoreCase)),
            "Anmelde-Cookie trotz Abbruch");
    }

    /// <summary>
    /// Ohne state und Correlation-Cookie (Link in einem anderen Browser, Anmeldung zu lange
    /// offen) scheitert der Callback ebenfalls; auch das fuehrt auf /login statt auf 500.
    /// </summary>
    [Fact]
    public async Task KeycloakCallback_WithoutState_ReturnsToLoginWithNotice()
    {
        var (host, _) = CreateHost();
        using var factory = host;
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            HandleCookies = false
        });

        using var callback = new HttpRequestMessage(HttpMethod.Post, "/signin-oidc")
        {
            Content = new FormUrlEncodedContent(new Dictionary<string, string> { ["code"] = "test-code" })
        };
        using var response = await client.SendAsync(callback);

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Equal(FrontendUrl + AuthController.AnmeldungAbgebrochenZiel, response.Headers.Location!.OriginalString);
    }

    /// <summary>
    /// Callback mit einem Fehlercode von Keycloak, nach einer echten Challenge (state und
    /// Correlation-Cookie passen), auf einem Host mit mitgeschriebenem Log.
    /// </summary>
    private static async Task<(HttpResponseMessage Antwort, CapturingLoggerProvider Logs)> CallbackMitFehlerAsync(string fehlercode)
    {
        var logs = new CapturingLoggerProvider();
        var (basis, _) = CreateHost();
        using var basisHost = basis;
        using var factory = basis.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services => services.AddSingleton<ILoggerProvider>(logs)));
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            HandleCookies = false
        });

        using var challenge = await client.GetAsync(LoginPath("/fangkorb", "netzbegruenung"));
        var authorize = QueryHelpers.ParseQuery(challenge.Headers.Location!.Query);
        var cookies = SetCookieHeaderValue.ParseList(challenge.Headers.GetValues("Set-Cookie").ToList())
            .Select(c => $"{c.Name}={c.Value}");

        using var callback = new HttpRequestMessage(HttpMethod.Post, "/signin-oidc")
        {
            Content = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["error"] = fehlercode,
                ["error_description"] = "Beschreibung mit verein@example.org",
                ["state"] = authorize["state"]!
            })
        };
        callback.Headers.Add("Cookie", string.Join("; ", cookies));
        var response = await client.SendAsync(callback);
        return (response, logs);
    }

    private static List<(string Category, LogLevel Level, string Message)> AnmeldeZeilen(CapturingLoggerProvider logs) =>
        logs.Entries.Where(e => e.Category == "Anmeldung").ToList();

    /// <summary>Abbruch: Information im Log, mit dem Fehlercode, ohne die Beschreibung von Keycloak in der eigenen Zeile.</summary>
    [Fact]
    public async Task KeycloakCallback_AccessDenied_LogsInformationWithCode()
    {
        var (response, logs) = await CallbackMitFehlerAsync("access_denied");
        using var _ = response;

        Assert.Equal(FrontendUrl + AuthController.AnmeldungAbgebrochenZiel, response.Headers.Location!.OriginalString);
        var zeile = Assert.Single(AnmeldeZeilen(logs));
        Assert.Equal(LogLevel.Information, zeile.Level);
        Assert.Contains("access_denied", zeile.Message);
        // Nur die eigene Zeile: Der OIDC-Handler von .NET schreibt error_description selbst ins Log.
        Assert.DoesNotContain("example.org", zeile.Message);
    }

    /// <summary>
    /// Andere Fehler von Keycloak sind kein Abbruch: Warnung im Log und /login mit eigenem Text
    /// (anmeldung=fehler).
    /// </summary>
    [Theory]
    [InlineData("server_error")]
    [InlineData("temporarily_unavailable")]
    [InlineData("login_required")]
    public async Task KeycloakCallback_OtherError_ReturnsToLoginWithErrorAndWarns(string fehlercode)
    {
        var (response, logs) = await CallbackMitFehlerAsync(fehlercode);
        using var _ = response;

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Equal(FrontendUrl + "/login?anmeldung=fehler", response.Headers.Location!.OriginalString);
        Assert.Equal(FrontendUrl + AuthController.AnmeldungFehlerZiel, response.Headers.Location!.OriginalString);
        var zeile = Assert.Single(AnmeldeZeilen(logs));
        Assert.Equal(LogLevel.Warning, zeile.Level);
        Assert.Contains(fehlercode, zeile.Message);
        Assert.DoesNotContain("example.org", zeile.Message);
    }

    /// <summary>Ein Fehlercode in fremder Form geht nicht ins Log.</summary>
    [Fact]
    public async Task KeycloakCallback_OddErrorCode_IsNotLogged()
    {
        var (response, logs) = await CallbackMitFehlerAsync("Boese\nZeile");
        using var _ = response;

        Assert.Equal(FrontendUrl + AuthController.AnmeldungFehlerZiel, response.Headers.Location!.OriginalString);
        var zeile = Assert.Single(AnmeldeZeilen(logs));
        Assert.Contains("unbekannt", zeile.Message);
        Assert.DoesNotContain("Boese", zeile.Message);
    }

    [Theory]
    [InlineData("netzbegruenung", "netzbegruenung")]
    [InlineData(null, null)]
    [InlineData("", null)]
    [InlineData("NETZBEGRUENUNG", null)]
    [InlineData(" netzbegruenung", null)]
    [InlineData("einladung", null)]
    public void IdpHintFuer_OnlyTheFixedWeg(string? weg, string? expected)
    {
        Assert.Equal(expected, AuthController.IdpHintFuer(weg));
    }
}
