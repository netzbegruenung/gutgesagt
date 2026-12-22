"""
Das Keycloak-Theme in keycloak-theme/gutgesagt/ läuft ohne Build auf dem Keycloak der
Netzbegrünung (docs/KEYCLOAK_REALM.md, Abschnitt Theme). Fehler fallen dort erst auf, wenn
jemand die Seite öffnet; diese Prüfungen fangen die häufigsten vorher ab.
"""

import pathlib
import re

WURZEL = pathlib.Path(__file__).resolve().parents[2]
THEME = WURZEL / "keycloak-theme/gutgesagt"
MESSAGES = sorted(THEME.glob("*/messages/messages_*.properties"))
CSS = THEME / "login/resources/css/gutgesagt.css"


def _properties(pfad: pathlib.Path) -> dict[str, str]:
    werte = {}
    for zeile in pfad.read_text(encoding="utf-8").splitlines():
        if not zeile.strip() or zeile.lstrip().startswith("#"):
            continue
        assert "=" in zeile, f"{pfad.name}: Zeile ohne '=': {zeile!r}"
        schluessel, wert = zeile.split("=", 1)
        assert schluessel.strip() not in werte, f"{pfad.name}: {schluessel} doppelt"
        werte[schluessel.strip()] = wert
    return werte


def test_es_gibt_texte_fuer_login_und_mail():
    teile = {p.parts[-3] for p in MESSAGES}
    assert teile == {"login", "email"}


def test_kein_gerader_apostroph_in_den_texten():
    # Keycloak schickt jeden Text durch Java-MessageFormat; ein ' verschluckt dort Text.
    for pfad in MESSAGES:
        for schluessel, wert in _properties(pfad).items():
            assert "'" not in wert, f"{pfad.name}: {schluessel} enthält ' (statt ’)"


def test_geschweifte_klammern_nur_als_platzhalter():
    for pfad in MESSAGES:
        for schluessel, wert in _properties(pfad).items():
            rest = re.sub(r"\{\d+\}", "", wert)
            assert "{" not in rest and "}" not in rest, f"{pfad.name}: {schluessel}"


def test_eltern_themes_sind_die_von_keycloak():
    # Nicht von fremden Themes erben: Gut gesagt hat ein eigenes Aussehen.
    login = _properties(THEME / "login/theme.properties")
    mail = _properties(THEME / "email/theme.properties")
    assert login["parent"] == "keycloak.v2"
    assert mail["parent"] == "base"
    assert "css/gutgesagt.css" in login["styles"].split()


def test_farben_stehen_nur_in_den_variablen():
    # Anpassungen am Aussehen sollen nur die --gg-Variablen oben in der Datei brauchen.
    text = re.sub(r"/\*.*?\*/", "", CSS.read_text(encoding="utf-8"), flags=re.S)
    for block in re.finditer(r"([^{}]+)\{([^{}]*)\}", text):
        auswahl, inhalt = block.group(1).strip(), block.group(2)
        if auswahl in (":root", ".pf-v5-theme-dark"):
            continue
        assert not re.search(
            r"#[0-9a-fA-F]{3,8}\b|rgba?\(", inhalt
        ), f"Farbwert außerhalb der Variablen in {auswahl}"


def test_grundfarben_gleichen_der_app():
    # Wer von der App zur Anmeldung kommt, soll keinen Farbwechsel sehen (16.12.2026): Sand im
    # Hellen, Fast-Schwarz mit Tanne im Dunkeln. Links die Variable der App, rechts die des Themes.
    css = CSS.read_text(encoding="utf-8")
    app = (WURZEL / "mvp/frontend/gutgesagt-frontend/src/theme/custom-theme.scss").read_text(encoding="utf-8")
    app_hell, app_dunkel = app.split("\nhtml[data-theme='dark'] {", 1)
    theme_hell = "".join(re.findall(r"^:root \{(.*?)^\}", css, re.S | re.M))
    theme_dunkel = "".join(re.findall(r"^\.pf-v5-theme-dark \{(.*?)^\}", css, re.S | re.M))

    def wert(text: str, name: str) -> str:
        return re.search(rf"--{name}:\s*(#[0-9a-f]{{6}});", text).group(1)

    for von, nach in (("sand-blass", "gg-seite"), ("flaeche", "gg-feld"), ("kopf", "gg-kopf"), ("feldrand", "gg-feldrand")):
        assert wert(app_hell, von) == wert(theme_hell, nach), f"hell: {nach}"
    for von, nach in (("bg-main", "gg-seite"), ("flaeche", "gg-feld"), ("kopf", "gg-kopf"), ("feldrand", "gg-feldrand")):
        assert wert(app_dunkel, von) == wert(theme_dunkel, nach), f"dunkel: {nach}"


