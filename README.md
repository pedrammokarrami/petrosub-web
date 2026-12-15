# petrosub — the web app

The web app on its own: the same page the Android and iOS builds wrap, kept here
so it has a public link. One page, one question at a time: choose the language,
where you play, how the picture reaches this device, what to translate into, where
the subtitle appears and where the voice is heard — then press START TRANSLATING.

## Open it

`https://pedrammokarrami.github.io/petrosub-web/` serves this repository over
https on GitHub Pages, so an iPhone opens it and can add it to the home screen.

`.github/workflows/pages.yml` publishes the repository on every push. Pages must be
turned on once in **Settings → Pages → Source: GitHub Actions**; nothing else is
needed, and the workflow token cannot turn it on itself.

## The iPhone app (.ipa)

`.github/workflows/ios.yml` installs xtool on a Mac runner, builds the same page as
an iPhone app and puts the `.ipa` on a release, so it has a direct link:

`https://github.com/pedrammokarrami/petrosub-web/releases/download/ios-build/petrosub.ipa`

The build is unsigned. iOS installs it only after it is signed with an Apple ID —
free through Sideloadly, AltStore or SideStore (the app then lasts 7 days), or paid
through a developer account or a signing service.

## The Android app (.apk)

`.github/workflows/android.yml` builds the debug APK and puts it on a release:

`https://github.com/pedrammokarrami/petrosub-web/releases/download/android-build/petrosub-android.apk`

Android installs it directly from that link (allow "install unknown apps"). The app
records this device's own screen and draws the translated line in an overlay over
the game, so the game can run in PlayStation Remote Play or the Xbox app on the same
phone. It does not sign in to a PSN or Xbox account: that sign-in happens in Sony's
and Microsoft's own apps, and this app only reads the picture.

## Run it here

Serve the folder over http, for example `python3 -m http.server`, then open
`http://localhost:8000/`.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | The page, the live screen, the sheet and the display window |
| `styles.css` | The whole visual language |
| `src/flow.js` | The setup as one state machine |
| `src/main.js` | The page, the sheet, the translation and voice services |
| `src/subtitle/*` | Capture, OCR, the pipeline, the session and the display channel |
| `src/sound.js`, `src/particles.js`, `src/icons.js` | The ambient bed, the dust and the line icons |
| `src/device.js` | What this device is: an iPhone, and the one install line it needs |
| `version.json` | The build stamp: a phone that kept an older copy reloads itself when a newer build is published, so bump it with every change here |
| `src/i18n.js` | English and Persian strings |
| `src/accounts.js`, `src/data.js` | The account list and the game list |

The page is copied from the app repository (`universal-game-translator/`), which is
the one copy: this repository is a publishing copy, and the app is built from there.
Nothing is edited here by hand.
