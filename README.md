# JARVIS L4.1

[**⬇ Download JARVIS Android APK (v0.3.0)**](https://github.com/Cyberboysatyam/Jarvis-L3/releases/download/android-v0.3.0/JARVIS-Android-v0.3-debug.apk) · Android 14+ · Debug test build. [Release notes](https://github.com/Cyberboysatyam/Jarvis-L3/releases/tag/android-v0.3.0)

A Windows desktop assistant with an animated 3D interface, voice input, local memory and reviewed automation. It runs in a dedicated Microsoft Edge or Chrome window with a small local Python service. Assets and fonts are bundled.

## Pehli baar kaise chalayein

1. Windows 10 ya 11 par poori ZIP extract karo. Saari files ek saath rakho.
2. Python 3.10 ya newer chahiye. Agar Python 3.14 installed hai to seedha next step karo. Zarurat ho to [Python for Windows](https://www.python.org/downloads/windows/) install karo aur Python launcher ya PATH option select karo.
3. **Start-Jarvis.cmd** double-click karo. Core features ke liye koi extra pip package, Node.js, administrator access ya local AI model install nahi karna hai. PDF import ke liye optional Enable-PDF.cmd available hai. Browser ki app window khulegi. Agar Edge ya Chrome normal location par nahi milta hai, default browser use hoga.
4. **System status** type karke Enter dabao. CPU, RAM aur disk ki reading dikhegi. Mic aur camera startup par off rehte hain.
5. **GitHub kholo aur 25 minute ka timer lagao** try karo. Dono steps dekho. **Approve & run** se execution start hota hai. **Cancel** se pending plan rukta hai.

**Settings → Quit** se poora app band hota hai. Window close karne par local service bhi exit karti hai. Local address ko bookmark mat karo. Har launch par naya session banta hai.

## Level 4 · JARVIS Studio

Open **Studio** in the top navigation. The older assistant, memory, timers, routines and provider settings remain available. The application continues to use the original local JarvisL3 data directory to preserve existing records.

### Knowledge Base

1. Choose **Knowledge Base → Choose file**, select a trusted TXT, Markdown, CSV or text-based PDF (up to 2 MB) and click **Import selected file**.
2. Ask a question or enter keywords, then click **Find source passages**. Ranked exact excerpts show the source filename, text line and PDF page (where applicable). Local search does not make network requests. If an AI provider is connected, optionally review and explicitly send the displayed excerpts and question for a cited answer. This separate request has no tools, history, memory or filenames. Check generated claims and citations against the source excerpts. No document text is included with normal provider prompts.
3. Remove a document from the index to remove its searchable entries. The original file is unchanged; ordinary SQLite deletion is not secure erasure.
4. PDFs are optional and require the pinned parser from requirements-knowledge.txt. Double-click **Enable-PDF.cmd** once to install into a project-local environment, then reopen the launcher. No admin access is needed if Python can create a venv. Text files work without this dependency. Only text-based, unencrypted PDFs up to 80 pages are supported; scanned PDFs require OCR separately.

Limits: 30 indexed documents, 160,000 extracted characters and 5,000 chunks per document. Queries return up to six excerpts. Indexes are saved locally and are not encrypted by this application; do not index passwords or sensitive documents you cannot store locally. PDF extraction operates on explicitly selected files only.

### Visual Workflow Builder

1. Open **Studio → Workflow Builder**. Load the sample Study session or add steps manually.
2. Rearrange steps by dragging the handle or using the up/down buttons. Edit the values and save with an optional future review date.
3. Revisit Saved workflows and click **Review**. The original one-use approval screen shows the exact ordered steps; only pressing Approve & run starts the local actions. Cancel stops remaining steps.
4. A due review shows a badge while JARVIS is open; it never executes the workflow in the background. Dismiss the reminder separately. Export JSON to retain a portable, versioned description; inspect it before sharing because it contains the workflow values.
5. The current portable action catalog contains notes, to-do entries, memory and timers. It deliberately excludes shell commands, network actions and arbitrary device access. Existing Windows routines remain separate.

### Mobile-ready design

The portable workflow validation and local text ranking live in portable.py, independent of Windows. The Level4 storage adapter uses SQLite and the existing local approval engine; the Windows-specific UI and action adapters remain separate. See ANDROID-ROADMAP.md for the shared data contract and proposed Kotlin implementation. This is the Windows Level 4 build, not an APK.

## Voice aur camera

**Level 4.1 Indian Voice Studio:** Hindi (Devanagari) and Indian English are separate voice profiles. Roman/Hinglish text uses a compatible English voice; Devanagari text uses a compatible Hindi voice. Tone adjusts pitch and speed, not voice identity. If a compatible permitted voice is missing, the app tells you rather than secretly using an online voice. Install system voice language support if needed.

| Control | Kaam |
| --- | --- |
| Mic or Ctrl + Space | Speak one command. The first click shows where audio goes. Spoken replies apply to voice commands. Use Read aloud under typed answers. |
| Hey Jarvis | Optional browser wake mode. Say “Hey Jarvis, system status” in one phrase or say the wake phrase and then your command within nine seconds. |
| Settings → Voice & language | Select Indian English or Hindi recognition; choose distinct available Indian English and Hindi output voices, speaking tone (Natural, Friendly, Calm, Professional) and speed. Play Hindi and English samples before saving. Choose a cloud reply style (match input, Hinglish, Hindi or Indian English). Local device speech is preferred by default; only the explicit online output toggle permits online voices. Browser recognition may itself use an online service, including while waiting for the opt-in wake phrase. Actual voice names, accents and availability depend on installed device speech engines. |
| Gemini or Groq dictation | Connect a key first, then choose the input engine. Tap the mic, speak and press Stop to send the clip. Esc discards the recording before upload. Maximum 30 seconds. Wake mode uses browser recognition separately. |
| Windows dictation | If browser speech fails, click the text box and press Win + H, check the transcript, then press Enter. |
| Camera vision | Allow the camera, capture and inspect one frame. Attach it, type a question, check the named provider and press Send. Closing the panel or capturing the frame stops the stream. |
| Paperclip or drop | Select one JPEG, WebP or PNG up to 12 MB, or UTF-8 text or source code up to 32,000 characters and 128 KB. Images are resized to a maximum edge of 1280 pixels and re-encoded as JPEG. |

The camera analysis uses a still image. There is no continuous video upload. The mic can pause after inactivity or when the window is hidden. Keep the window open for timers. The end time is stored, though a closed or suspended app cannot play notifications.

## AI providers

Use the **Local mode** button or **Settings → AI providers**. Select Connect, paste your own API key, check the model ID, and choose **Connect & use**. Use **Test saved setup** to check the configured connection. A test makes a small paid or quota-consuming request. Save changes before testing. No account or key is bundled.

| Service | Features in this build | Key page |
| --- | --- | --- |
| Gemini | Chat, planning, images and audio input | [Google AI Studio](https://aistudio.google.com/apikey) |
| OpenAI | Chat, planning and images | [API keys](https://platform.openai.com/api-keys) |
| Groq | Chat, planning, Whisper and supported vision models | [Groq Console](https://console.groq.com/keys) |
| DeepSeek | Chat and planning | [DeepSeek Platform](https://platform.deepseek.com/api_keys) |

Use a model available on your account. Providers can change access or retire a model. Change its ID in **Edit** if needed. Provider billing is separate. If a key has been shared previously, create a new one and revoke the old one.

**Compare answers** lets you explicitly choose two configured providers and send both the same text. This feature excludes history, files and saved facts. Neither answer can trigger a plan. If one service fails, you can still read the other answer.

## Commands to try

| Type or say | Expected result |
| --- | --- |
| System status | Live local readings |
| Notepad kholo aur Calculator kholo | Review two app launches |
| GitHub kholo aur 25 minute ka timer lagao | Review a browser action and a timer |
| Start focus mode | Open Notepad and start a 25 minute timer after approval |
| Yaad rakho ki mujhe Hinglish pasand hai | Save a fact after approval |
| Show my memories | Read saved facts locally |
| Todo review the project | Propose a checklist entry |
| Note plan a new project | Propose a text file in the notes folder |
| Calculate (1250 + 250) * 3 | Calculate locally |
| Search for Python tutorials | Propose opening Google search results |
| YouTube search lofi music | Propose opening YouTube results |
| Volume up | Send Windows media keys after approval |
| Help | Show example commands |

More apps include Paint, File Explorer, Task Manager, Snipping Tool and Settings. Websites include YouTube, Google, Gmail, GitHub, Maps, Calendar, ChatGPT, Spotify, WhatsApp Web, Drive, LinkedIn and LeetCode. Media controls include volume down, toggle mute, play pause, next track and previous track.

With AI connected, try “Mere liye 30 minute ka Python practice plan likho, usse ek text note mein save karo aur ek timer lagao.” For code review, attach a small source file with private values removed and ask the model to explain a bug. The assistant can discuss the file or propose saving explanatory text. It cannot edit your original project.

## Approval and automation

* Up to eight steps can be approved at once. The server keeps the exact plan for three minutes. Approving a plan twice is rejected. A failure skips the remaining steps. Stop skips future steps. Completed effects are retained.
* After a successful plan, choose **Save routine**. For example, save it as “study time”. Use **Tasks → Routines** or “Run routine study time” to review it again. Each run needs a new approval.
* The app sends launch requests to Windows and reports the result of starting the request. It cannot verify that a website finished loading or that another app played audio.
* Actions are limited to listed apps, listed sites, searches, media keys, local status, notes, tasks, timers and saved facts. Shell execution, arbitrary directory access, deleting user files and sending messages are outside the tool list.

## Data and privacy

* The local server listens on the loopback interface with a random port and per-launch access token. No public server or port forwarding is needed. Do not share private launch URLs.
* Local data lives under **%LOCALAPPDATA%\JarvisL3**. SQLite holds the latest 50 activity entries, timers, settings, facts, routines, tasks and a note index. New notes create unique text files in the Notes subfolder. Removing a note entry leaves the file in place.
* Keys default to the running session. The Windows save option uses current-user DPAPI. **Edit → Remove** disconnects that key. Ordinary activity, notes and facts are stored locally as readable data. Do not put passwords or keys into chat or notes.
* Recognized local commands run locally. A selected cloud provider gets unmatched prompts, up to four earlier exchanges from that provider and explicitly attached data. New chat resets conversation context. Settings can separately include the latest 15 saved facts. That switch starts off. The service does not store raw image, audio or attached document bytes in activity. Chat answers and transcripts can contain excerpts.
* Activity → Clear activity clears conversation records. Saved memories, notes, routines and tasks have separate controls. For a full reset, quit, back up any notes you want and remove the JarvisL3 data directory. This is separate from the extracted program folder.

## Diagnostics and development

Run **Check.cmd** to test local components without making live AI calls. It uses temporary data and mocks Windows app launches. If the shortcut fails, open a terminal in the extracted directory and run the following commands.

~~~powershell
py -3 --version
py -3 -I -B main.py
~~~

To run the supplied tests from the project directory, use the following commands. The Node step is optional for developers.

~~~powershell
py -3 -B -m unittest discover -s tests -v
node --test tests/ui_unit.cjs
~~~

The Python suite covers the local server, command grammar, planning, approval, cancellation, storage and provider request formats. The JavaScript suite uses component test doubles. Launch, native Windows key protection, microphone, camera and live cloud responses must be checked on the target PC. No Windows hardware or real API account was used in packaging.

## Implementation

* main.py and launch.py start the local service and open the window.
* core.py manages SQLite storage, approval state, routines and comparisons.
* desktop.py contains Windows operations and hardware telemetry.
* commands.py parses local requests and validates actions. providers.py contains model adapters.
* web contains the UI, 3D renderer and voice controls. Bundled DM Sans, Space Grotesk and DM Mono fonts include the original licenses under web/fonts.

Developer references include [Gemini compatibility](https://ai.google.dev/gemini-api/docs/openai), [OpenAI images](https://developers.openai.com/api/docs/guides/images-vision?api-mode=chat), [Groq vision](https://console.groq.com/docs/vision), [Groq speech](https://console.groq.com/docs/speech-to-text), [DeepSeek API](https://api-docs.deepseek.com/), [browser speech](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition) and [Windows DPAPI](https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata).


## Android companion source preview

The native Android companion v0.3 is in [android/](android/README.md), with Indian English/Hindi voice selection, friendly/professional guide tone, local document search, text-bearing PDF import on Android 15+, local portable workflows and optional manually approved Groq text answers. The Android source is not a compiled APK: Android SDK, device speech, PDF extraction and live provider testing remain unverified. No provider key is bundled.