def test_css_verweist_nur_auf_vorhandene_dateien():
    for ziel in re.findall(r'url\("\.\./([^"]+)"\)', CSS.read_text(encoding="utf-8")):
        assert (THEME / "login/resources" / ziel).is_file(), ziel


def test_jeder_eigene_text_in_den_vorlagen_ist_da():
    # Ein fehlender Key fiele erst in der echten Mail oder Seite auf (Keycloak zeigt den Key).
    for teil in ("login", "email"):
        texte = _properties(THEME / teil / "messages/messages_de.properties")
        for vorlage in (THEME / teil).rglob("*.ftl"):
            for schluessel in re.findall(r'msg\("(gutgesagt\w+)"', vorlage.read_text()):
                assert schluessel in texte, f"{vorlage.name}: {schluessel} fehlt"


def test_einloeseseite_nennt_den_betreff_der_mail():
    # Die Einlöseseite nennt den Betreff, damit man die Mail im Spam-Ordner findet.
    betreff = _properties(THEME / "email/messages/messages_de.properties")["executeActionsSubject"]
    seite = WURZEL / "mvp/frontend/gutgesagt-frontend/src/app/einladung/einladung.component.html"
    text = " ".join(seite.read_text(encoding="utf-8").split())
    assert f"„{betreff}“" in text, f"einladung.component.html nennt nicht „{betreff}“ (Betreff aus dem Theme)"


def test_falsches_login_und_sperre_melden_dasselbe():
    # Eine andere Meldung bei vorübergehender Sperre verriete den Schutz gegen Durchprobieren.
    texte = _properties(THEME / "login/messages/messages_de.properties")
    assert texte["invalidUserMessage"] == texte["accountTemporarilyDisabledMessage"]


def test_abgeschaltetes_konto_nennt_den_weg_nach_dem_zusammenfuehren():
    # Nach „Konten zusammenführen“ ist die Quelle deaktiviert; Keycloak meldet dann accountDisabledMessage
    # (upstream im Sie-Ton: „Konto ist deaktiviert, kontaktieren Sie den Administrator.“).
    text = _properties(THEME / "login/messages/messages_de.properties")["accountDisabledMessage"]
    assert "mit deinem anderen Konto an" in text
    assert "zusammenführen" in text
    # neutral: auch andere Gründe für ein abgeschaltetes Konto
    assert "Sonst schreib uns" in text
    assert not SIE_FORM.search(text)


def test_mailtexte_schreiben_gut_gesagt_aus():
    # {2} ist der Anzeigename des Realms; in Prod kam dort „Gutgesagt“ an (01.12.).
    texte = _properties(THEME / "email/messages/messages_de.properties")
    for schluessel, wert in texte.items():
        assert "Gutgesagt" not in wert, schluessel
        if schluessel.endswith(("Body", "BodyHtml")):
            assert "{2}" not in wert, f"{schluessel} nutzt den Anzeigenamen des Realms"


def test_textfassung_hat_dieselbe_anrede_wie_html():
    # Text- und HTML-Fassung derselben Mail sollen gleich grüßen („Hallo Alex,“ bzw. „Hallo,“).
    texte = _properties(THEME / "email/messages/messages_de.properties")
    rahmen = (THEME / "email/html/template.ftl").read_text(encoding="utf-8")
    gruss = re.search(r"<#macro gruss>(.*?)</#macro>", rahmen).group(1)
    for name, body in (
        ("executeActions", "executeActionsBody"),
        ("password-reset", "passwordResetBody"),
        ("identity-provider-link", "identityProviderLinkBody"),
    ):
        vorlage = (THEME / f"email/text/{name}.ftl").read_text(encoding="utf-8")
        assert gruss in vorlage, f"text/{name}.ftl grüßt anders als html/template.ftl"
        assert not texte[body].startswith("Hallo"), f"{body}: Anrede steht schon in text/{name}.ftl"


def test_mailknopf_bleibt_lesbar_ohne_style_am_link():
    # Manche Webmailer entfernen style an <a> (10.12.): Der Knopftext braucht dann eigene Farbe
    # an einem <span>, keine Stylesheet-Regel darf Links außerhalb von Absätzen färben, und der
    # Klartextlink bricht über sein <p> um statt die Mail zu verbreitern.
    rahmen = (THEME / "email/html/template.ftl").read_text(encoding="utf-8")
    band = re.search(r"<#macro band[^>]*>(.*?)</#macro>", rahmen, re.S).group(1)
    assert re.search(r'<span style="[^"]*color:#ffffff;[^"]*">\$\{label\}</span>', band)
    assert re.search(r'<td [^>]*bgcolor="#005437"', band), "Knopffläche hängt nicht an der Zelle"
    stil = re.search(r"<style>(.*?)</style>", rahmen, re.S).group(1)
    assert not re.search(r"\.gg-inhalt a\b", stil), "Regel färbt auch den Knopftext"
    assert re.search(r"\.gg-inhalt p a \{[^}]*word-break: break-all", stil)
    klartext = re.search(r"<#macro klartextlink[^>]*>(.*?)</#macro>", rahmen, re.S).group(1)
    assert re.search(r'<p style="[^"]*overflow-wrap:anywhere;[^"]*">\$\{msg\("gutgesagtLinkKlartext"\)\}', klartext)
    assert "table-layout:fixed" in rahmen, "lange Inhalte dürften die Mail verbreitern"


