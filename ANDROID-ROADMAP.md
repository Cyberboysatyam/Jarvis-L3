# JARVIS portable engine · Android design notes

This release is a Windows desktop application, not an Android build. A native Android application can reuse the versioned data contract and behavioral test vectors rather than attempting to run the Windows launcher on Android.

| Layer | Desktop L4 | Android plan |
|---|---|---|
| Portable data | portable.py + UTF-8 JSON v1 | Kotlin serialization with equivalent schema validation |
| Local storage | SQLite knowledge index, workflow definitions | Room database in app-private storage |
| Document access | Explicit file chooser, parsed locally | Storage Access Framework document picker (user-selected URIs only) |
| User interface | Existing browser-based desktop app | Jetpack Compose, mobile layouts and system accessibility |
| Assistant actions | Existing approval and allowlist | Native, narrowly scoped actions reviewed on-screen |
| Speech and camera | Existing prompt and capture flow | Platform permissions, explicit recording/capture and provider consent |
| Scheduled review | Due badge, no automatic action | Local reminder notifications with permission and explicit review |

## Workflow v1

```json
{
  "version": 1,
  "name": "Study session",
  "steps": [
    {"kind": "todo", "value": "Read chapter one"},
    {"kind": "timer", "value": "1500"}
  ]
}
```

The exact schema permits only note, todo, remember, and timer. Values are text strings; timer is a decimal string from 5 to 86400 seconds. Require 1–8 steps. Reject unknown keys, kinds, invalid lengths, control characters and invisible directional overrides; the validator in portable.py is the reference, including 8000-character notes, 240-character tasks, 500-character memories and a name up to 64 characters. Revalidate at review and execute only the exact reviewed snapshot, never from untrusted document text. A schedule is intentionally external to the exported workflow and never an execution grant.

## Local search

Extract selected file text, preserve original line/page citations and split long lines into 700-character excerpts. Normalize only search tokens (NFKC, case-folding, letters/numbers and combining marks). Return up to six ranked source excerpts. Do not generate a claim when no passage matches. Provider requests stay entirely separate from the index by default.

No shared server or internet-exposed device control, background microphone, invisible capture, or cross-device commands are necessary. Implement Android UI and device adapters in a separate project, with parity tests using the portable schema and source-search behavior. APK build and real-device verification are future work.
