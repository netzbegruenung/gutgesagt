using Xunit;
using Microsoft.AspNetCore.Mvc.Testing;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Threading.Tasks;

namespace BFF.Tests.Proxy;

/// <summary>
/// Die vier Schutz-Header stehen an jeder Antwort des BFF, durch die echte Pipeline geprueft:
/// an dem, was YARP weiterleiten wollte (502, kein Backend), an der Abweisung des Gates (401),
/// an der Sperrliste (404) und an einer Antwort, die das BFF selbst schreibt.
///
/// Anlass: Die App liess sich in fremde Seiten einrahmen; ausser HSTS vom vorgelagerten nginx
/// kam kein Schutz-Header an (gemessen am 26.12.2026). Der nginx des Frontends setzt dieselben
/// vier (nginx.conf, scripts/tests/test_nginx_schutzkopf.py).
/// </summary>
public class SchutzKopfPipelineTests
{
    private static async Task<HttpResponseMessage> Antwort(string pfad, bool useKeycloak)
    {
        using var factory = AuthGatePipelineTests.CreateHost(useKeycloak);
        using var client = factory.CreateClient(
            new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        return await client.GetAsync(pfad);
    }

    private static string? Kopf(HttpResponseMessage antwort, string name) =>
        antwort.Headers.TryGetValues(name, out var werte) && werte is not null ? string.Join(",", werte) : null;

    [Theory]
    [InlineData("/api/v1/search/searchByText", HttpStatusCode.BadGateway, true)]    // weitergeleitet
    [InlineData("/api/v1/search/searchByText", HttpStatusCode.BadGateway, false)]
    [InlineData("/api/v1/statement/addStatement", HttpStatusCode.Unauthorized, true)]  // Gate
    [InlineData("/api/v1/statement/addStatement", HttpStatusCode.Unauthorized, false)]
    public async Task JedeAntwort_TraegtDieSchutzKopfzeilen(string pfad, HttpStatusCode erwartet, bool useKeycloak)
    {
        using var antwort = await Antwort(pfad, useKeycloak);

        Assert.Equal(erwartet, antwort.StatusCode);
        Assert.Equal("DENY", Kopf(antwort, "X-Frame-Options"));
        Assert.Equal("frame-ancestors 'none'", Kopf(antwort, "Content-Security-Policy"));
        Assert.Equal("nosniff", Kopf(antwort, "X-Content-Type-Options"));
        Assert.Equal("strict-origin", Kopf(antwort, "Referrer-Policy"));
    }

    [Theory]
    [InlineData("/docs")]
    [InlineData("/openapi.json")]
    [InlineData("/api/v1/seeding/start")]
    public async Task GesperrterPfad_TraegtSieAuch_UndErreichtDasBackendNicht(string pfad)
    {
        using var antwort = await Antwort(pfad, useKeycloak: true);

        Assert.Equal(HttpStatusCode.NotFound, antwort.StatusCode);
        Assert.Equal("DENY", Kopf(antwort, "X-Frame-Options"));
        Assert.Equal("nosniff", Kopf(antwort, "X-Content-Type-Options"));
    }

    [Fact]
    public async Task JederKopf_StehtGenauEinmal()
    {
        using var antwort = await Antwort("/api/v1/search/searchByText", useKeycloak: false);

        foreach (var name in new[] { "X-Frame-Options", "Content-Security-Policy", "X-Content-Type-Options", "Referrer-Policy" })
        {
            Assert.True(antwort.Headers.TryGetValues(name, out var werte), name);
            Assert.NotNull(werte);
            Assert.Single(werte.ToList());
        }
    }
}
