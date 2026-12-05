# Publishing Ekigo

This is a checklist for getting the app onto your own phone, then into Google Play and the Apple App Store. Store rules change often, so check each store's current help pages as you go. **This is not legal advice.** Have the legal pages reviewed by a lawyer in your country before you publish.

---

## 1. Before anything else (15 minutes)

1. **Fill in `www/js/config.js`:**
   - `owner`: your name or business name
   - `contactEmail`: a support address you check
   - `jurisdiction`: for example "England and Wales"
   - `ownerAddress`: needed if you're a trader in the EU or UK, or if the stores ask for it

   Until these are filled in, the Privacy Policy and Terms show highlighted gaps. Every test checks the legal texts render.
2. **Choose your app ID.** It's the permanent reverse-domain ID, which can never change after the first upload. The placeholder is `app.ekigo.learn`. If you own a domain, use it reversed, e.g. `com.yourname.ekigo`. Change it in these places:
   - `capacitor.config.json` (`appId`)
   - `android/app/build.gradle` (`namespace` and `applicationId`)
   - the Java package folder `android/app/src/main/java/app/ekigo/learn/`, including the `package` line in `MainActivity.java`
   - on iOS, the bundle identifier in Xcode
3. **Check the name.** The app was renamed from "Neko Nihongo" to **Ekigo** because a Japanese-learning app called "Neko" already exists. A web search found no app or trademark called "Ekigo"; the nearest is JR East's "Ekitag" station-stamp app, a different word for different goods. Web searches are not a trademark clearance. Before you spend money on the brand, search:
   - the USPTO, the UK IPO and EUIPO, and Japan's J-PlatPat (classes 9 and 41)
   - Google Play and the App Store

   To rename it again, change `appName` in `capacitor.config.json` and `www/js/config.js`, the app name in `android/app/src/main/res/values/strings.xml` and in `ios/App/App/Info.plist`, and the `<title>` tags. Then run `npm run build:assets` to redraw the splash.
4. **Host the legal pages.** Both stores need a public Privacy Policy URL. The simplest option is to turn on GitHub Pages for this repository and use `…/www/privacy.html` and `…/www/terms.html`. Any static host works. Put that URL in `config.js` → `website`.
5. **Set up accounts.** With an accounts server, "Get Started" leads to a sign-in screen (Continue with Google, Continue with Apple, or create an account with email) before the setup questions, and the app can't be used signed out. Until you run the server, the app works on its own:
   - **Ship with accounts (required):** deploy `server/` by following [server/README.md](server/README.md), then set `apiBase`, `hostingProvider` and `emailProvider` in `config.js`. For the Google and Apple buttons, follow *Sign in with Google and Apple* in the same README and fill in `google` and `apple` in `config.js`. The Privacy Policy, Terms and storage notice switch to their account wording automatically. Use the store answers marked *with accounts*. Read [SECURITY.md](SECURITY.md) for what is and isn't protected.
   - **If you offer Google sign-in on iPhone, also offer Sign in with Apple.** App Store rules require an equally private option, and Sign in with Apple meets it.
   - **Ship without accounts:** leave `apiBase` empty. The app collects no personal data and the answers marked *without accounts* apply. (`requireAccount: false` keeps accounts optional when a server is set.)
   - **App Review:** because sign-in is required, give the reviewers a working demo login (email and password) in the review notes for both stores.

## 2. Try it on your own Android phone

Every push to GitHub runs **Actions → Android build**. When it finishes:

1. Open the run and download **ekigo-debug-apk** from *Artifacts*. You get a zip with the APK inside.
2. Copy the APK to your phone and open it. Allow "install unknown apps" for your file manager when asked.
3. For speaking exercises, the phone needs Google's speech services, which most Android phones have. For audio, it needs a Japanese text-to-speech voice: *Settings → System → Languages → Text-to-speech → Google → install Japanese*.

You can also build it locally with Android Studio: run `npm install`, then `npm run android`, then press ▶.

## 3. Google Play

1. **Create a developer account** at play.google.com/console. There's a one-off fee (US$25 at the time of writing) and identity verification.
   - *New personal accounts* must run a **closed test with at least 12 testers for 14 days** before they can publish to production. Ask friends to opt in early.
   - Organisation accounts need a D-U-N-S number but skip that testing rule.
2. **Create an upload key.** Do this once and keep it safe forever, with backups:
   ```sh
   keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
   base64 -w0 upload.jks   # copy the output
   ```
   In GitHub, go to *Settings → Secrets and variables → Actions* and add these four secrets:
   - `ANDROID_KEYSTORE_BASE64`
   - `ANDROID_KEYSTORE_PASSWORD`
   - `ANDROID_KEY_ALIAS` (`upload`)
   - `ANDROID_KEY_PASSWORD`

   The next push produces **ekigo-release** with a signed `.aab`. Leave Play App Signing switched on, which is the default.
3. **Store listing:**
   - name, short and full description
   - the 512×512 icon: `www/icons/icon-512.png`
   - a 1024×500 feature graphic
   - at least 2 phone screenshots
   - category *Education*
   - contact email
   - the privacy policy URL
