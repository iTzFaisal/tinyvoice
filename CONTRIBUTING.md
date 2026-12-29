# Contributing to TinyVoice

Start with [the local build](README.md#build-from-source). Keep one user-visible change per pull request. For interface changes, include a screenshot at the minimum window size and describe keyboard behavior.

## Project map

| Location | Responsibility |
| --- | --- |
| `src/main.tsx`, `src/Wave.tsx` | Main window, session history, settings and overlay |
| `src/Sticker.tsx`, `src/assets/` | Preloaded Telegram animations and reduced motion |
| `src/native.ts`, `src/locales.json` | Typed native bridge and shared UI strings |
| `src-tauri/src/main.rs`, `src-tauri/src/tray.rs` | Startup, configuration, menu bar and shortcuts |
| `src-tauri/src/storage.rs`, `src/Settings.tsx` | Model inventory, deletion and cache management |
| `src-tauri/src/shortbar.rs`, `src/Shortbar.tsx` | Floating window placement, preview and live text |
| `src-tauri/src/import.rs` | Streaming audio file decoding |
| `src-tauri/src/audio.rs`, `recorder.rs` | Capture, mono conversion, streaming and session control |
| `src-tauri/src/output.rs` | Clipboard and foreground checks for paste |
| `src-tauri/src/models.rs`, `updates.rs` | Model validation, downloads and activation |
| `src-tauri/src/releases.rs`, `scripts/manifest.mjs` | Signed desktop updates and release manifests |
| `engine.json`, `scripts/prepare.mjs` | Reproducible upstream revision and build inputs |

Write documentation in English. Use descriptive names and keep comments out of source files. Add a localized string to every interface when introducing new copy. Interface languages must have a matching speech model. Keep spoken language selection independent of the interface.

## Before submitting

```sh
npm run check
npx playwright install chromium
npm run test:ui
cargo fmt --manifest-path src-tauri/Cargo.toml --check
```

The UI suite runs against a simulated native bridge. For a real desktop check, launch the packaged application, select a speech language, focus a scratch document and try tap, hold and Escape. Switch apps while speaking and confirm that TinyVoice leaves the result on the clipboard. Also try an unavailable shortcut, a disconnected microphone and offline startup.

## Optional native tests

The ignored tests exercise the public upstream catalog, a directory of full compressed models or a local speech sample. Use mono, little-endian 32-bit floating-point PCM at 16 kHz without a WAV header. These shell examples run from the repository root.

```sh
cargo test --manifest-path src-tauri/Cargo.toml upstream_catalog -- --ignored --nocapture
PACK_DIR=/path/to/models cargo test --manifest-path src-tauri/Cargo.toml all_packs -- --ignored
SPEECH_AUDIO=/path/to/sample.wav SPEECH_LANG=en EXPECTED=hello cargo test --manifest-path src-tauri/Cargo.toml imported_speech -- --ignored
SPEECH_PCM=/path/to/sample.pcm SPEECH_LANG=en EXPECTED=hello cargo test --manifest-path src-tauri/Cargo.toml recorded_speech -- --ignored --nocapture
```

Keep personal transcripts, audio, generated assets, local settings and signing credentials out of commits. Follow the [release guide](docs/releases.md) to verify an update archive against an isolated installation.
