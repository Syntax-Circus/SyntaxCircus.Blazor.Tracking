(function () {
    "use strict";

    const configElement = document.getElementById("syntax-circus-tracking-config");
    if (!configElement) return;

    const config = JSON.parse(configElement.textContent);
    const googleAnalyticsEnabled = Boolean(config.googleAnalytics && config.googleAnalytics.enabled);
    const googleTagManagerEnabled = Boolean(config.googleTagManager && config.googleTagManager.enabled);
    const umamiEnabled = Boolean(config.umami && config.umami.enabled);
    const umamiRequiresConsent = umamiEnabled && Boolean(config.umami.requireConsent);
    // Google Consent Mode and cookie cleanup only apply when a Google provider is configured.
    const googleConsentRequired = googleAnalyticsEnabled || googleTagManagerEnabled;
    // The banner and settings link appear when any configured provider needs a choice.
    const consentRequired = googleConsentRequired || umamiRequiresConsent;
    const maxAge = config.consent.cookieLifetimeDays * 86400;
    // Global Privacy Control: with no saved choice, treat the signal as "analytics and marketing declined".
    const globalPrivacyControl = config.honorGlobalPrivacyControl !== false && navigator.globalPrivacyControl === true;
    // Path prefixes whose remaining segments, query and fragment must never reach an analytics provider.
    const redactPaths = Array.isArray(config.redactPaths) ? config.redactPaths.filter(Boolean) : [];
    const redactionEnabled = redactPaths.length > 0;
    let googleAnalyticsStarted = false;
    let googleTagManagerStarted = false;
    let umamiStarted = false;

    function readConsent() {
        const prefix = encodeURIComponent(config.consent.cookieName) + "=";
        const value = document.cookie.split("; ").find(row => row.startsWith(prefix));
        if (!value) return null;
        try {
            const consent = JSON.parse(decodeURIComponent(value.slice(prefix.length)));
            return consent.version === config.consent.policyVersion ? consent : null;
        } catch {
            return null;
        }
    }

    function saveConsent(consent) {
        const value = encodeURIComponent(JSON.stringify({ version: config.consent.policyVersion, analytics: Boolean(consent.analytics), marketing: Boolean(consent.marketing) }));
        document.cookie = `${encodeURIComponent(config.consent.cookieName)}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax; Secure`;
    }

    function loadScript(source, attributes) {
        if (document.querySelector(`script[src="${source}"]`)) return false;
        const script = document.createElement("script");
        script.src = source;
        script.async = true;
        Object.entries(attributes || {}).forEach(([name, value]) => script.setAttribute(name, value));
        document.head.appendChild(script);
        return true;
    }

    // Returns the redacted path (prefix + "[redacted]") when pathname is under a configured prefix, else null.
    function redactPathname(pathname) {
        const lower = pathname.toLowerCase();
        for (const configured of redactPaths) {
            const prefix = (configured.endsWith("/") ? configured : configured + "/").toLowerCase();
            if (lower === prefix.slice(0, -1) || lower === prefix) return pathname;
            if (lower.startsWith(prefix)) return pathname.slice(0, prefix.length) + "[redacted]";
        }
        return null;
    }

    // Redacts a URL string or path. Unlisted URLs are returned unchanged.
    function redactUrl(value) {
        if (!redactionEnabled || !value) return value;
        try {
            const url = new URL(value, window.location.href);
            const redacted = redactPathname(url.pathname);
            if (redacted === null) return value;
            const isAbsolute = /^[a-z][a-z0-9+.-]*:/i.test(value);
            return isAbsolute ? url.origin + redacted : redacted;
        } catch {
            return value;
        }
    }

    // Same-origin referrers are redacted; cross-origin referrers are left as the browser supplied them.
    function redactReferrer(value) {
        if (!value) return value;
        try {
            return new URL(value).origin === window.location.origin ? redactUrl(value) : value;
        } catch {
            return value;
        }
    }

    window.syntaxCircusUmamiBeforeSend = function (type, payload) {
        if (payload) {
            if (payload.url) payload.url = redactUrl(payload.url);
            if (payload.referrer) payload.referrer = redactReferrer(payload.referrer);
        }
        return payload;
    };

    function startUmami(consent) {
        if (umamiStarted || !umamiEnabled) return;
        if (umamiRequiresConsent && !(consent && consent.analytics)) return;
        const attributes = { "data-website-id": config.umami.websiteId };
        if (config.umami.respectDoNotTrack !== false) attributes["data-do-not-track"] = "true";
        if (redactionEnabled) attributes["data-before-send"] = "syntaxCircusUmamiBeforeSend";
        loadScript(config.umami.scriptUrl, attributes);
        umamiStarted = true;
    }

    function ensureGoogleDataLayer() {
        window.dataLayer = window.dataLayer || [];
        window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
    }

    function consentState(consent) {
        return {
            analytics_storage: consent.analytics ? "granted" : "denied",
            ad_storage: consent.marketing ? "granted" : "denied",
            ad_user_data: consent.marketing ? "granted" : "denied",
            ad_personalization: consent.marketing ? "granted" : "denied"
        };
    }

    function initializeGoogleConsent() {
        if (!googleConsentRequired) return;
        ensureGoogleDataLayer();
        window.gtag("consent", "default", consentState({ analytics: false, marketing: false }));
    }

    function updateGoogleConsent(consent) {
        if (!googleConsentRequired) return;
        ensureGoogleDataLayer();
        window.gtag("consent", "update", consentState(consent));
    }

    function cookieDomainVariants() {
        const hostname = window.location.hostname;
        if (!hostname || hostname === "localhost" || /^\d+(?:\.\d+){3}$/.test(hostname)) return [null];

        const domains = [null];
        const labels = hostname.split(".");
        for (let index = 0; index < labels.length - 1; index += 1) {
            domains.push(labels.slice(index).join("."));
        }

        return [...new Set(domains)];
    }

    function expireCookie(name) {
        cookieDomainVariants().forEach(domain => {
            const domainAttribute = domain ? `; Domain=${domain}` : "";
            document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax; Secure${domainAttribute}`;
        });
    }

    function deleteGoogleCookies(consent) {
        const analyticsCookie = /^_(?:ga(?:_|$)|gid$|gat(?:_|$)|dc_gtm_)/;
        const marketingCookie = /^_(?:gac_|gcl_)/;

        document.cookie.split("; ").forEach(row => {
            const separatorIndex = row.indexOf("=");
            const name = separatorIndex < 0 ? row : row.slice(0, separatorIndex);
            if ((!consent.analytics && analyticsCookie.test(name)) || (!consent.marketing && marketingCookie.test(name))) {
                expireCookie(name);
            }
        });
    }

    let lastPageHref = null;
    let lastPageLocation = null;

    // With redaction on, the package owns GA4 page views so no automatic one can carry a private URL.
    function setGoogleAnalyticsPage() {
        const href = window.location.href;
        const pageLocation = redactUrl(href);
        const referrer = lastPageLocation === null ? redactReferrer(document.referrer) : lastPageLocation;
        window.gtag("set", {
            page_location: pageLocation,
            page_path: new URL(pageLocation).pathname,
            page_referrer: referrer || undefined
        });
        lastPageHref = href;
        lastPageLocation = pageLocation;
    }

    function sendGoogleAnalyticsPageView() {
        window.gtag("event", "page_view", { page_title: document.title });
    }

    function trackGoogleAnalyticsNavigation() {
        let pending = false;
        function onNavigated() {
            if (window.location.href === lastPageHref) return;
            setGoogleAnalyticsPage();
            if (pending) return;
            pending = true;
            window.setTimeout(() => { pending = false; sendGoogleAnalyticsPageView(); }, 100);
        }
        ["pushState", "replaceState"].forEach(method => {
            const original = history[method];
            history[method] = function () {
                const result = original.apply(this, arguments);
                onNavigated();
                return result;
            };
        });
        window.addEventListener("popstate", onNavigated);
    }

    function startGoogleAnalytics(consent) {
        if (googleAnalyticsStarted || !googleAnalyticsEnabled || !consent.analytics) return;
        ensureGoogleDataLayer();
        window.gtag("js", new Date());
        if (redactionEnabled) {
            setGoogleAnalyticsPage();
            window.gtag("config", config.googleAnalytics.measurementId, { send_page_view: false });
            sendGoogleAnalyticsPageView();
            trackGoogleAnalyticsNavigation();
        } else {
            window.gtag("config", config.googleAnalytics.measurementId);
        }
        loadScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(config.googleAnalytics.measurementId)}`);
        googleAnalyticsStarted = true;
    }

    function startGoogleTagManager(consent) {
        if (googleTagManagerStarted || !googleTagManagerEnabled || (!consent.analytics && !consent.marketing)) return;
        ensureGoogleDataLayer();
        window.dataLayer.push({ "gtm.start": new Date().getTime(), event: "gtm.js" });
        loadScript(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(config.googleTagManager.containerId)}`);
        googleTagManagerStarted = true;
    }

    function publishGoogleTagManagerConsent(consent) {
        if (!googleTagManagerEnabled || !googleTagManagerStarted) return;
        window.dataLayer.push({
            event: "syntax_circus_consent_update",
            syntaxCircusConsent: {
                analytics: Boolean(consent.analytics),
                marketing: Boolean(consent.marketing)
            }
        });
    }

    function applyConsentAndStartProviders(consent) {
        updateGoogleConsent(consent);
        deleteGoogleCookies(consent);
        startGoogleAnalytics(consent);
        startGoogleTagManager(consent);
        publishGoogleTagManagerConsent(consent);
        startUmami(consent);
    }

    function showBanner() {
        document.querySelectorAll("[data-privacy-banner]").forEach(element => { element.hidden = false; });
    }

    function hideBanner() {
        document.querySelectorAll("[data-privacy-banner]").forEach(element => { element.hidden = true; });
    }

    function openSettings() {
        document.querySelectorAll("[data-privacy-banner]").forEach(banner => {
            banner.hidden = false;
            banner.querySelectorAll("[data-privacy-categories], [data-privacy-action='save-settings']").forEach(element => { element.hidden = false; });
            const consent = readConsent() || {};
            banner.querySelectorAll("[data-privacy-category]").forEach(input => { input.checked = Boolean(consent[input.dataset.privacyCategory]); });
        });
    }

    document.addEventListener("click", event => {
        const actionElement = event.target.closest("[data-privacy-action]");
        if (!actionElement) return;
        const action = actionElement.dataset.privacyAction;
        if (action === "open-settings") {
            openSettings();
            return;
        }
        if (action === "accept-all" || action === "reject-all" || action === "save-settings") {
            const banner = actionElement.closest("[data-privacy-banner]") || document.querySelector("[data-privacy-banner]");
            const consent = action === "accept-all" ? { analytics: true, marketing: true }
                : action === "reject-all" ? { analytics: false, marketing: false }
                : Object.fromEntries([...banner.querySelectorAll("[data-privacy-category]")].map(input => [input.dataset.privacyCategory, input.checked]));
            saveConsent(consent);
            hideBanner();
            applyConsentAndStartProviders(consent);
        }
    });

    initializeGoogleConsent();

    document.addEventListener("DOMContentLoaded", () => {
        const saved = readConsent();
        // An explicit saved choice always wins; otherwise a GPC signal means declined, nothing is stored, no banner.
        const consent = saved || (globalPrivacyControl ? { analytics: false, marketing: false } : null);
        if (consentRequired && !consent) showBanner();
        if (consentRequired) document.querySelectorAll("[data-privacy-settings-link]").forEach(element => { element.hidden = false; });
        if (!umamiRequiresConsent) startUmami();
        if (consent) applyConsentAndStartProviders(consent);
    });
}());