4. **App content forms:**
   - **Privacy policy:** your hosted URL.
   - **Ads:** No.
   - **Data safety**, *without accounts*:
     - The app itself collects and shares **no data**. Progress stays on the device, and Android backup is switched off (`allowBackup="false"`).
   - **Data safety**, *with accounts*:
     - *Does your app collect or share user data?* Yes, collected. None is shared (your host and email provider are service providers, which Google doesn't count as sharing).
     - *Data types:* **Personal info → Email address** and **User IDs** (the username), both for *Account management* and *App functionality*. **App activity → Other user-generated content / App interactions** (learning progress), for *App functionality*. All are *required* (an account is needed to use the app; *optional* only if you set `requireAccount: false`) and *not processed ephemerally*. If you offer Google or Apple sign-in, the provider's account ID also counts as a **User ID**.
     - *Is data encrypted in transit?* Yes (HTTPS only).
     - *Can users request deletion?* Yes. Give the in-app path and your hosted `delete-account.html` URL, which Google requires as a web link for account deletion.
   - **Speech** (both cases): speech recognition is done by the system's speech service (Google), not by the app. Answer the questions about microphone use truthfully: audio is used only on-device by the OS service for app functionality, and is not collected by you. Read Google's current guidance on whether OS-provided recognition counts as collection, and explain it in the policy, which `legal.js` already does.
   - **Content rating:** fill in the IARC questionnaire. Education, no violence, and so on, which should give an Everyone/3+ rating.
   - **Target audience:** 13 and over. Choosing under-13 brings in the Families policy. `minimumAge` in `config.js` must match.
   - **Permissions:**
     - microphone: speaking exercises, only while the learner taps the mic
     - notifications: optional daily reminder
5. Upload the `.aab` to **Testing → Closed testing**, add testers, wait out the 14 days, then promote it to **Production**.
6. **Updates:** every upload needs a higher `versionCode`. The workflow uses the GitHub run number automatically. Bump `versionName` in `android/app/build.gradle` and `version` in `config.js` for users to see.

## 4. Apple App Store (iPhone and iPad)

You need **a Mac with Xcode** and an **Apple Developer Program** membership (US$99 a year at the time of writing).

1. Run `npm install`, then `npm run ios`. This opens `ios/App/App.xcodeproj` in Xcode.
2. In Xcode, go to *Signing & Capabilities*. Choose your team and set the bundle identifier to the app ID you chose.
3. Run it on your iPhone over USB to test. The microphone and speech-recognition permission texts are already in `Info.plist`.
4. In App Store Connect, create the app and fill in:
   - **Privacy Nutrition Label**, *without accounts:* *Data Not Collected*. Apple's speech recognition is Apple's own service.
   - **Privacy Nutrition Label**, *with accounts:* **Contact Info → Email Address** and **Identifiers → User ID**, plus **User Content → Other User Content** (progress). All *linked to the user*, for *App Functionality*, *not used for tracking*.
   - **Account deletion** (*with accounts*): Apple requires that apps with sign-up let people delete their account inside the app. Ekigo does this at *Me → Account → Manage → Delete my account*. Mention it in the review notes and give the reviewer a demo login.
   - **Privacy policy URL**
   - **Age rating** questionnaire, which should come out 4+
   - **Export compliance:** no non-exempt encryption. This is already declared in `Info.plist`.
   - Screenshots for 6.9" and 6.5" iPhones (13" iPad if you keep iPad support), description, keywords, support URL
5. Select *Product → Archive*, then *Distribute App → App Store Connect*. Test it with TestFlight, then submit for review.
6. The Terms already contain the clauses Apple requires of a custom licence. Alternatively, you can rely on Apple's standard EULA.

## 5. Optional: the web version

The `www/` folder is a complete web app. Host it anywhere static, such as GitHub Pages, Netlify or Cloudflare Pages, and it works offline after the first visit. It sets no cookies, so it needs no cookie banner. The storage notice explains the one local-storage key it uses.

## 6. Legal summary

The legal pages are in the app (**Me → Legal**) and at `www/privacy.html` and `www/terms.html`.

| Document | Why you need it |
| --- | --- |
| Privacy Policy | Required by both stores and by GDPR/UK GDPR/CCPA-style laws. Written for an app that collects nothing, and explains microphone and speech handling. |
| Terms of Use | Licence, disclaimers, liability limits, governing law and Apple's required clauses. |
| Cookies & storage notice | No cookies or trackers, so no consent banner. One strictly necessary local-storage key is disclosed. |
| Credits & licences | Required attribution: KanjiVG (CC BY-SA 3.0, which also applies to `data/strokes.js`), fonts (OFL 1.1, full text in `www/licenses/OFL.txt`), Capacitor and zxcvbn-ts (MIT). |
| Account deletion page | `www/delete-account.html`, for Google Play's account-deletion URL (only with accounts). |

Users accept the Terms and acknowledge the Privacy Policy during onboarding, and the date is stored on the device. When you switch accounts on, Google Play's Data safety form and Apple's privacy label must be updated **before** that release (see above). If you later add analytics, ads or in-app purchases, the policy, the Data safety and Privacy Label answers, and possibly a consent screen must all be updated **before** you release that change.
