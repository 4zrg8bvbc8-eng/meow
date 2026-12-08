/*
 * Privacy Policy, Terms of Use, storage notice and credits.
 * Plain-English templates. Without an accounts server (config.apiBase empty) the app collects no personal data;
 * with one, the account sections below switch on automatically.
 * Have them reviewed by a lawyer for your country before publishing.
 */
(function (root) {
  const NN = root.NN;
  const c = () => NN.config || {};
  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const v = (key, label) => (c()[key] ? esc(c()[key]) : `<mark class="todo">[${label}]</mark>`);
  const owner = () => v('owner', 'publisher name');
  const email = () => (c().contactEmail ? `<a href="mailto:${esc(c().contactEmail)}">${esc(c().contactEmail)}</a>` : v('contactEmail', 'contact email'));
  const app = () => esc(c().appName || 'Ekigo');
  const accounts = () => !!c().apiBase;
  const required = () => accounts() && c().requireAccount !== false;
  const googleOn = () => accounts() && !!(c().google && c().google.webClientId);
  const appleOn = () => accounts() && !!(c().apple && c().apple.enabled);
  const socialNames = () => [googleOn() && 'Google', appleOn() && 'Apple'].filter(Boolean).join(' or ');
  const host = () => v('hostingProvider', 'server hosting company and country');
  const mailer = () => v('emailProvider', 'email delivery company');


  /** Privacy section for accounts (shown only when an accounts server is configured). */
  const accountSection = () => `
    <h2>3. ${required() ? 'Your Account' : 'Optional Account'}</h2>
    <p>${required()
      ? 'You need a free account to use the app. It keeps your progress backed up and lets you carry on from any device.'
      : 'You can create an account to back up your progress and sync it between devices. It is optional: every learning feature works without one.'}
      You can create it with your email address and a password${socialNames() ? `, or by signing in with ${socialNames()}` : ''}.</p>
    <p><strong>What we collect and why.</strong></p>
    <table class="legal-table"><thead><tr><th>Information</th><th>Why</th><th>How It's Protected</th></tr></thead><tbody>
      <tr><td>Email Address</td><td>To sign you in, send verification and password-reset codes, and tell you about security changes to your account.</td><td>Encrypted (AES-256-GCM) in our database, and looked up only through a keyed one-way index.</td></tr>
      <tr><td>Username</td><td>To sign you in and identify your account.</td><td>Encrypted the same way.</td></tr>
      <tr><td>Password (if you set one)</td><td>To sign you in.</td><td>Never stored. We keep only a salted Argon2id hash, which is itself encrypted. We cannot see or recover your password.</td></tr>
      ${socialNames() ? `<tr><td>If you sign in with ${socialNames()}: the email address they share with us, an account ID from them, and your name.</td><td>To create your account and sign you in.</td><td>The email address is encrypted and the account ID is stored only as a keyed one-way hash. Your name is used once to suggest a username and is not stored. We never receive your ${socialNames()} password.</td></tr>` : ''}
      ${appleOn() ? '<tr><td>If you sign in with Apple: a token from Apple.</td><td>Apple requires us to cancel your Apple sign-in for the app when you delete your account.</td><td>Encrypted, and deleted with your account.</td></tr>' : ''}
      <tr><td>Your progress and settings (as in section 2, without reminder time or appearance).</td><td>To sync between your devices.</td><td>Encrypted.</td></tr>
      <tr><td>Sign-in sessions: a device label (for example "Android App"), when each session started and was last used.</td><td>To keep you signed in and let you sign out everywhere.</td><td>Session tokens are stored only as a one-way hash, and the device label is encrypted.</td></tr>
      <tr><td>Your IP address and the email or username you tried, as short-lived counters.</td><td>To block password-guessing and abuse (rate limiting).</td><td>Stored only as a keyed hash and deleted automatically within 24 hours.</td></tr>
    </tbody></table>
    <p><strong>Legal Basis</strong> (EU/UK): providing the account you asked for (contract), and our legitimate interest in keeping accounts secure. You agreed to the Terms when you created the account.</p>
    <p><strong>Password safety check.</strong> If we switch on our optional breach check, then when you choose a password our server checks whether it has appeared in known data breaches using the Have I Been Pwned "range" service. Only the first five characters of a one-way SHA-1 hash of the password are sent, so neither the service nor anyone watching can learn your password.</p>
    ${socialNames() ? `<p><strong>Signing in with ${socialNames()}.</strong> ${socialNames()} handle${googleOn() && appleOn() ? '' : 's'} that sign-in under ${googleOn() && appleOn() ? 'their own privacy policies' : 'its own privacy policy'}${googleOn() ? ' (<a href="https://policies.google.com/privacy">Google</a>)' : ''}${appleOn() ? ' (<a href="https://www.apple.com/legal/privacy/">Apple</a>)' : ''}. With Apple's "Hide My Email" we receive a private relay address instead of your real one. You can stop using a provider at any time by deleting your account.</p>` : ''}
    <p><strong>Who processes it for us.</strong> Our server is hosted by ${host()}, and account emails are delivered by ${mailer()}. They act on our instructions and may not use your information for their own purposes. If they are outside your country, we rely on appropriate safeguards such as the European Commission's standard contractual clauses or the UK International Data Transfer Agreement.</p>
    <p><strong>How long we keep it.</strong> For as long as you have an account. Unused sign-ins expire after 30 days (and every sign-in after 180 days at most). Unconfirmed sign-ups are deleted within a day. When you delete your account, your account details, sign-ins and synced progress are erased immediately; encrypted server backups, if any, are overwritten within ${v('backupRetention', '30 days')}. We may also delete accounts that have not been used for ${v('inactiveDeletion', '3 years')}, after emailing you first.</p>
    <p><strong>Security.</strong> All connections to our server use HTTPS (TLS). Account data is encrypted at rest with keys kept separately from the database. No system is perfectly secure, but if a breach affecting your personal data occurs we will notify you and the relevant authorities as the law requires.</p>`;

  const privacy = () => `
    <h1>Privacy Policy</h1>
    <p class="meta">Effective ${esc(c().effectiveDate || '')}</p>
    <div class="summary"><h2>The Short Version</h2><ul>
      ${accounts() ? `<li>No ads, no analytics, no tracking. We never sell or share your data for advertising.</li>
      ${required() ? '<li>You need a free account to use the app, so your progress is backed up and synced.</li>' : '<li>You can use the app without an account; then your progress stays only on your device.</li>'}
      <li>For ${required() ? 'your' : 'an optional'} account we keep your email address, username, a scrambled (hashed) form of your password if you set one${socialNames() ? `, an ID from ${socialNames()} if you sign in with them,` : ''} and a copy of your progress. They are encrypted on our server. You can download or delete all of it in the app at any time.</li>` : `<li>No account, no ads, no analytics, no tracking.</li>
      <li>Your learning progress is stored only on your device. We never receive it.</li>`}
      <li>The microphone is used only while you tap the microphone button in a speaking exercise, and the audio is handled by your device's own speech service.</li>
    </ul></div>
    <h2>1. Who We Are</h2>
    <p>${app()} ("the app") is published by ${owner()}${c().ownerAddress ? ', ' + esc(c().ownerAddress) : ''} ("we", "us"). For anything about this policy, contact ${email()}.</p>
    <h2>2. Information Stored on Your Device</h2>
    <p>To work, the app saves the following <strong>on your device${required() ? '' : ' only'}</strong>, using the app's local storage:</p>
    <ul>
      <li>your learning progress (completed lessons, review schedule, days in a row and distance travelled);</li>
      <li>your settings (daily goal, skills you've switched on or off, reminder time, display options);</li>
      <li>the date you accepted these terms.</li>
    </ul>
    <p>${required() ? 'Your progress and settings are also saved to your account (section 3) so they are backed up and synced. Apart from that, this' : accounts() ? 'Unless you create an account (section 3), this' : 'This'} information never leaves your device unless you copy it yourself using the Backup feature.${accounts() ? '' : ' We have no server that receives it.'} You can delete it at any time from <em>Me → Delete All My Data</em>, or by uninstalling the app or clearing your browser's site data.</p>
    ${accounts() ? accountSection() : ''}
    <h2>3. Microphone and Speech Recognition</h2>
    <p>Speaking exercises can listen to you say a Japanese phrase. The app asks for microphone (and, on iPhone, speech recognition) permission the first time, and listens only after you tap the microphone button, stopping when you finish speaking.</p>
    <p>The recognition is done by your device's or browser's speech service, not by us: Google on Android devices and in Chrome, and Apple on iPhone, iPad and Safari. These services may send the audio to their own servers to turn it into text, under their own privacy policies (<a href="https://policies.google.com/privacy">policies.google.com/privacy</a> and <a href="https://www.apple.com/legal/privacy/">apple.com/legal/privacy</a>). The app receives only the text, uses it to score that one exercise, and does not store or send it anywhere.</p>
    <p>If you'd rather not use the microphone, decline the permission or switch off speaking in <em>Me → Skills</em>. The rest of the app works normally.</p>
    <h2>4. Text-to-Speech</h2>
    <p>Japanese audio is generated by your device's built-in text-to-speech voice. The text being read is the course content, not your personal information.</p>
    <h2>5. Reminders</h2>
    <p>If you turn on daily reminders, the notification is scheduled locally on your device. No push-notification server is involved and no device identifier is collected.</p>
    <h2>6. Cookies and Similar Technologies</h2>
    <p>The app does not use cookies, advertising identifiers, fingerprinting or any third-party tracking. It uses local storage only for the strictly necessary purpose of remembering your progress and settings${accounts() ? ' and, if you log in, keeping you signed in' : ''}, which you have asked it to do. Because nothing is used for tracking, profiling or advertising, no cookie consent banner is required. See also the <a href="#legal-storage">storage notice</a>.</p>
    <h2>7. Network Connections</h2>
    <p>Lessons, fonts, audio and artwork are bundled inside the app${accounts() ? '. The app contacts our server only if you create or use an account, as described in section 3' : ', so it makes no network requests to us'}. If you use the web version, the website host will see your IP address and basic request details in its server logs when it delivers the pages, as with any website.</p>
    <h2>8. Children</h2>
    <p>The app is intended for users aged ${esc(c().minimumAge || 13)} and over${accounts() ? `, and you must confirm you are ${esc(c().minimumAge || 13)} or older to create an account` : ''}. We do not knowingly collect personal information from children under that age. If you believe a child has created an account, contact us and we will delete it. A parent or guardian who has questions can contact us at the address above.</p>
    <h2>9. Your Rights</h2>
    <p>Depending on where you live (for example under the EU or UK GDPR, or Californian law), you may have rights to access, correct, delete or receive a copy of personal data held about you, and to object to or restrict how it is used. ${accounts() ? 'If you have an account you can do most of this yourself in the app: <em>Me → Account → Manage</em> lets you change your username, email and password, download a copy of everything we hold (<em>Download a Copy of My Data</em>) and delete your account (<em>Delete My Account</em>). You can also ask us by email.' : 'Since we hold none, there is normally nothing for us to provide, but you are welcome to contact us.'} You can delete everything on your device yourself as described in section 2. You also have the right to complain to your local data-protection authority.</p>
    <h2>10. Changes to This Policy</h2>
    <p>If we change how the app handles information, we'll update this policy, change the effective date and show the new version in the app before the change takes effect.</p>
    <h2>11. Contact</h2>
    <p>${owner()}, ${email()}.</p>`;

  const terms = () => `
    <h1>Terms of Use</h1>
    <p class="meta">Effective ${esc(c().effectiveDate || '')}</p>
    <p>These terms are an agreement between you and ${owner()} ("we", "us") for your use of ${app()} ("the app"). By using the app you agree to them. If you don't agree, please don't use the app.</p>
    <h2>1. Who Can Use the App</h2>
    <p>You must be at least ${esc(c().minimumAge || 13)} years old, or use the app with the permission and supervision of a parent or guardian.</p>
    <h2>2. Your Licence</h2>
    <p>We give you a personal, non-exclusive, non-transferable, revocable licence to use the app on devices you own or control, for your own learning. You may not sell, rent or redistribute the app or its course content, remove copyright notices, or use the app to break any law. Open-source and openly licensed parts of the app (listed under Credits) remain available to you under their own licences, which take priority for those parts.</p>
    <h2>3. Educational Content</h2>
    <p>The course is provided to help you learn Japanese. We work to keep it accurate, but language is nuanced and we can't promise the content is error-free or that you'll reach any particular level or pass any exam. Don't rely on the app for translations where accuracy matters (for example medical, legal or safety information).</p>
    <h2>4. Speech Features</h2>
    <p>Speech recognition and text-to-speech are provided by your device or browser maker, and your use of them is also governed by their terms. Pronunciation scores are an automatic estimate, not an assessment by a teacher.</p>
    <h2>5. Your Data</h2>
    <p>Your progress is stored on your device${required() ? ' and synced to your account on our server' : accounts() ? ' and, if you create an account, synced to our server' : ''}. ${accounts() ? 'Without an account, backing it up is your responsibility.' : 'It is your responsibility to back it up.'} We are not responsible for progress lost if you clear storage, uninstall the app or change device${accounts() ? ' without an account' : ''}. How information is handled is explained in the <a href="#legal-privacy">Privacy Policy</a>.</p>
    ${accounts() ? `<h2>5a. Your Account</h2>
    <ul>
      <li>${required() ? 'You need an account to use the app.' : 'An account is optional.'} You must be at least ${esc(c().minimumAge || 13)} years old and give an email address you control${socialNames() ? `, or sign in with your own ${socialNames()} account` : ''}.</li>
      <li>Keep your password secret and don't reuse one from another site. You are responsible for activity on your account. Tell us straight away at ${email()} if you think someone else has used it, and change your password.</li>
      <li>Usernames must not impersonate others, be offensive or hateful, infringe someone's rights, or contain personal information such as a phone number. We may ask you to change a username, or change it ourselves, if it breaks these rules.</li>
      <li>Don't try to access other people's accounts, probe or overload our servers, get round rate limits or security measures, or use automated means to create accounts. If you find a security problem, please report it to ${email()} instead.</li>
      <li>You can delete your account at any time in the app (<em>Me → Account → Manage → Delete My Account</em>). We may suspend or delete an account that seriously or repeatedly breaks these terms, or as required by law; where reasonable we will tell you first and let you download your data.</li>
      <li>We aim to keep the sync service available but don't guarantee it will be uninterrupted. Your progress on your device keeps working if the service is unavailable.</li>
    </ul>` : ''}
    <h2>6. Intellectual Property</h2>
    <p>The app, its design, artwork, mascot and course text are owned by ${owner()} or its licensors and protected by copyright and other laws. The names of other products or companies mentioned belong to their owners. Third-party components are credited, with their licences, under Credits.</p>
    <h2>7. Availability and Changes</h2>
    <p>We may update, change or stop offering the app or any feature at any time. We may update these terms; if a change is significant we'll tell you in the app, and continuing to use the app after that means you accept the new terms.</p>
    <h2>8. Disclaimer</h2>
    <p>To the extent the law allows, the app is provided "as is" and "as available", without warranties of any kind, express or implied, including fitness for a particular purpose and non-infringement.</p>
    <h2>9. Limitation of Liability</h2>
    <p>To the extent the law allows, we are not liable for indirect, incidental, special or consequential losses, or for loss of data, arising from your use of the app. The app is free, so our total liability to you for any claim is limited to the greater of the amount you paid us for the app (if any) or 50 units of your local currency. Nothing in these terms limits liability that cannot be limited by law, such as for death or personal injury caused by negligence, or for fraud.</p>
    <h2>10. Consumer Rights</h2>
    <p>If you are a consumer, you have legal rights in your country that these terms do not affect.</p>
    <h2>11. Ending These Terms</h2>
    <p>You can stop using the app at any time by deleting it. If you seriously break these terms, your licence ends automatically.</p>
    <h2>12. Governing Law</h2>
    <p>These terms are governed by the laws of ${v('jurisdiction', 'governing law, e.g. England and Wales')}. If you are a consumer, you may also bring proceedings in the courts of the country where you live, and mandatory consumer laws of that country still apply.</p>
    <h2>13. App Store Terms</h2>
    <p>If you downloaded the app from the Apple App Store: these terms are between you and us, not Apple; Apple has no obligation to provide maintenance or support for the app; if the app fails to meet a warranty, you may notify Apple for a refund of any purchase price, and Apple has no other warranty obligation; we, not Apple, are responsible for any claims relating to the app (including product-liability, legal-compliance and intellectual-property claims); you confirm you are not in a country subject to a U.S. Government embargo and are not on a U.S. Government list of prohibited or restricted parties; and Apple and its subsidiaries are third-party beneficiaries of these terms and may enforce them. Google Play's terms also apply if you downloaded the app from Google Play.</p>
    <h2>14. Contact</h2>
    <p>${owner()}, ${email()}.</p>`;

  const storage = () => `
    <h1>Cookies &amp; Storage Notice</h1>
    <p class="meta">Effective ${esc(c().effectiveDate || '')}</p>
    <p>${app()} uses <strong>no cookies</strong> and no tracking technologies. It stores a small amount of data on your device using local storage:</p>
    <table class="legal-table"><thead><tr><th>Name</th><th>Purpose</th><th>Kept for</th></tr></thead><tbody>
      <tr><td><code>ekigo:v2</code></td><td>Your progress, review schedule and settings. Strictly necessary for the app to remember where you are.</td><td>Until you delete your data, clear site data or uninstall.</td></tr>
      ${accounts() ? '<tr><td><code>ekigo:session</code></td><td>Only if you log in: a random sign-in token, your username and email, so you stay signed in. Strictly necessary for the account feature you asked for.</td><td>Until you log out, the sign-in expires, or you delete your data.</td></tr>' : ''}
    </tbody></table>
    <p>${accounts() ? 'Apart from syncing your progress to your own account when you are signed in, nothing' : 'Nothing'} in this storage is shared with us or anyone else, and it isn't used for advertising or analytics. You can clear it at any time from <em>Me → Delete All My Data</em>.</p>`;

  const credits = () => `
    <h1>Credits &amp; Licences</h1>
    <p>${app()} © ${new Date().getFullYear()} ${owner()}. Course text, illustrations, the Kuro mascot and the app design are original work.</p>
    <h2>Stroke-Order Data</h2>
    <p>Writing practice uses data adapted from <a href="https://kanjivg.tagaini.net">KanjiVG</a>, © Ulrich Apel, licensed under <a href="https://creativecommons.org/licenses/by-sa/3.0/">Creative Commons Attribution-Share Alike 3.0</a>. The adapted file (<code>data/strokes.js</code>) is distributed under the same licence.</p>
    <h2>Fonts</h2>
    <p><strong>Zen Maru Gothic</strong>, © 2021 The Zen Maru Gothic Project Authors, and <strong>Klee One</strong>, © 2020 The Klee Project Authors (Fontworks Inc.), both licensed under the <a href="licenses/OFL.txt">SIL Open Font License 1.1</a>. The fonts were subset to the characters this app uses.</p>
    <h2>Software</h2>
    <p>The phone app is built with <a href="https://capacitorjs.com">Capacitor</a> and its official and community plugins (text-to-speech, speech recognition, haptics, local notifications, preferences, status bar, splash screen), © Ionic and contributors, MIT Licence.</p>
    <p>Sign in with Google and Apple on phones uses <a href="https://github.com/Cap-go/capacitor-social-login">capacitor-social-login</a>, © Martin Donadieu and contributors, <a href="https://www.mozilla.org/MPL/2.0/">Mozilla Public License 2.0</a> (unmodified; its source is available at that link).</p>
    <p>Google and the Google "G" logo are trademarks of Google LLC. Apple and the Apple logo are trademarks of Apple Inc. They are used only on the sign-in buttons, as their sign-in branding guidelines allow. The Apple logo drawing is from <a href="https://fontawesome.com">Font Awesome Free</a>, CC BY 4.0.</p>
    <p>Password-strength checking uses <a href="https://github.com/zxcvbn-ts/zxcvbn">zxcvbn-ts</a>, © 2012–2016 Dan Wheeler and Dropbox, Inc. and zxcvbn-ts contributors, MIT Licence (see <code>vendor/zxcvbn/LICENSE.txt</code>).</p>
    <h2>Teaching Method</h2>
    <p>Reviews are scheduled with the Leitner box system (Sebastian Leitner, 1972). Exercise types such as flashcards, multiple choice, matching, tracing and sentence building are long-established, general teaching techniques.</p>
    <h2>Mock Exams</h2>
    <p>The stages follow the levels of the Japanese-Language Proficiency Test (JLPT). The mock exams are original practice questions written for ${app()} in the style of that test. They are not official JLPT materials, the questions are not taken from any real test, and the scores they show are estimates. The JLPT is run by the Japan Foundation and Japan Educational Exchanges and Services (JEES).</p>
    <h2>Independence</h2>
    <p>${app()} is an independent project. It is not affiliated with, endorsed by or connected to any other language-learning app or company, or to the Japan Foundation, JEES or the JLPT.</p>`;

  /** With an account section inserted as 3, later privacy sections move down by one. */
  const privacyDoc = () => {
    const html = privacy();
    if (!accounts()) return html;
    let seen = false;
    return html.replace(/<h2>(\d+)\. /g, (m, n) => {
      if (Number(n) === 3 && !seen) { seen = true; return m; } // the account section itself
      return Number(n) >= 3 ? `<h2>${Number(n) + 1}. ` : m;
    });
  };

  NN.legal = {
    privacy: privacyDoc, terms, storage, credits,
    missing: () => ['owner', 'contactEmail', 'jurisdiction', ...(accounts() ? ['hostingProvider', 'emailProvider'] : [])].filter((k) => !c()[k]),
  };
})(typeof window !== 'undefined' ? window : globalThis);
