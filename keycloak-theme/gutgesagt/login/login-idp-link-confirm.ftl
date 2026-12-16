<#-- Gut gesagt: Kopie von keycloak.v2/login/login-idp-link-confirm.ftl (Keycloak 26.8.3). Zwei Änderungen (16.12.): Der
     Satz „Mit … hast du bei Gut gesagt schon ein Konto“ (federatedIdentityConfirmLinkMessage) steht als Absatz über den
     Knöpfen statt als rote Fehlermeldung (displayMessage=false; Keycloak setzt ihn per setError, es ist aber kein Fehler).
     Und „Konten verbinden“ steht als empfohlener Weg zuerst, „Andere Adresse angeben“ (zweites Konto) danach.
     Bei Keycloak-Updates gegen Upstream abgleichen. -->
<#import "template.ftl" as layout>
<#import "buttons.ftl" as buttons>

<@layout.registrationLayout displayMessage=false; section>
<!-- template: login-idp-link-confirm.ftl -->
    <#if section = "header">
        ${msg("confirmLinkIdpTitle")}
    <#elseif section = "form">
        <#if message?has_content>
            <p id="gg-konto-verbinden-text" class="instruction">${message.summary}</p>
        </#if>
        <form id="kc-register-form" class="${properties.kcFormClass!}" action="${url.loginAction}" method="post">
            <@buttons.actionGroup>
                <@buttons.button name="submitAction" id="linkAccount" value="linkAccount" label="confirmLinkIdpContinue"/>
                <#if !hideReviewButton?has_content>
                    <@buttons.button name="submitAction" id="updateProfile" value="updateProfile" label="confirmLinkIdpReviewProfile" type="secondary"/>
                </#if>
            </@buttons.actionGroup>
        </form>
    </#if>
</@layout.registrationLayout>
