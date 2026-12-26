using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;
using Yarp.ReverseProxy.Configuration;
using Yarp.ReverseProxy.Transforms;
using BFF.Controllers;
using BFF.Services;
using BFF.Logging;
using BFF.Proxy;

var builder = WebApplication.CreateBuilder(args);

// Configure logging
builder.Logging.ClearProviders();
// Ausnahmen ohne ihren Fehlertext, der Eingabewerte tragen kann (#422).
builder.Logging.AddKonsoleOhneFehlertext();
// Schreibt Ausnahmen samt Fehlertext, aber nur an einen angehaengten Debugger, nie ins Log.
builder.Logging.AddDebug();
// YARP schreibt jede Weiterleitung samt Ziel-URL auf Information, ASP.NET Core jede Anfrage
// samt Pfad ("Request starting ..."). Seit #284 traegt kein Pfad des Frontends mehr eine
// Kennung; der Filter bleibt, damit nicht jede Anfrage samt Pfad und Query im Log steht und
// ein kuenftiger Pfad mit Kennung nicht dort landet. Wie uvicorn.access im Suchdienst erst
// ab Warning. Im Code statt nur in appsettings.json, damit es auch ohne die Datei gilt (#277).
builder.Logging.AddFilter("Yarp", LogLevel.Warning);
builder.Logging.AddFilter("Microsoft.AspNetCore", LogLevel.Warning);

var useKeycloak = builder.Configuration.GetValue<bool>("USE_KEYCLOAK", defaultValue: true);

// Create a logger for startup
using var loggerFactory = LoggerFactory.Create(loggingBuilder => loggingBuilder.AddKonsoleOhneFehlertext());
var startupLogger = loggerFactory.CreateLogger("Startup");
startupLogger.LogInformation("USE_KEYCLOAK is set to: {UseKeycloak}", useKeycloak);

// FRONTEND_URL is the origin the browser loads the SPA from. It drives the OIDC redirect
// and the CORS allowlist below. Required outside Development so a
// missing value fails at startup instead of silently redirecting users to localhost.
var frontendUrl = builder.Configuration.GetValue<string>("FRONTEND_URL");
if (string.IsNullOrWhiteSpace(frontendUrl))
{
    if (!builder.Environment.IsDevelopment())
    {
        throw new InvalidOperationException("FRONTEND_URL configuration is missing.");
    }
    frontendUrl = "http://localhost:4200";
}
frontendUrl = frontendUrl.TrimEnd('/');

// ADMIN_USER_IDS (kommasepariert) nennt Nutzerkennungen, die Adminrechte bekommen, ohne dass
// ein Claim sie ausweist. Gebraucht wird das, weil der Keycloak-Weg dafuer einen
// Protocol-Mapper im Realm braucht -- Konfiguration, die ausserhalb dieses Repos liegt und
// nicht jedem zur Verfuegung steht, der die Anwendung betreibt.
//
// Einmal hier zerlegt statt pro Request: die Liste aendert sich nur mit einem Neustart, und
// beide Verbraucher -- der YARP-Transform weiter unten und die Minimal-API /api/user-info --
// sind Closures, die diese Variable erfassen. Ungesetzt ergibt eine leere Liste, und dann
// entscheidet allein der Claim; das ist der Normalfall und kein Fehler.
var adminUserIds = AdminPolicy.ParseAllowlist(builder.Configuration.GetValue<string>("ADMIN_USER_IDS"));

// Nur die Anzahl, nicht die Kennungen: Nutzerkennungen sind personenbezogen und gehoeren
// nicht ins Log (siehe die Bereinigung der Logausgaben in derselben Haertungsrunde). Ganz
// weglassen laesst sich die Zeile aber nicht, sonst bliebe ein Tippfehler im
// Variablennamen unsichtbar -- die Liste waere dann still leer.
startupLogger.LogInformation("Admin allowlist: {Count} configured user ids", adminUserIds.Length);

