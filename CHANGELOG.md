# Changelog

All notable changes to this project are documented here.
This project follows [Semantic Versioning](https://semver.org/).

## [2.8.0] — 2027-01-01

- Switch between tab audio and the active video's timed transcript while dubbing. Available subtitles or a YouTube transcript feed translation and speech synthesis without audio recognition. Missing captions fall back to the existing audio path.
- The optional video overview prepares a synthesis, timed topics, tools and cited sources from the available page transcript, or builds the same sections while listening. The saved overview and original quotations are included in the offline archive.

## [2.7.1] — 2027-01-01

- The study side panel opens per tab. It stays closed on other pages until explicitly opened there, and navigating to a different page in the same tab closes that page's panel.
- The declared minimum is now Chrome 140, the first version with the `storage.local.setAccessLevel()` API already required at startup to protect saved credentials.

## [2.7.0] — 2027-01-01

- Choose the service for Jev suggestions independently: TypeSafe, fal.ai (including `openrouter/router/decisions` with `typesafe/jev-1.13`) or OpenRouter Decisions. Existing direct TypeSafe settings are retained.
- Jev's **Tutte le fonti** option searches the entire saved study archive, including future entries. Turning it off restores the previous manual selection.
- Saved answers, reflections, transcripts/translations and findings/citations are also selectable by session. Matching stays local; only the passage and up to three relevant excerpts are submitted to Jev.

## [2.6.0] — 2027-01-01

- Paste a fal.ai model page, API link or endpoint ID separately for study answers and transcription. Options reads the public schema, shows any inner model choice and checks compatibility before applying the endpoint to the running session.
- Existing router models and Whisper/Wizper assignments are preserved. Only inference at `fal.run` receives the fal key.

## [2.5.0] — 2027-01-01

- Save multiple named keys per provider, select credentials and models by task, and change them while listening or paused. Existing voice and assistant assignments are preserved.
- Added OpenRouter and fal.ai for text and transcription, with task-specific model catalogs. The fal text endpoint `openrouter/router` receives the selected inner model ID.
- Optional Jev study suggestions connect a passage to selected earlier questions, notes and local text documents. Suggestions wait for the visible passage without pausing playback. Written reflections, their sources and timestamps are included in the offline archive.

## [2.4.0] — 2027-01-01

- Save answered questions locally with their session and paused timestamp. Resume playback directly from the question form and revisit answers after playback or a restart.
- Export all saved questions, answers, topics, cited resources and quotes, notebooks and transcripts together as a standalone HTML file.
- Adjust the study and dubbing delays during playback or pause from the sidebar. Options and sidebar share the same preferences. Long results now scroll inside each section.

## [2.3.0] — 2027-01-01

- Browse the assistant provider’s full model catalog in Options, including all Gemini pages. Filter IDs as you type and select with the mouse or keyboard; custom IDs and provider defaults remain available.

## [2.2.0] — 2027-01-01

- Default to undelayed original audio unless dubbing was explicitly selected. Show the mode even while paused and allow switching from the panel. OpenAI same-language segments retain the speaker’s voice.
- Analyze new speech on demand or enable automatic collection for a single session. Keep topics and explicitly quoted tools/sources below the notebook, with passage times and a local archive.
- Added an independent, optional 5/10/15-second delay for audio and picture. Show the topic on the video and in the panel during its passage when it is ready, and save references once the viewer reaches the end of the cited excerpt.

## [2.1.0] — 2027-01-01

- Renamed the extension to **A margine** and replaced the toolbar, panel and options artwork.
- Added original-language study without a translation key: native pause and replay, a local rolling audio buffer for non-seekable live sources, and transcription only when asking the assistant a question.
- Mark the displayed moment without pausing or configuring a provider. Edit and tag local notes, return to a seekable player or a recorded YouTube link, and export a video’s notebook as HTML.
- Adapted selected timestamp and export features from Akshit Goel’s MIT-licensed YT Lecture Notes. Existing translation settings and transcripts carry over.

## [2.0.0] — 2027-01-01 (cityseventeen fork)

- Choose Gemini Live or OpenAI for spoken translation. The optional study assistant has its own provider, model and API key.
- Delay the picture on supported HTML players, pause dubbing with the player, and replay the last 5, 15 or 30 seconds of heard speech.
- Keep and export local timestamped transcripts. Ask follow-up questions in the Italian side panel, or hear the answer using the toolbar icon’s context menu.

## [1.4.0] — 2026-07-26

### Changed

- **Renamed to "Live Translate."** The product name no longer carries a
  third-party model name, avoiding any suggestion of an official endorsement.
- **The entire interface is now in English.** Every user-facing string was
  converted: the extension name, description and toolbar tooltip, the settings
  page, the subtitle overlay statuses, and all error messages raised by the
  service worker and the offscreen document.
- The settings page now declares `lang="en"`, so screen readers use the correct
  pronunciation.
- Added `homepage_url` pointing at the project repository.

### Documentation

- README rewritten in English, with a permissions rationale table, the full list
  of available settings, and a project-structure overview.
- Added an MIT license.

## [1.3.0]

Initial public release.

- One-click real-time translation of the audio playing in the active tab, with a
  spoken translation plus subtitles showing both the translation and the original
  transcript.
- 70+ target languages.
- Selectable playback smoothness (`fast` / `balanced` / `smooth`) backed by an
  adaptive jitter buffer that grows on network instability and shrinks again once
  the connection is steady.
- Optional verbatim echo when the source audio is already in the target language.
- Automatic reconnection, up to four attempts.
