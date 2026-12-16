using Xunit;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.Net.Http.Headers;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text.Json;
using System.Threading.Tasks;

namespace BFF.Tests.Controllers;

/// <summary>
/// Abmelden nach einer Keycloak-Anmeldung, durch die echte Pipeline (Anmeldung wie in
/// KeycloakLoginCookieTests). Anlass: Das Abmelden loeschte nur das Cookie des BFF, die
/// Sitzung im Realm lief weiter, und "Mit Netzbegruenung anmelden" meldete am geteilten Geraet
/// die naechste Person still als die vorige an.
/// </summary>
public class KeycloakAbmeldenTests
{
    private const string FrontendUrl = KeycloakLoginCookieTests.FrontendUrl;

    private static HttpClient Client(WebApplicationFactory<Program> factory) =>
        factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = false });

    /// <summary>Alle Teile des Anmelde-Cookies (auch Chunks) als Cookie-Header.</summary>
    private static string AnmeldeCookies(HttpResponseMessage login) =>
        string.Join("; ", SetCookieHeaderValue.ParseList(login.Headers.GetValues("Set-Cookie").ToList())
            .Where(c => c.Name.Value!.StartsWith("GutGesagtAuthCookie", StringComparison.Ordinal))
            .Select(c => $"{c.Name}={c.Value}"));

    private static async Task<HttpResponseMessage> AbmeldenAsync(HttpClient client, string? cookies, string? origin, string? fetchSite = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/logout")
        {
            Content = new StringContent("{}", System.Text.Encoding.UTF8, "application/json")
        };
        if (cookies is not null) request.Headers.Add("Cookie", cookies);
        if (origin is not null) request.Headers.Add("Origin", origin);
        if (fetchSite is not null) request.Headers.Add("Sec-Fetch-Site", fetchSite);
        return await client.SendAsync(request);
    }

    /// <summary>action und Felder des Abmelde-Formulars, oder null ohne Formular.</summary>
    private static async Task<(string Action, Dictionary<string, string> Felder)?> Formular(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var formular = json.RootElement.GetProperty("abmeldeFormular");
        if (formular.ValueKind == JsonValueKind.Null) return null;
        var felder = formular.GetProperty("felder").EnumerateObject().ToDictionary(p => p.Name, p => p.Value.GetString()!);
        return (formular.GetProperty("action").GetString()!, felder);
    }

    private static async Task<string> RedirectUrl(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return json.RootElement.GetProperty("redirectUrl").GetString()!;
    }

    private static bool LoeschtAnmeldeCookie(HttpResponseMessage response) =>
        response.Headers.TryGetValues("Set-Cookie", out var values)
        && SetCookieHeaderValue.ParseList(values.ToList())
            .Any(c => c.Name == "GutGesagtAuthCookie" && c.Expires < DateTimeOffset.UtcNow);

    [Fact]
    public async Task Logout_Keycloak_ReturnsEndSessionWithIdTokenHint_AndDeletesCookie()
    {
        var (host, endpoint) = KeycloakLoginCookieTests.CreateHost();
        using var factory = host;
        using var client = Client(factory);
        using var login = await KeycloakLoginCookieTests.LoginMitAsync(client, endpoint, returnUrl: null);

        using var response = await AbmeldenAsync(client, AnmeldeCookies(login), FrontendUrl);

        var (action, felder) = (await Formular(response))!.Value;
        // POST-Formular: das ID-Token steht nicht in einer Adresse (Verlauf, Zugriffslog)
        Assert.Equal(KeycloakLoginCookieTests.EndSessionEndpoint, action);
        Assert.Equal(new[] { "id_token_hint", "post_logout_redirect_uri" }, felder.Keys.OrderBy(k => k));
        Assert.Equal(FrontendUrl + "/", felder["post_logout_redirect_uri"]);
        Assert.DoesNotContain("id_token_hint", await RedirectUrl(response));
        var hint = new JsonWebToken(felder["id_token_hint"]);
        Assert.Equal(KeycloakLoginCookieTests.Kennung, hint.Subject);
        Assert.Equal(KeycloakLoginCookieTests.Authority, hint.Issuer);
        Assert.True(LoeschtAnmeldeCookie(response));
    }

    [Fact]
    public async Task Logout_Keycloak_WithoutEndSessionEndpoint_EndsLocally()
    {
        var (host, endpoint) = KeycloakLoginCookieTests.CreateHost(mitEndSession: false);
        using var factory = host;
        using var client = Client(factory);
        using var login = await KeycloakLoginCookieTests.LoginMitAsync(client, endpoint, returnUrl: null);

        using var response = await AbmeldenAsync(client, AnmeldeCookies(login), FrontendUrl);

        Assert.Equal(FrontendUrl, await RedirectUrl(response));
        Assert.Null(await Formular(response));
        Assert.True(LoeschtAnmeldeCookie(response));
    }

    [Fact]
    public async Task Logout_WithoutSession_ReturnsFrontend()
    {
        var (host, _) = KeycloakLoginCookieTests.CreateHost();
        using var factory = host;
        using var client = Client(factory);

        using var response = await AbmeldenAsync(client, cookies: null, FrontendUrl);

        Assert.Equal(FrontendUrl, await RedirectUrl(response));
    }

    [Theory]
    [InlineData("https://evil.example", null)]
    [InlineData("null", null)]
    [InlineData("http://localhost.evil.example", null)]
    [InlineData(null, "cross-site")]
    public async Task Logout_FromForeignOrigin_IsRejected_AndKeepsTheSession(string? origin, string? fetchSite)
    {
        var (host, endpoint) = KeycloakLoginCookieTests.CreateHost();
        using var factory = host;
        using var client = Client(factory);
        using var login = await KeycloakLoginCookieTests.LoginMitAsync(client, endpoint, returnUrl: null);

        using var response = await AbmeldenAsync(client, AnmeldeCookies(login), origin, fetchSite);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.False(LoeschtAnmeldeCookie(response));
    }

    /// <summary>
    /// Ueber den nginx des Frontends (gleiche Adresse, Host ohne Port) und ohne Origin (Werkzeug)
    /// kommt das Abmelden durch, ebenso aus der CORS-Liste.
    /// </summary>
    [Theory]
    [InlineData(FrontendUrl, null)]
    [InlineData("http://localhost:8080", "same-origin")]
    [InlineData(null, null)]
    public async Task Logout_FromOwnApp_GetsThrough(string? origin, string? fetchSite)
    {
        var (host, endpoint) = KeycloakLoginCookieTests.CreateHost();
        using var factory = host;
        using var client = Client(factory);
        using var login = await KeycloakLoginCookieTests.LoginMitAsync(client, endpoint, returnUrl: null);

        using var response = await AbmeldenAsync(client, AnmeldeCookies(login), origin, fetchSite);

        Assert.Equal(KeycloakLoginCookieTests.EndSessionEndpoint, (await Formular(response))!.Value.Action);
    }
}