// REDAKTION_USER_IDS: Rolle "Redaktion" ohne Claim, Format wie ADMIN_USER_IDS.
var redaktionUserIds = AdminPolicy.ParseAllowlist(builder.Configuration.GetValue<string>("REDAKTION_USER_IDS"));

// STARTKONTEN (kommasepariert, GLOSSARY.md "Startkonto"): Funktionskonten, fuer die der volle
// Name an den Suchdienst geht ("Redaktion Gut gesagt" statt "Redaktion G."). Derselbe Wert wie
// SEMANTIC_SEARCH_STARTKONTEN. Ungesetzt: alle Namen bleiben gekuerzt.
var startkonten = AdminPolicy.ParseAllowlist(builder.Configuration.GetValue<string>("STARTKONTEN"));
startupLogger.LogInformation("Startkonten: {Count} configured user ids", startkonten.Length);

if (useKeycloak)
{
    // Read Keycloak configuration from appsettings.json
    var keycloakSettings = builder.Configuration.GetSection("Keycloak");
    if (string.IsNullOrEmpty(keycloakSettings["Authority"]) ||
        string.IsNullOrEmpty(keycloakSettings["ClientId"]) ||
        string.IsNullOrEmpty(keycloakSettings["ClientSecret"]))
    {
        throw new InvalidOperationException("Keycloak configuration is missing required values.");
    }

    // Die Authority ist die Adresse des Realms, etwa https://<keycloak>/realms/gutgesagt
    // (#429: eigener Realm statt dem der Netzbegruenung; docs/KEYCLOAK_REALM.md). Ohne
    // Schraegstrich am Ende, so wie Keycloak den Issuer ausstellt; sonst schluege die
    // Pruefung des Issuers unten bei jeder Anmeldung fehl.
    var keycloakAuthority = keycloakSettings["Authority"]!.TrimEnd('/');
    startupLogger.LogInformation("Keycloak authority: {Authority}", keycloakAuthority);
    // KontoPruefung weist Cookies ab, deren Aussteller nicht dieser Realm ist (Realm-Wechsel).
    builder.Services.AddSingleton(new AnmeldeAussteller(keycloakAuthority));

    // Configure Keycloak OpenID Connect with Cookie Authentication
    builder.Services.AddAuthentication(options =>
    {
        options.DefaultScheme = CookieAuthenticationDefaults.AuthenticationScheme;
        options.DefaultChallengeScheme = OpenIdConnectDefaults.AuthenticationScheme;
    })
    .AddCookie(CookieAuthenticationDefaults.AuthenticationScheme, options =>
    {
        options.Cookie.Name = "GutGesagtAuthCookie";
        options.Cookie.SameSite = SameSiteMode.None;    // Allow cross-site cookies between bff and frontend
        options.Cookie.SecurePolicy = CookieSecurePolicy.Always; // Enforce HTTPS
        options.Cookie.HttpOnly = true; // Prevent client-side JavaScript from accessing the cookie

        // Explicit lifetime so the privacy policy can name a duration that is actually in the code.
        // Fourteen days, sliding: whoever uses the app at least once a fortnight stays signed in.
        // The ticket carries the Keycloak claims and the ID token, nothing else: SaveTokens is off
        // below, OnTokenValidated keeps only the ID token for id_token_hint at logout
        // (KeycloakAbmeldung). Managed auth (AuthController.cs) takes the same lifetime from this
        // handler.
        //
        // The lifetime only reaches the browser if the ticket is persistent (OnTicketReceived
        // below). Otherwise the cookie goes out without Expires, and Android discards it together
        // with the PWA process -- after a switch to another app or a share-sheet start.
        //
        // Trade-off: a user disabled in Keycloak stays signed in here until the cookie expires.
        // Closing that gap needs a silent refresh against Keycloak, which is deliberately not built.
        // A deleted account is the exception: its Kennung goes on the list of deleted accounts
        // (docs/LOESCHKONZEPT.md), and KontoPruefung rejects the cookie on the next request (#278).
        // Likewise a cookie from another realm (issuer != Authority, e.g. after the move to the
        // own realm, #429): it still carries the old Kennung, so KontoPruefung ends it.
        options.ExpireTimeSpan = TimeSpan.FromDays(14);
        options.SlidingExpiration = true;
        options.Events.OnValidatePrincipal = KontoPruefung.ValidatePrincipalAsync;
    }
    ) // Cookie for session handling
    .AddOpenIdConnect(OpenIdConnectDefaults.AuthenticationScheme, options =>
    {
        options.Authority = keycloakAuthority;
        options.ClientId = keycloakSettings["ClientId"];
        options.ClientSecret = keycloakSettings["ClientSecret"];
        options.ResponseType = "code";  // Authorization Code flow
        // No access or refresh token in the cookie, nothing reads them; the ID token is kept in
        // OnTokenValidated below.
        options.SaveTokens = false;
        options.Scope.Add("openid");
        options.Scope.Add("profile");
        options.Scope.Add("email");
        options.CallbackPath = "/signin-oidc";
        options.Events = new OpenIdConnectEvents
        {
            OnRedirectToIdentityProvider = context =>
            {
                // Force HTTPS as the scheme for the redirect URI
                var scheme = "https";
                var host = context.Request.Host;
                var path = context.Options.CallbackPath;
                context.ProtocolMessage.RedirectUri = $"{scheme}://{host}{path}";

                // "Mit Netzbegruenung anmelden" auf /login: gleich zum Identity Provider statt
                // ueber die Anmeldeseite des Realms. Der Wert kommt aus AuthController.IdpHintFuer,
                // also nur der feste Alias, nie etwas aus der Query.
                if (context.Properties.Parameters.TryGetValue(AuthController.IdpHintParameter, out var idpHint)
                    && idpHint is string alias)
                {
                    context.ProtocolMessage.SetParameter(AuthController.IdpHintParameter, alias);
                }
                return Task.CompletedTask;
            },
            OnTokenValidated = context =>
            {
                // Only the ID token, for id_token_hint when signing out of the realm
                // (KeycloakAbmeldung): without it Keycloak asks for confirmation. It carries the
                // same claims as the ticket (Kennung, name, mail). Code flow: the token comes from
                // the token endpoint.
                var idToken = context.TokenEndpointResponse?.IdToken ?? context.ProtocolMessage?.IdToken;
                if (!string.IsNullOrEmpty(idToken))
                {
                    context.Properties!.StoreTokens([
                        new AuthenticationToken { Name = KeycloakAbmeldung.IdTokenName, Value = idToken }
                    ]);
                }
                return Task.CompletedTask;
            },
            OnRemoteFailure = context =>
            {
                // Keycloak schickt den Browser mit Fehler zurueck, oder state bzw. Correlation-Cookie
                // fehlen. Ohne diesen Zweig endete das mit 500; so landet man auf /login mit einer
                // kurzen Meldung (16.12.2026). Abbruch (access_denied, state/Correlation) und andere
                // Fehler getrennt: Services/AnmeldeRueckkehr.cs. Ins Log nur Fehlercode und Typ.
                var fehlercode = AnmeldeRueckkehr.Fehlercode(context.Failure, context.Request);
                var abbruch = AnmeldeRueckkehr.IstAbbruch(fehlercode, context.Failure);
                var anmeldeLogger = context.HttpContext.RequestServices.GetRequiredService<ILoggerFactory>()
                    .CreateLogger("Anmeldung");
                if (abbruch)
                {
                    anmeldeLogger.LogInformation(
                        "Keycloak-Anmeldung abgebrochen: {Fehlercode} ({Fehlertyp})",
                        fehlercode ?? "-", context.Failure?.GetType().Name);
                }
                else
                {
                    anmeldeLogger.LogWarning(
                        "Keycloak-Anmeldung gescheitert: {Fehlercode} ({Fehlertyp})",
                        fehlercode ?? "-", context.Failure?.GetType().Name);
                }
                context.Response.Redirect(frontendUrl
                    + (abbruch ? AuthController.AnmeldungAbgebrochenZiel : AuthController.AnmeldungFehlerZiel));
                context.HandleResponse();
                return Task.CompletedTask;
            },
            OnTicketReceived = context =>
            {
                // Runs right before the OIDC handler signs in with the cookie scheme, with the
                // properties it signs in with. Persistent, so the cookie carries Expires; the
                // lifetime itself stays on the cookie handler (no ExpiresUtc here). The
                // redirect target comes from AuthController.LoginKeycloak and is kept as is.
                context.Properties!.IsPersistent = true;
                return Task.CompletedTask;
            }
        };
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = keycloakAuthority,
            ValidateAudience = true,
            ValidAudience = keycloakSettings["ClientId"],
            ValidateLifetime = true
        };
    });
}
else
{
    // Nur die Direktanmeldung (Beta-Zugang, AuthController). Die fruehere Dummy-Anmeldung
    // (POST /login, ein fester Nutzer mit Passwort im Repo) gibt es seit #488 nicht mehr.
    builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
                   .AddCookie(options =>
                   {
                       options.Cookie.Name = "GutGesagtAuthCookie";
                       options.Cookie.SameSite = SameSiteMode.Lax;    // Allow same-site cookies
                       options.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest; // Allow HTTP in dev
                       options.Cookie.HttpOnly = true; // Prevent client-side JavaScript access
                       // Same lifetime as the Keycloak branch, see the comment there.
                       options.ExpireTimeSpan = TimeSpan.FromDays(14);
                       options.SlidingExpiration = true;
                       options.Events.OnValidatePrincipal = KontoPruefung.ValidatePrincipalAsync;
                   });
}

