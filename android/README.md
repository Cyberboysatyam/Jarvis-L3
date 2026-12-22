# JARVIS · Mobile v0.3 — Android source preview

Offline native Android companion for the Windows JARVIS Level 4 portable workflow. Source-only: no APK or emulator/device run has been verified.

## Features
- Dark cyan JARVIS-style navigation with Home, Knowledge, Organizer and Workflow.
- Local UTF-8 TXT, MD and CSV search. Select files using Android's system document picker; exact local excerpts show filename and line. Maximum 30 files and 160,000 extracted characters per file. On Android 15+, import selected text-bearing PDF files (2 MB, 60 pages max) through the native Android PdfRenderer text API. PDF citations show filename, page and extracted line. Scanned pages and password-protected PDFs are not supported. Only import PDFs you trust. Android 14 keeps text import. No OCR. Cloud answers are separate and never attach the local index.
- Notes, tasks (done/reopen) and memories stored in app-private preferences. Logical deletion is not secure erasure.
- One visible timer, deadline persisted across reopening. No background alarms or notifications; timer updates only while visible, and a new timer replaces the old one.
- Ordered workflow steps (note, todo, remember and timer); move/remove steps, save one draft locally, and explicitly select import/export destination for desktop-compatible v1 JSON. Exact snapshot review and confirmation before execution. Import never executes. This is a local-only workflow, not a scheduling agent.
- Only the normal INTERNET permission is declared for explicit cloud requests. No microphone, camera, storage or other runtime permissions. No accessibility service, device administration, screen capture or remote control. Voice Studio uses the user-initiated Android speech recognition UI after disclosure; the system provider may process audio online despite offline preference. Transcript is an editable prompt, not an action. Select English (India) or Hindi (India) and Friendly or Professional guide tone. Choose from device-reported installed offline India TTS voices; selection is session-only. Speak an explicitly displayed deterministic local guide response, not general AI chat, and stop it at any time. TTS stops on pause/navigation. Voice availability depends on your device/voice pack. No cloud account needed for local functions. Groq key required only for optional Cloud. Android app-private data has no additional application-level encryption; do not import passwords or documents you cannot store locally.

## Optional Cloud Answer
Open **Cloud**, enter your own Groq API key in the masked field, and type a single non-sensitive question. Review the exact text, model and fixed official Groq HTTPS endpoint before pressing Send once. JARVIS does not attach documents, notes, history or device data. Provider may charge or retain your prompt under its terms. Each request requires a fresh confirmation and fresh key. Response is displayed only as inert text, never interpreted as a workflow, command or tool request. No automatic/background send, redirects or application-level retry. TLS platform checks, timeout, deadline and bounded input/response. Key entry is not written to files/preferences, saved state or logs. UI clears on dismissal, send, disconnect, navigation and pause; the temporary char array is wiped. Immutable strings/HTTPS buffers may temporarily retain copies, so this is not cryptographic secure erasure. Disconnect cancels the local attempt and clears the visible result; already-sent data cannot be recalled. No live provider requests made in this source preview. [Official Groq API](https://console.groq.com/docs/api-reference).

## Build prerequisites (Windows or Linux)
Android Studio that supports AGP 8.7.3, JDK 17 or newer, Android SDK Platform 35 and SDK Build Tools, Gradle 8.9. See [official AGP compatibility](https://developer.android.com/build/releases/about-agp).
Minimum Android version **14 (API 34)**, target 35.

1. Extract the source folder. Open it as a project in Android Studio. Set Gradle JDK to 17 and install SDK Platform 35 in SDK Manager if prompted.
2. Use a local Gradle 8.9 distribution (wrapper binaries intentionally not bundled). With Gradle installed, run `gradle wrapper --gradle-version 8.9`, then sync; or point Android Studio to installed Gradle 8.9.
3. Run against an Android 14+ emulator/device, or build with `gradle :app:assembleDebug`. The expected output is `app/build/outputs/apk/debug/app-debug.apk`. This output has not been created or validated here.
4. Verify the app launches and test selected-file import, PDF extraction on Android 15, organizer, foreground timer, workflow confirmation and voice on your own test data.

## Portable tests
With a full JDK: `javac -d test-out app/src/main/java/com/satyam/jarvis/Portable.java tests/PortableTest.java`, then `java -cp test-out PortableTest`.
Compile VoicePrompts.java and tests/VoicePromptsTest.java alongside the portable tests, then run VoicePromptsTest. The Java-only engine passed 16 portable checks plus 8 voice prompt/tone checks using the installed Java 21 compiler module with source/target 17. Java parser syntax checks passed MainActivity, Portable and VoicePrompts. This does not verify Android UI, TTS, speech recognition, PDF extraction on device or SDK build. Java native widgets were chosen because Kotlin, Compose, Android SDK and Gradle were unavailable. CloudRequestTest adds 15 checks of endpoint/model, JSON escaping, input bounds, key validation/clearing and pre-cancelled transport (no connection started), totaling 39 offline Java checks. No SDK build or live provider/device integration verified. No keys included.

Official Android references: [speech recognition](https://developer.android.com/reference/android/speech/RecognizerIntent), [device voices](https://developer.android.com/reference/android/speech/tts/Voice), [native PDF text extraction API 35](https://developer.android.com/reference/android/graphics/pdf/PdfRenderer.Page#getTextContents()).

## JSON contract
```json
{"version":1,"name":"Study","steps":[{"kind":"todo","value":"Read chapter one"},{"kind":"timer","value":"1500"}]}
```
Only version 1 and exact object keys. 1–8 steps; limits match desktop portable.py. Timers 5–86400 seconds. Unicode ranking follows the desktop reference for common English/Hindi text; Android Unicode normalization and folding can diverge on uncommon non-Latin casefolds. No file paths, external destinations, shell actions or device control in the workflow.
