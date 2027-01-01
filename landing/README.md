# TinyVoice website

This directory contains the static site for [tinyvoice.org](https://tinyvoice.org). Node.js 24 builds the pages without installing dependencies.

## Local preview

Run these commands from this directory.

```sh
node build.mjs
node --test tests/*.test.mjs
python3 -m http.server 4173 --directory dist --bind 127.0.0.1
```

Open [the local preview](http://127.0.0.1:4173/). The demo plays sample transcripts without requesting microphone access. Press the microphone to pause or resume it.

Open the [statistics demo](http://127.0.0.1:4173/en/#statistics) or use the chart icon in the app preview. Select a bar to inspect a day and select it again to return to the week. The chart uses sample data and the app’s default typing speed of 40 words per minute. It never reads local dictation history.

## Publishing

The Website workflow deploys only the contents of `landing/dist` to GitHub Pages. The Pages environment accepts deployments from `main`. Push website changes to that branch or run the workflow manually from it. Set the custom domain to the hostname in `CNAME` in the repository's Pages settings.

English is the fallback. Each language has a static entry page, an alternate language link, localized search and sharing metadata, and a 1440 × 756 JPEG in `share/`. Opening a language URL selects that translation and restores the clean root address in the browser. The language picker remembers the choice locally.

The site reads public release and star data from GitHub and caches successful responses for ten minutes. The download total includes every public release asset, including update manifests and signatures. Hover over the abbreviated count to see the full number. The pinned packages in `platform.mjs` are available when the API cannot be reached. Update those defaults when shipping a new version. The IndexNow verification key is public by design.

The GRAM animation comes from Telegram and belongs to its creator. It uses the same asset as the desktop application. The QR code contains only the public wallet address. Font, icon, QR and Lottie licenses are in `assets/`.