// Authorization -- in beiden Betriebsarten, weil der Auth-Gate in der Proxy-Pipeline
// jetzt ebenfalls in beiden laeuft. Vorher stand die Registrierung nur im else-Zweig.
builder.Services.AddAuthorization();


// Read the backend URL from an environment variable (use localhost:8000 as default for local dev)
var backendUrlFromConfig = builder.Configuration.GetValue<string>("BACKEND_URL");
var backendUrlFromEnv = Environment.GetEnvironmentVariable("BACKEND_URL");

// Log backend URL sources
startupLogger.LogDebug("BACKEND_URL from Configuration: '{ConfigUrl}'", backendUrlFromConfig);
startupLogger.LogDebug("BACKEND_URL from Environment: '{EnvUrl}'", backendUrlFromEnv);

var backendUrl = backendUrlFromConfig ?? backendUrlFromEnv ?? "http://localhost:8000";

// Trim all whitespace from the URL
backendUrl = backendUrl?.Trim();

// Validate and sanitize the backend URL
if (string.IsNullOrWhiteSpace(backendUrl))
{
    backendUrl = "http://localhost:8000";
    startupLogger.LogWarning("BACKEND_URL was empty, using default: {DefaultUrl}", backendUrl);
}

// Ensure the URL is properly formatted
if (!backendUrl.StartsWith("http://") && !backendUrl.StartsWith("https://"))
{
    backendUrl = "http://" + backendUrl;
    startupLogger.LogWarning("BACKEND_URL did not have a scheme, added http:// prefix");
}

