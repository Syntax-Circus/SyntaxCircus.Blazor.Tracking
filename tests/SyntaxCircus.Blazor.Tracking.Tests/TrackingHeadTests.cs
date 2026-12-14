using Bunit;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Shouldly;
using SyntaxCircus.Blazor.Tracking.Components;
using Xunit;

namespace SyntaxCircus.Blazor.Tracking.Tests;

public sealed class TrackingHeadTests
{
    [Fact]
    public void RendersConfigurationWithoutHardCodingProviderValues()
    {
        using var context = new BunitContext();
        context.Services.AddSingleton<IOptions<TrackingOptions>>(Options.Create(new TrackingOptions
        {
            Umami = new UmamiOptions
            {
                Enabled = true,
                ScriptUrl = "https://analytics.example/script.js",
                WebsiteId = "website-id"
            }
        }));

        var markup = context.Render<TrackingHead>().Markup;

        markup.ShouldContain("https://analytics.example/script.js");
        markup.ShouldContain("website-id");
        markup.ShouldContain("_content/SyntaxCircus.Blazor.Tracking/tracking.js");
        markup.ShouldNotContain("&quot;");
    }

    [Fact]
    public void RendersGoogleTagManagerConfiguration()
    {
        using var context = new BunitContext();
        context.Services.AddSingleton<IOptions<TrackingOptions>>(Options.Create(new TrackingOptions
        {
            GoogleTagManager = new GoogleTagManagerOptions
            {
                Enabled = true,
                ContainerId = "GTM-ABCDE123"
            }
        }));

        var markup = context.Render<TrackingHead>().Markup;

        markup.ShouldContain("googleTagManager");
        markup.ShouldContain("GTM-ABCDE123");
    }

    [Fact]
    public void UmamiDefaultsToRequiringConsentAndRespectingDoNotTrack()
    {
        using var context = new BunitContext();
        context.Services.AddSingleton<IOptions<TrackingOptions>>(Options.Create(new TrackingOptions
        {
            Umami = new UmamiOptions { Enabled = true, ScriptUrl = "https://analytics.example/script.js", WebsiteId = "website-id" }
        }));

        var markup = context.Render<TrackingHead>().Markup;

        markup.ShouldContain("\"requireConsent\":true");
        markup.ShouldContain("\"respectDoNotTrack\":true");
    }

    [Fact]
    public void RendersUmamiConsentAndDoNotTrackSettings()
    {
        using var context = new BunitContext();
        context.Services.AddSingleton<IOptions<TrackingOptions>>(Options.Create(new TrackingOptions
        {
            Umami = new UmamiOptions
            {
                Enabled = true,
                ScriptUrl = "https://analytics.example/script.js",
                WebsiteId = "website-id",
                RequireConsent = false,
                RespectDoNotTrack = false
            }
        }));

        var markup = context.Render<TrackingHead>().Markup;

        markup.ShouldContain("\"requireConsent\":false");
        markup.ShouldContain("\"respectDoNotTrack\":false");
    }

    [Fact]
    public void RendersPrivacyHardeningDefaults()
    {
        using var context = new BunitContext();
        context.Services.AddSingleton<IOptions<TrackingOptions>>(Options.Create(new TrackingOptions()));

        var markup = context.Render<TrackingHead>().Markup;

        markup.ShouldContain("\"honorGlobalPrivacyControl\":true");
        markup.ShouldContain("\"redactPaths\":[]");
    }

    [Fact]
    public void RendersRedactPathsAndDisabledGlobalPrivacyControl()
    {
        using var context = new BunitContext();
        context.Services.AddSingleton<IOptions<TrackingOptions>>(Options.Create(new TrackingOptions
        {
            RedactPaths = ["/accused/", "/v/"],
            HonorGlobalPrivacyControl = false
        }));

        var markup = context.Render<TrackingHead>().Markup;

        markup.ShouldContain("\"honorGlobalPrivacyControl\":false");
        markup.ShouldContain("\"redactPaths\":[\"/accused/\",\"/v/\"]");
    }
}
