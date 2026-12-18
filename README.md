# Live Study Tutor

**[Download Live Tutor for Windows x64 (.zip)](https://github.com/Drewron0/live-study-tutor/releases/latest/download/Live-Tutor-Windows-x64.zip)**

Talk through study material with a voice tutor in English or Indonesian. Share a tab or window for context, ask for a hint, or switch to Quiz mode. Questions, diagrams, and animations open in a separate window.

## Set up your Gemini API key

1. Extract the entire ZIP and double-click **Live Tutor.exe**.
2. Open [Google AI Studio](https://aistudio.google.com/apikey) and create an API key for a project with Gemini Live access and available quota.
3. In the app, paste your key into **Hubungkan Gemini** (Connect Gemini) and click **Periksa dan simpan** (Check and save).
4. Click **Mulai** (Start) and allow microphone access. Choose a tab or window to share, or cancel the screen picker for a voice-only session.

Your key is encrypted for your Windows account. To replace it, end your session and open **Pengaturan → Ganti API key** (Settings → Change API key).

The desktop app requires Windows x64, internet access, and the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Node.js is included in the ZIP. If the tutor cuts itself off when playing through speakers, try headphones.

## Run from source

1. Copy `.env.example` to `.env` and set `GEMINI_API_KEY`.
2. Run `npm ci` to install dependencies.
3. Run `npm run verify:instruction` to check the tutor instructions through a live connection.
4. Run `npm run dev` and open [the local app](http://127.0.0.1:5173/). You can start sharing later using the monitor icon.

To build a shareable Windows ZIP, use x64 Node.js on Windows and run `npm run desktop:package` after installing dependencies. The build uses the Windows .NET Framework compiler and downloads the WebView2 SDK from NuGet. The [packaging script](desktop/package.ps1) writes `release/Live-Tutor-Windows-x64.zip`.

### Text model configuration

Gemini Live handles voice. For generated diagrams, animations, and recaps, the backend tries the configured text providers in order. `TEXT_PROVIDERS` defaults to `claude,gemini` and skips unconfigured providers.

- **Claude** uses `ANTHROPIC_API_KEY`, or `ant auth login` with `CLAUDE_ENABLED=1`. The default model is `claude-opus-5-5` with low effort.
- **Gemini** uses the existing Gemini key and tries `gemini-flash-lite-latest`, then `gemini-flash-latest`.
- Each model has a 12-second timeout by default, configurable with `TEXT_TIMEOUT_MS`. `GET /api/health` lists the active providers.

## Verification

Run `npm test` for local unit tests. The commands below connect to Gemini and use API quota, except for the step that generates test recordings.

### Tutor instructions

`npm run verify:instruction` sends the phrase “cek instruksi” through two Live sessions. The expected response starts with “Instruksi tutor aktif.” Variant A sends the token and full client configuration, as the app does. Variant B sends the token alone to check whether the server applies the instructions bound to it. Add `-- --probes` to try a definition, a practice problem, an explicit request for a full explanation, and a mixed-language question.

### Audio tests without a microphone

On Windows, run `npm run test-audio` to generate spoken questions in `test-audio/`. Then run `npm run e2e:audio` to stream the recordings as 16 kHz PCM in 100 ms chunks. The harness reports transcripts, replies, latency, read-aloud behavior, and interruptions.

| Option after `npm run e2e:audio --` | What it checks |
| --- | --- |
| `--trace` | Event order during an interruption |
| `--soak 5` | Five-minute session stability |
| `--bargein --repeat 5 --trace` | Five interruptions and their follow-up answers |
| `--screen` | A question about the heading of a shared page, followed by reading a visible paragraph aloud |
| `--visual` | A TCP handshake diagram, a spoken switch to Debate mode, and a mode check. Add `--silent` to compare the earlier tool response behavior. |

### Recorded checks

- **Voice and tutoring.** Synthetic speech tests on December 17–18, 2026 covered a five-minute conversation, concise definitions, hints on exercises, full explanations on request, language switching, and stopping playback by voice or Escape. All five interruption tests recognized “Wait, stop. What is a gradient?” and answered it. The interruption signal arrived 273–344 ms after the recording started. Follow-up audio began 4.72–5.20 seconds from the same point.
- **Screen sharing.** Tests covered silence on frame updates, answering a question about layer normalization from the shared page, and staying quiet while a visible paragraph was read aloud. Changed frames measured about 50 KB at up to 1024 px. Speech onset triggered a sharper snapshot of about 120 KB at up to 1600 px. Pause, resume, push-to-talk, and reconnect with mode and screen context were also tested. The reconnect test took about two seconds.
- **Modes and visuals.** The tutor requested a sequence diagram for the TCP handshake and challenged the claim that gradient descent always finds a global minimum in Debate mode. Tests covered mode persistence, three attributed Wikimedia image choices, visual history, and one automatic repair attempt for invalid Mermaid diagrams. Visual tools acknowledge requests immediately with `WHEN_IDLE` so the tutor can speak while content loads. In earlier tests, `SILENT` left the tutor quiet and waiting for diagram generation delayed speech by 3–4 seconds.
- **Desktop.** In a packaged Windows app test, Quiz mode asked for a topic before receiving microphone input. Spoken requests for a written question list and a pendulum animation each opened a materials window automatically.

Checks still open include echo cancellation on physical speakers, Indonesian transcription with a native speaker, a 30-minute screen-sharing session, and a live run with Claude as the primary text provider. Silence while reading aloud without shared screen context has been inconsistent.

## Project layout

| Location | Responsibility |
| --- | --- |
| [desktop/](desktop/) | Windows host, materials window, key storage, and packaging |
| [server/](server/) | Local Express API, short-lived Gemini tokens, visual and recap routes, session configuration, tool declarations, and text providers |
| [server/prompts/](server/prompts/) | Tutor and generation instructions, loaded on request |
| [web/src/live/](web/src/live/) | Session lifecycle, reconnect, microphone capture, playback, screen frames, speech onset, transcripts, and visual tools |
| [web/src/hooks/](web/src/hooks/) | Session state, preferences, keyboard shortcuts, and push-to-talk |
| [web/src/components/](web/src/components/) | Controls, mode menu, screen preview, transcript, voice indicator, materials, recap, and settings |
| [Design tokens](web/src/styles/tokens.css) | Colors, spacing, and typography |

The backend listens on loopback. During development, inspect the session with `window.__tutor` in the browser console. See the [project specification](SPEC.md) for learning modes, architecture, and phase criteria.