// Remove any trailing slashes
backendUrl = backendUrl.TrimEnd('/');

startupLogger.LogInformation("BACKEND_URL configured: '{BackendUrl}'", backendUrl);

// Add services to the container.
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddControllers();

// Register HttpClient for health checks and other API calls
builder.Services.AddHttpClient();

// Register ManagedUserService
builder.Services.AddSingleton<ManagedUserService>();
// Read by KontoPruefung on every request with an auth cookie, in both modes
builder.Services.AddSingleton<GeloeschteKontenService>();

// Validate backend URL can be parsed
try
{
    var uri = new Uri(backendUrl);
    // Backend URL validation successful
    startupLogger.LogDebug("Backend URL validation successful - {Scheme}://{Host}:{Port}", uri.Scheme, uri.Host, uri.Port);
}
catch (Exception ex)
{
    startupLogger.LogError(ex, "Invalid backend URL '{BackendUrl}'", backendUrl);
    throw new InvalidOperationException($"BACKEND_URL is not a valid URI: {backendUrl}", ex);
}

// Add YARP services
builder.Services.AddReverseProxy()
    .LoadFromMemory(
    [
        new RouteConfig()
        {
            RouteId = "all_routes",
            ClusterId = "backend_cluster",
            Match = new RouteMatch
            {
                Path = "{**catch-all}" // Forward all paths
            }
        }
    ],
    [
        new ClusterConfig()
        {
            ClusterId = "backend_cluster",
            Destinations = new Dictionary<string, DestinationConfig>(StringComparer.OrdinalIgnoreCase)
            {
                { "backend", new DestinationConfig() { Address = backendUrl } }
            }
        }
    ])
    .AddTransforms(builderContext =>
    {
        builderContext.AddRequestTransform(transformContext =>
            {
                try
                {
                    var httpContext = transformContext.HttpContext;
                    var logger = httpContext.RequestServices.GetRequiredService<ILogger<Program>>();

                    logger.LogTrace("Processing request transform for path: {Path}", httpContext.Request.Path.Value);

                    IdentityHeaderTransform.Apply(
                        transformContext.ProxyRequest,
                        httpContext.User,
                        httpContext.Request.Path.Value,
                        adminUserIds,
                        logger,
                        startkonten,
                        redaktionUserIds);
                }
                catch (Exception ex)
                {
                    var logger = transformContext.HttpContext.RequestServices.GetRequiredService<ILogger<Program>>();
                    // Ohne Pfad: er ist Eingabe, oft genau die, die den Fehler ausloeste (#422).
                    logger.LogError(ex, "Request transform error");
                    throw;
                }

                return ValueTask.CompletedTask;
            });
    });


