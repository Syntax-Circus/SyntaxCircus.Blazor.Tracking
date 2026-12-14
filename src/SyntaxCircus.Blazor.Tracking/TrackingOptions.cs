using Microsoft.Extensions.Options;
using System.Text.RegularExpressions;

namespace SyntaxCircus.Blazor.Tracking;

public sealed class TrackingOptions
{
    public const string SectionName = "Tracking";

    public UmamiOptions Umami { get; set; } = new();

    public GoogleAnalyticsOptions GoogleAnalytics { get; set; } = new();

    public GoogleTagManagerOptions GoogleTagManager { get; set; } = new();

    public ConsentOptions Consent { get; set; } = new();

    /// <summary>
    /// Path prefixes (each starting with "/") whose private segments must not reach analytics. For a
    /// page under a listed prefix, everything after the prefix is replaced with "[redacted]" and the
    /// query string and fragment are dropped in what is sent to Google Analytics 4 and Umami.
    /// </summary>
    public IList<string> RedactPaths { get; set; } = [];

    /// <summary>
    /// When true (the default) and the browser sends Global Privacy Control, a visitor with no saved
    /// choice is treated as having declined analytics and marketing: no banner, no Google provider.
    /// An explicit saved choice (for example "Allow" from the privacy settings link) always wins.
    /// </summary>
    public bool HonorGlobalPrivacyControl { get; set; } = true;
}

public sealed class UmamiOptions
{
    public bool Enabled { get; set; }

    public string? ScriptUrl { get; set; }

    public string? WebsiteId { get; set; }

    /// <summary>
    /// When true (the default) the Umami script is held until analytics consent is granted, and
    /// the consent banner appears even when Umami is the only provider. Set to false to load Umami
    /// on every visit as consent-exempt audience measurement; read the README section
    /// "Umami and consent" and complete its checklist before doing so.
    /// </summary>
    public bool RequireConsent { get; set; } = true;

    /// <summary>
    /// When true (the default) the tracker is loaded with <c>data-do-not-track="true"</c> so
    /// Umami ignores visitors whose browser sends Do Not Track. This is the opt-out that
    /// consent-exempt audience measurement (RequireConsent = false) is normally expected to offer.
    /// </summary>
    public bool RespectDoNotTrack { get; set; } = true;
}

public sealed class GoogleAnalyticsOptions
{
    public bool Enabled { get; set; }

    public string? MeasurementId { get; set; }
}

public sealed class GoogleTagManagerOptions
{
    public bool Enabled { get; set; }

    public string? ContainerId { get; set; }
}

public sealed class ConsentOptions
{
    public string PolicyVersion { get; set; } = "1";

    public string CookieName { get; set; } = "syntax_circus_tracking_consent";

    public int CookieLifetimeDays { get; set; } = 180;

    public string? PrivacyPolicyUrl { get; set; }
}

internal sealed class TrackingOptionsValidator : IValidateOptions<TrackingOptions>
{
    private static readonly Regex GoogleAnalyticsMeasurementIdPattern = new("\\AG-[A-Z0-9]+\\z", RegexOptions.CultureInvariant);
    private static readonly Regex GoogleTagManagerContainerIdPattern = new("\\AGTM-[A-Z0-9]+\\z", RegexOptions.CultureInvariant);

    public ValidateOptionsResult Validate(string? name, TrackingOptions options)
    {
        List<string> failures = [];

        if (options.Umami.Enabled && (string.IsNullOrWhiteSpace(options.Umami.ScriptUrl) || string.IsNullOrWhiteSpace(options.Umami.WebsiteId)))
        {
            failures.Add("Tracking:Umami requires ScriptUrl and WebsiteId when Enabled is true.");
        }

        if (options.GoogleAnalytics.Enabled && string.IsNullOrWhiteSpace(options.GoogleAnalytics.MeasurementId))
        {
            failures.Add("Tracking:GoogleAnalytics requires MeasurementId when Enabled is true.");
        }
        else if (options.GoogleAnalytics.Enabled && !GoogleAnalyticsMeasurementIdPattern.IsMatch(options.GoogleAnalytics.MeasurementId!))
        {
            failures.Add("Tracking:GoogleAnalytics:MeasurementId must use the GA4 G- identifier format.");
        }

        if (options.GoogleTagManager.Enabled && string.IsNullOrWhiteSpace(options.GoogleTagManager.ContainerId))
        {
            failures.Add("Tracking:GoogleTagManager requires ContainerId when Enabled is true.");
        }
        else if (options.GoogleTagManager.Enabled && !GoogleTagManagerContainerIdPattern.IsMatch(options.GoogleTagManager.ContainerId!))
        {
            failures.Add("Tracking:GoogleTagManager:ContainerId must use the GTM- identifier format.");
        }

        if (options.GoogleAnalytics.Enabled && options.GoogleTagManager.Enabled)
        {
            failures.Add("Tracking:GoogleAnalytics and Tracking:GoogleTagManager cannot both be enabled.");
        }

        if (string.IsNullOrWhiteSpace(options.Consent.PolicyVersion))
        {
            failures.Add("Tracking:Consent:PolicyVersion is required.");
        }

        if (string.IsNullOrWhiteSpace(options.Consent.CookieName))
        {
            failures.Add("Tracking:Consent:CookieName is required.");
        }

        if (options.Consent.CookieLifetimeDays is < 1 or > 400)
        {
            failures.Add("Tracking:Consent:CookieLifetimeDays must be between 1 and 400.");
        }

        foreach (var path in options.RedactPaths)
        {
            if (string.IsNullOrWhiteSpace(path) || !path.StartsWith('/') || path.Contains('?', StringComparison.Ordinal) || path.Contains('#', StringComparison.Ordinal))
            {
                failures.Add($"Tracking:RedactPaths entry '{path}' must be a path prefix that starts with '/' and has no query or fragment.");
            }
        }

        return failures.Count == 0 ? ValidateOptionsResult.Success : ValidateOptionsResult.Fail(failures);
    }
}