# Ablauf „first broker login“ mit vorhandenem Konto (Netzbegrünung-Login, gleiche Adresse; Keycloak 26.8.3,
# DefaultAuthenticationFlows.firstBrokerLoginFlow): Diese Seitentexte zeigt Keycloak dort.
KONTO_VERBINDEN_LOGIN = (
    "confirmLinkIdpTitle",
    "federatedIdentityConfirmLinkMessage",
    "confirmLinkIdpContinue",
    "confirmLinkIdpReviewProfile",
    "loginIdpReviewProfileTitle",
    "emailLinkIdpTitle",
    "emailLinkIdp1",
    "emailLinkIdp2",
    "emailLinkIdp3",
    "emailLinkIdp4",
    "emailLinkIdp5",
    "doTryAnotherWay",
    "loginChooseAuthenticator",
    "idp-email-verification-display-name",
    "idp-email-verification-help-text",
    "idp-username-password-form-display-name",
    "idp-username-password-form-help-text",
    "federatedIdentityConfirmReauthenticateMessage",
    "confirmAccountLinking",
    "confirmAccountLinkingBody",
    "identityProviderLinkSuccessHeader",
    "identityProviderLinkSuccess",
    "identityProviderLinkConfirmedAlreadyMessageHeader",
    "identityProviderLinkConfirmedAlreadyMessage",
    # Abbruch bei der Netzbegrünung: Anmeldeseite mit Meldung (IdentityBrokerService.cancelled)
    "access-denied-when-idp-auth",
)
KONTO_VERBINDEN_MAIL = ("identityProviderLinkSubject", "identityProviderLinkBody")
SIE_FORM = re.compile(r"\b(Sie|Ihr|Ihre|Ihrem|Ihren|Ihres|Benutzer)\b")


def test_konto_verbinden_ist_ganz_in_du_form():
    # Ohne eigenen Text käme die Seite von Keycloak im Sie-Ton („Das Benutzerkonto existiert bereits.“).
    for teil, schluessel in (("login", KONTO_VERBINDEN_LOGIN), ("email", KONTO_VERBINDEN_MAIL)):
        texte = _properties(THEME / teil / "messages/messages_de.properties")
        for k in schluessel:
            assert k in texte, f"{teil}: {k} fehlt"
            assert not SIE_FORM.search(texte[k]), f"{teil}: {k} ist nicht in Du-Form"


def test_konto_verbinden_nennt_den_identity_provider_nicht_ueber_platzhalter():
    # Der Anzeigename des Identity Providers ist in der Realm-Vorlage der Knopftext „Mit Netzbegrünung anmelden“;
    # als Platzhalter ergäbe das Sätze wie „Mit Netzbegrünung anmelden verknüpfen“.
    texte = _properties(THEME / "login/messages/messages_de.properties")
    for k in (
        "emailLinkIdpTitle",
        "emailLinkIdp1",
        "federatedIdentityConfirmReauthenticateMessage",
        "access-denied-when-idp-auth",
    ):
        assert "{0}" not in texte[k], k
    mail = _properties(THEME / "email/messages/messages_de.properties")
    assert "{0}" not in mail["identityProviderLinkSubject"]
    assert "{0}" not in mail["identityProviderLinkBody"]
    # Link und Gültigkeit stehen drin ({3}, {5} wie upstream).
    assert "{3}" in mail["identityProviderLinkBody"] and "{5}" in mail["identityProviderLinkBody"]


def test_konto_verbinden_zeigt_den_hinweis_nicht_als_fehler():
    # Keycloak setzt „Mit … hast du schon ein Konto“ per setError; als rote Meldung wirkte das wie ein Fehler.
    vorlage = (THEME / "login/login-idp-link-confirm.ftl").read_text(encoding="utf-8")
    assert "registrationLayout displayMessage=false" in vorlage
    assert "${message.summary}" in vorlage
    # Empfohlener Weg zuerst: „Konten verbinden“ vor „Andere Adresse angeben“ (zweites Konto).
    assert vorlage.index('id="linkAccount"') < vorlage.index('id="updateProfile"')
