/*
 * Publisher details used in the Privacy Policy and Terms of Use.
 * FILL THESE IN before you publish the app. Empty values show as
 * highlighted placeholders in the legal pages so they are easy to spot.
 */
(function (root) {
  (root.NN = root.NN || {}).config = {
    appName: 'Ekigo',
    version: '2.0.0',
    owner: '',          // Your name or company, e.g. "Jane Smith" or "Example Studio Ltd"
    ownerAddress: '',   // Postal address (required for EU/UK traders and for Apple/Google "trader" status)
    contactEmail: '',   // An email address users can write to about privacy or support
    jurisdiction: '',   // Governing law, e.g. "England and Wales", "the State of California, USA"
    website: '',        // Optional: where the privacy policy is hosted, e.g. https://example.com/privacy.html
    effectiveDate: '5 December 2026',
    minimumAge: 13,
    // Address of your Ekigo accounts server (see server/README.md), e.g. 'https://api.example.com'.
    // Leave empty to ship without accounts: the app then works entirely on the device.
    apiBase: '',
    // Only needed when apiBase is set (named in the Privacy Policy):
    hostingProvider: '', // Who hosts the accounts server and where, e.g. "Fly.io, Inc. (servers in Frankfurt, Germany)"
    emailProvider: '',   // Who delivers account emails, e.g. "Postmark (ActiveCampaign, LLC, USA)"
  };
})(typeof window !== 'undefined' ? window : globalThis);