// Add CORS policy.
// The browser sends the *frontend's* origin, so FRONTEND_URL is the source of truth and each
// environment trusts only its own frontend. CORS_ALLOWED_ORIGINS (comma-separated) adds extra
// origins without a rebuild -- e.g. a second domain during a migration.
var corsOrigins = new[] { frontendUrl }
    .Concat((builder.Configuration.GetValue<string>("CORS_ALLOWED_ORIGINS") ?? string.Empty)
        .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
    .Where(origin => !string.IsNullOrWhiteSpace(origin))
    .Select(origin => origin.TrimEnd('/')) // a trailing slash never matches an Origin header
    .Distinct(StringComparer.OrdinalIgnoreCase)
    .ToArray();

if (builder.Environment.IsDevelopment())
{
    corsOrigins = corsOrigins
        .Concat(["http://localhost:4200", "http://localhost"])
        .Distinct(StringComparer.OrdinalIgnoreCase)
        .ToArray();
}

startupLogger.LogInformation("CORS allowed origins: {Origins}", string.Join(", ", corsOrigins));

// POST /api/auth/logout answers in the BFF itself: only from the own app (EigeneHerkunft).
builder.Services.AddSingleton(new EigeneHerkunft(corsOrigins));
builder.Services.AddSingleton<KeycloakAbmeldung>();

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowSpecificOrigin",
        policy =>
        {
            policy.WithOrigins(corsOrigins)
                  .AllowAnyMethod()
                  .AllowAnyHeader()
                  .AllowCredentials();
        });
});

builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedProto
                             | Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedHost;

    // The default known-proxy list covers loopback only, so the Docker bridge gateway counts as an
    // unknown proxy and X-Forwarded-Proto gets dropped -- the app then treats every request as
    // plain http. Clearing both lists switches the proxy check off instead of pinning a CIDR,
    // which would break as soon as Docker hands out a different bridge network.
    //
    // This is safe only as long as the container port stays bound to 127.0.0.1 and nginx remains
    // the sole route in, so no external client can set these headers itself. Revisit if the
    // published port or the reverse proxy in front of it ever changes.
    options.KnownNetworks.Clear();
    options.KnownProxies.Clear();
});

