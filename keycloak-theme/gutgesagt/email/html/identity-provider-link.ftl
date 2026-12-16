<#-- Gut gesagt: eigene Fassung von base/email/html/identity-provider-link.ftl (Keycloak 26.8.3), Knopf im gelben Band.
     Kommt beim Verbinden eines vorhandenen Kontos mit dem Netzbegrünung-Login (Ablauf „first broker login“). -->
<#import "template.ftl" as layout>
<@layout.emailLayout>
<@layout.schlagzeile text=msg("gutgesagtVerbindenTitel")/>
<p><@layout.gruss/></p>
<p>${msg("gutgesagtVerbindenText")}</p>
<@layout.band href=link label=msg("gutgesagtVerbindenKnopf") hinweis=msg("gutgesagtVerbindenGueltig", linkExpirationFormatter(linkExpiration))/>
<@layout.klartextlink href=link/>
<p>${msg("gutgesagtVerbindenIgnorieren")}</p>
</@layout.emailLayout>
