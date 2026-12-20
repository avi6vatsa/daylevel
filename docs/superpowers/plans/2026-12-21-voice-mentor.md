# Voice mentor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Talk panel that holds a live OpenAI voice call which tours the app, reads the day, runs setup and the whole Sunday review, and saves only through cards the person keeps.
**Architecture:** `src/voice.js` owns the key file, the session settings, starting calls (WebRTC offer to OpenAI's calls endpoint, answer back) and a per-call registry that runs tools through the MCP handler and withdraws un-kept cards at the end. Routes in `src/server.js`. `web/voice.js` is the panel and the browser side of the call.
**Tech Stack:** Node 22 (built-in fetch, FormData), browser WebRTC; no new dependencies.
**Spec:** docs/superpowers/specs/2026-12-21-voice-mentor-design.md

## Global Constraints
- The key never leaves `src/voice.js`: not in responses, logs, exports, the zip or Git. `voice.json` mode 0600 in the plan folder.
- Nothing changes in the plan without a card and Keep. Mic off until Start. Transcripts not stored.
- Works unchanged without a key. Plain English, no em dashes, USD.

## Review Focus
1. A tool call after End, or with another call's id: refused.
2. `keep_change` on a suggestion the call didn't make: refused.
3. OpenAI errors (401, 429, timeout, junk answer): plain message, no provider text, no key.
4. A second Start while a call is being set up: refused, not two bills.
5. Withdrawn cards: shown as "Not kept", never accepted later.

### Task 1: new change types
- [ ] Tests in `test/guide.test.js`: `set_level` (date, level) shows before and after, accepts, stale if the level was changed by hand; `log_number` (measure_id, monday, value) sets a reading, unknown measure refused; `close_week` (monday) runs `finishReview` and lists the tasks it makes under "Also".
- [ ] Implement in `src/suggestions.js` (CHANGES, target), `src/mcp.js` CHANGE schema, `web/views/suggestions.js` VERB and NAME, `src/prompts.js` formats, `skills/daylevel/SKILL.md`. Commit.

### Task 2: key and calls (`src/voice.js`)
- Produces: `voiceTools({ file, store, handler, fetch, now })` returning `{ status(), save({ key, voice }), remove(), startCall({ sdp, screen }) -> { sdp, call }, runTool(call, name, args), endCall(call), withdraw }`; `VOICES`, `MODEL = 'gpt-realtime'`, `buildSession(store, screen)`.
- [ ] Tests in `test/voice.test.js` with a fake fetch: status never contains the key and shows last four; file mode 0600; startCall posts multipart `sdp` and `session` with Bearer key to `https://api.openai.com/v1/realtime/calls` and returns only the answer; 401/429/timeout/bad answer messages; one setup at a time; tool scoping, cap and end per Review Focus 1, 2, 5; voice instructions contain the mentor script without its text-app saving section.
- [ ] Implement; routes `GET/PUT/DELETE /api/voice`, `POST /api/voice/call`, `/api/voice/tool`, `/api/voice/end`; `withdraw(store, id)` in `src/suggestions.js` (status `withdrawn`). Server test: GET never includes the key. Commit.

### Task 3: panel and settings
- [ ] Screen tests: Talk button on every page and on the welcome screen; panel without a key shows the key box and cost note; with a key shows Start; a voice card shows Keep and Change; Settings has a Voice section.
- [ ] Implement `web/voice.js`, rail button in `web/app.js`, welcome option, Settings section, `data-part` marks for the tour, styles. Commit.

### Task 4: real call and release
- [ ] Real call in the browser pane with a fake microphone and a typed request; check captions, a tool call, a card, Keep. Under $1.
- [ ] README, zip, clean unzip test, whole-branch review. Commit.