// Without an explicit key ring, DataProtection writes to ~/.aspnet/DataProtection-Keys inside the
// container layer, so every recreate mints new keys and invalidates every GutGesagtAuthCookie
// along with any in-flight OIDC correlation cookie. /keys is expected to be a mounted volume; if
// it is not, the directory is simply created in the container layer and behaviour matches today's.
//
// Der Pfad ist ueberschreibbar, weil er sonst als absoluter Pfad im Code steht: der Testhost
// muesste dann /keys auf der Maschine anlegen duerfen, auf der die Tests laufen. Ein leerer oder
// nur aus Leerzeichen bestehender Wert zaehlt als nicht gesetzt -- eine durchgereichte, aber
// unbefuellte Variable darf den Schluesselring nicht ins Arbeitsverzeichnis verschieben.
var dataProtectionKeysPath = builder.Configuration.GetValue<string>("DATAPROTECTION_KEYS_PATH");
if (string.IsNullOrWhiteSpace(dataProtectionKeysPath))
{
    dataProtectionKeysPath = "/keys";
}

builder.Services.AddDataProtection()
    .PersistKeysToFileSystem(new DirectoryInfo(dataProtectionKeysPath.Trim()))
    .SetApplicationName("gutgesagt-bff");

var app = builder.Build();

// Configure the HTTP request pipeline.

// Must run before anything that reads the request scheme or issues cookies -- notably
// UseHttpsRedirection below and the OIDC handler, whose correlation and nonce cookies default to
// SameSite=None with SecurePolicy=SameAsRequest. Without the forwarded scheme those cookies go out
// without the Secure flag, browsers reject them, and the Keycloak callback fails correlation.
app.UseForwardedHeaders();

// Schutz-Header an jeder Antwort des BFF, auch an 401, 403, Umleitungen und dem, was YARP vom
// Suchdienst durchreicht: nicht einrahmbar (Klicks unterschieben), kein Raten des Inhaltstyps,
// nach aussen nur die Herkunft als Referrer. Dieselben vier setzt der nginx des Frontends
// (nginx.conf). OnStarting, damit sie auch gelten, wenn eine spaetere Stufe die Antwort schreibt.
app.Use(async (context, next) =>
{
    context.Response.OnStarting(() =>
    {
        var kopf = context.Response.Headers;
        kopf["X-Frame-Options"] = "DENY";
        kopf["Content-Security-Policy"] = "frame-ancestors 'none'";
        kopf["X-Content-Type-Options"] = "nosniff";
        kopf["Referrer-Policy"] = "strict-origin";
        return Task.CompletedTask;
    });

    await next();
});

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseHttpsRedirection();

// Configure app to use port 5054 - Use HTTP and not HTTPS as the reverse proxy in front of our app will handle HTTPS
app.Urls.Add("http://*:5054");

// Use CORS policy
app.UseCors("AllowSpecificOrigin");

// Add error handling middleware to catch proxy errors
app.Use(async (context, next) =>
{
    try
    {
        await next();
    }
    catch (UriFormatException ex)
    {
        var logger = context.RequestServices.GetRequiredService<ILogger<Program>>();
        // Ohne Pfad: er ist Eingabe, oft genau die, die den Fehler ausloeste (#422).
        logger.LogError(ex, "UriFormatException caught for {Method}", context.Request.Method);

        context.Response.StatusCode = 502;
        // Fester Text: Der Ausnahmetext nennt die Adresse, die nicht zu lesen war, und gehoert
        // ins Protokoll, nicht in die Antwort.
        await context.Response.WriteAsync("Proxy configuration error");
    }
    catch (Exception ex)
    {
        var logger = context.RequestServices.GetRequiredService<ILogger<Program>>();
        logger.LogError(ex, "Unhandled exception in proxy middleware");
        throw;
    }
});

// Endpunkte, die am Rand nicht erreichbar sein sollen, moeglichst frueh abweisen --
// vor Routing, Authentifizierung und Proxy, und bewusst ausserhalb jeder
// USE_KEYCLOAK-Verzweigung, damit die Sperre in jeder Betriebsart gilt.
// 404 statt 403: dass es die Route ueberhaupt gibt, ist keine Information, die
// nach aussen gehoert.
app.Use(async (context, next) =>
{
    if (EndpointPolicy.IsBlocked(context.Request.Path.Value))
    {
        var logger = context.RequestServices.GetRequiredService<ILogger<Program>>();
        logger.LogWarning("Blocked request to internal endpoint: {Path}", context.Request.Path.Value);

        context.Response.StatusCode = 404;
        return;
    }

    await next();
});

