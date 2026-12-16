using Xunit;
using System;
using BFF.Services;

namespace BFF.Tests.Services;

public class KeycloakAbmeldungTests
{
    [Theory]
    [InlineData("https://gutgesagt.example", "https://gutgesagt.example/")]
    [InlineData("https://gutgesagt.example/", "https://gutgesagt.example/")]
    [InlineData(" http://localhost:8080// ", "http://localhost:8080/")]
    public void Rueckkehr_IsTheAppWithTrailingSlash(string frontendUrl, string expected)
    {
        // Der Realm erlaubt https://<app>/* -- ohne Schraegstrich nach dem Host passt das nicht.
        Assert.Equal(expected, KeycloakAbmeldung.Rueckkehr(frontendUrl));
    }

    [Fact]
    public void Formular_CarriesHintAndReturn_AsFields()
    {
        var formular = KeycloakAbmeldung.Formular(
            "https://kc.example/realms/gutgesagt/protocol/openid-connect/logout",
            "a.b.c",
            "https://gutgesagt.example/");

        Assert.Equal("https://kc.example/realms/gutgesagt/protocol/openid-connect/logout", formular.Action);
        Assert.Equal("a.b.c", formular.Felder["id_token_hint"]);
        Assert.Equal("https://gutgesagt.example/", formular.Felder["post_logout_redirect_uri"]);
        Assert.Equal(2, formular.Felder.Count);
    }

    [Theory]
    [InlineData(null, "(none)")]
    [InlineData("https://evil.example", "https://evil.example")]
    [InlineData("https://a\r\nfake: line", "https://a??fake: line")]
    public void FuerLog_StripsControlCharacters(string? wert, string erwartet)
    {
        Assert.Equal(erwartet, BFF.Controllers.AuthController.FuerLog(wert));
    }
}
