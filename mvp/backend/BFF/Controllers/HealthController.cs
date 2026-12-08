using System.Text.Json;
using Microsoft.AspNetCore.Mvc;

namespace BFF.Controllers;

/// <summary>
/// Health check that proxies to the semantic search service.
///
/// Reachable without login, for monitoring from outside. It therefore passes on only the overall
/// status and the timestamp: the individual checks (disk, memory, number of vectors) and any
/// connection error stay internal. The full answer is at /api/v1/health on the semantic search
/// service, inside the internal network (docs/DEPLOYMENT.md, "Monitoring").
///
/// The former GET /api/v1/stats is gone: nothing called it, and it handed out the internal Qdrant
/// address, the number of voters, disk, memory and the last backup to anyone.
/// EndpointPolicy.Blocked keeps the path closed, so YARP does not forward it either.
/// </summary>
[ApiController]
[Route("api/v1")]
public class HealthController : ControllerBase
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _configuration;
    private readonly ILogger<HealthController> _logger;

    public HealthController(
        IHttpClientFactory httpClientFactory,
        IConfiguration configuration,
        ILogger<HealthController> logger)
    {
        _httpClientFactory = httpClientFactory;
        _configuration = configuration;
        _logger = logger;
    }

    [HttpGet("health")]
    public async Task<IActionResult> GetHealth()
    {
        try
        {
            var backendUrl = GetBackendUrl();
            _logger.LogDebug("Proxying health check to: {BackendUrl}/api/v1/health", backendUrl);

            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(10);
            var response = await client.GetAsync($"{backendUrl}/api/v1/health");

            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning("Health check returned status code: {StatusCode}", response.StatusCode);
                return StatusCode((int)response.StatusCode, new { status = "unhealthy" });
            }

            return Ok(NurStatus(await response.Content.ReadAsStringAsync()));
        }
        catch (HttpRequestException ex)
        {
            _logger.LogError(ex, "Failed to connect to backend health endpoint");
            return StatusCode(503, new { status = "unhealthy" });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error during health check");
            return StatusCode(500, new { status = "unhealthy" });
        }
    }

    /// <summary>
    /// Reduces the answer of the semantic search service to status and timestamp. An answer
    /// without a readable status counts as unhealthy. That answer stays HTTP 200, like the
    /// semantic search itself, which always answers 200: monitoring reads the status field.
    /// </summary>
    public static object NurStatus(string antwortDesSuchdienstes)
    {
        try
        {
            using var payload = JsonDocument.Parse(antwortDesSuchdienstes);
            var root = payload.RootElement;
            if (root.ValueKind == JsonValueKind.Object
                && root.TryGetProperty("status", out var status)
                && status.ValueKind == JsonValueKind.String)
            {
                var timestamp = root.TryGetProperty("timestamp", out var zeit) && zeit.ValueKind == JsonValueKind.String
                    ? zeit.GetString()
                    : null;
                return new { status = status.GetString(), timestamp };
            }
        }
        catch (JsonException)
        {
        }

        return new { status = "unhealthy", timestamp = (string?)null };
    }

    private string GetBackendUrl()
    {
        var backendUrl = _configuration.GetValue<string>("BACKEND_URL")
            ?? Environment.GetEnvironmentVariable("BACKEND_URL")
            ?? "http://localhost:8000";

        return backendUrl.TrimEnd('/');
    }
}