// Use routing first, then authentication and authorization middleware
app.UseRouting();
app.UseAuthentication();
app.UseAuthorization();

// Map controllers for the new AuthController
app.MapControllers();

// Note: /login endpoint removed to allow Angular routing to handle login page
// Authentication is now handled through AuthController endpoints:
// - /api/auth/login/managed for Gut gesagt managed auth
// - /api/auth/login/keycloak for Keycloak auth
// - /api/auth/logout for logout (handles both Keycloak and managed users)


// Endpoint for frontend to retrieve user info
app.MapGet("/api/user-info", (HttpContext context, ILogger<Program> logger) =>
{
    logger.LogDebug("/api/user-info called");

    if (context.User.Identity?.IsAuthenticated == true)
    {
        var userId = ClaimUtilities.GetUserId(context.User);
        var userName = ClaimUtilities.GetUserName(context.User);
        // Je Typ der erste Wert: Ein Claim kann mehrfach vorkommen (zwei Rollen in "role"),
        // das Frontend erwartet aber einen Text je Typ.
        var claims = context.User.Claims
            .GroupBy(c => c.Type)
            .ToDictionary(g => g.Key, g => g.First().Value);

        // Dieselbe Entscheidung wie im IdentityHeaderTransform, und deshalb aus derselben
        // Quelle: das Frontend zeichnet seinen AdminGuard aus diesem Wert, das Backend
        // seine admin-only-Endpunkte aus X-Is-Admin. Liefen die beiden Pruefungen
        // auseinander, saehe jemand den Adminbereich, dessen Aufrufe darin 403 ergeben --
        // oder umgekehrt.
        var isAdmin = AdminPolicy.IsAdmin(context.User, adminUserIds);
        var isRedaktion = RedaktionPolicy.IsRedaktion(context.User, redaktionUserIds);

        logger.LogDebug("/api/user-info   User is authenticated, return ok and user info");
        return Results.Ok(new
        {
            IsAuthenticated = true,
            UserId = userId,
            UserName = userName,
            IsAdmin = isAdmin,
            IsRedaktion = isRedaktion,
            Claims = claims
        });
    }
    // Besucher bekommen 200 mit IsAuthenticated = false, keine 401: Das Frontend fragt hier
    // bei jedem Seitenaufruf. Am IPv4-Gateway sperrt fail2ban eine IP nach 20 Antworten 401
    // in 5 Minuten, und im Saal-WLAN teilen sich hunderte Besucher eine IP (BDK). Eine
    // Sitzung, die das Cookie-Handling eben verworfen hat (Konto geloescht, alter Realm),
    // landet ebenfalls hier; das geloeschte Cookie geht mit derselben Antwort raus.
    logger.LogDebug("/api/user-info   User is not authenticated, return ok with IsAuthenticated = false");
    return Results.Ok(new
    {
        IsAuthenticated = false,
        UserId = (string?)null,
        UserName = (string?)null,
        IsAdmin = false,
        IsRedaktion = false,
        Claims = (Dictionary<string, string>?)null
    });
});


// Endpoint for frontend to check user login status
app.MapGet("/api/check-session", (HttpContext context, ILogger<Program> logger) =>
{
    var isAuthenticated = context.User.Identity?.IsAuthenticated == true;

    logger.LogDebug("/api/check-session called, returning IsAuthenticated: {IsAuthenticated}", isAuthenticated);

    // Immer 200, die Antwort steht im Feld: aus demselben Grund wie bei /api/user-info.
    // Die echten 401 bleiben dort, wo eine Anmeldung fehlt, die gebraucht wird (Auth-Gate).
    return Results.Ok(new { IsAuthenticated = isAuthenticated });
});

