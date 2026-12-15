using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using BFF.Controllers;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace BFF.Tests.Controllers;

/// <summary>
/// /api/v1/health ist ohne Anmeldung erreichbar. Nach aussen geht nur der Gesamtstatus,
/// nicht die Einzelpruefungen des Suchdienstes (Platte, Speicher, Zahl der Vektoren).
/// </summary>
public class HealthControllerTests
{
    private const string AntwortDesSuchdienstes = """
        {"status":"degraded","timestamp":"2026-01-01T00:00:00",
         "checks":{"disk":{"status":"critical","total_gb":100.0,"percent_used":95.0},
                   "memory":{"status":"healthy","total_gb":16.0},
                   "qdrant":{"status":"healthy","vectors_count":1234}}}
        """;

    [Fact]
    public void NurStatus_BehaeltStatusUndZeitpunkt()
    {
        using var payload = JsonDocument.Parse(JsonSerializer.Serialize(
            HealthController.NurStatus(AntwortDesSuchdienstes)));

        Assert.Equal("degraded", payload.RootElement.GetProperty("status").GetString());
        Assert.Equal("2026-01-01T00:00:00", payload.RootElement.GetProperty("timestamp").GetString());
    }

    [Fact]
    public void NurStatus_LaesstDieEinzelpruefungenWeg()
    {
        var text = JsonSerializer.Serialize(HealthController.NurStatus(AntwortDesSuchdienstes));

        Assert.DoesNotContain("checks", text);
        Assert.DoesNotContain("vectors_count", text);
        Assert.DoesNotContain("total_gb", text);
    }

    [Theory]
    [InlineData("kein json")]
    [InlineData("[]")]
    [InlineData("{}")]
    public void NurStatus_UnlesbareAntwort_IstUnhealthy(string antwort)
    {
        using var payload = JsonDocument.Parse(JsonSerializer.Serialize(HealthController.NurStatus(antwort)));

        Assert.Equal("unhealthy", payload.RootElement.GetProperty("status").GetString());
    }

    private sealed class FesteAntwort(string inhalt) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(inhalt, Encoding.UTF8, "application/json")
            });
    }

    private sealed class Fabrik(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
    }

    [Fact]
    public async Task GetHealth_GibtNurStatusUndZeitpunktWeiter()
    {
        // Der Erfolgsweg an der Action selbst: die Antwort des Suchdienstes kommt mit 200
        // und allen Einzelpruefungen, hinaus gehen nur status und timestamp.
        var konfiguration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["BACKEND_URL"] = "http://suchdienst.beispiel:8000" })
            .Build();
        var controller = new HealthController(
            new Fabrik(new FesteAntwort(AntwortDesSuchdienstes)),
            konfiguration,
            NullLogger<HealthController>.Instance);

        var ergebnis = Assert.IsType<OkObjectResult>(await controller.GetHealth());
        var text = JsonSerializer.Serialize(ergebnis.Value);

        Assert.Contains("\"status\":\"degraded\"", text);
        Assert.DoesNotContain("checks", text);
        Assert.DoesNotContain("vectors_count", text);
    }
}