// Der Auth-Gate stand bisher in einem if (useKeycloak); der else-Zweig mappte den Proxy
// ohne jede Pruefung. Damit haing die Frage, ob ueberhaupt etwas Anmeldung verlangt, an
// einer Betriebsart-Variablen statt an der Endpunkt-Definition. Er gilt jetzt in beiden
// Modi -- die Anmeldung selbst kommt entweder von Keycloak oder von der
// Direktanmeldung, aber ob sie noetig ist, entscheidet allein EndpointPolicy.
//
// Davor steht die Herkunftspruefung: Was etwas aendert (alles ausser GET, HEAD, OPTIONS), geht
// nur weiter, wenn es aus der eigenen App kommt (EigeneHerkunft). Das Anmelde-Cookie reist im
// Keycloak-Betrieb mit SameSite=None auch mit Anfragen fremder Seiten, und der Suchdienst
// liest einen Koerper ohne Content-Type als JSON; ohne diese Pruefung konnte eine fremde Seite
// im Namen eines angemeldeten Besuchers schreiben. 403 statt 401: Anmelden hilft hier nicht.
app.MapReverseProxy(proxyPipeline =>
{
    proxyPipeline.UseAuthorization();
    proxyPipeline.Use(async (context, next) =>
    {
        if (!context.RequestServices.GetRequiredService<EigeneHerkunft>().ErlaubtOderNurLesend(context.Request))
        {
            // Ohne Pfad (Eingabe, #422). Origin und Host, damit eine Fehlkonfiguration
            // (FRONTEND_URL, Proxy schreibt den Host um) im Log erkennbar ist.
            context.RequestServices.GetRequiredService<ILogger<Program>>().LogWarning(
                "Proxied {Method} rejected: foreign origin {Origin} for host {Host}",
                AuthController.FuerLog(context.Request.Method),
                AuthController.FuerLog(context.Request.Headers.Origin.ToString()),
                AuthController.FuerLog(context.Request.Host.Value));
            context.Response.StatusCode = 403;
            await context.Response.WriteAsync("Foreign origin");
            return;
        }

        // Request.Path ist der Pfad ohne Query-String, und EndpointPolicy matcht auf
        // Praefix an einer Segmentgrenze. Das bisherige Contains haette bei einem
        // angehaengten "?next=/api/v1/search/" den Gate geoeffnet.
        if (!EndpointPolicy.IsAnonymousAllowed(context.Request.Path.Value)
            && context.User.Identity?.IsAuthenticated != true)
        {
            context.Response.StatusCode = 401;
            await context.Response.WriteAsync("Authentication required");
            return;
        }

        await next();
    });
});


app.Run();


public class ClaimUtilities
{

    public static string GetUserId(ClaimsPrincipal principal)
    {
        return GetUserIdClaim(principal)?.Value;
    }

    /// <summary>Der Claim, der die Kennung traegt; sein Issuer ist der Aussteller (AnmeldeAussteller).</summary>
    public static Claim? GetUserIdClaim(ClaimsPrincipal principal)
    {
        return principal.Claims.FirstOrDefault(c => c.Type == "sub")
            ?? principal.Claims.FirstOrDefault(c => c.Type == ClaimTypes.NameIdentifier);
    }

    public static string GetUserName(ClaimsPrincipal principal)
    {
        return principal.Claims.FirstOrDefault(c => c.Type == ClaimTypes.Name)?.Value
        ?? principal.Claims.FirstOrDefault(c => c.Type == "name")?.Value
        ?? principal.Claims.FirstOrDefault(c => c.Type == ClaimTypes.GivenName)?.Value;
    }

}

/// <summary>
/// Nur damit der Testhost den Einstiegspunkt findet: Top-Level-Statements erzeugen eine
/// interne Program-Klasse, auf die WebApplicationFactory&lt;Program&gt; aus einer anderen
/// Assembly nicht zugreifen kann. Siehe BFF.Tests/Proxy/AuthGatePipelineTests.cs.
/// </summary>
public partial class Program { }
