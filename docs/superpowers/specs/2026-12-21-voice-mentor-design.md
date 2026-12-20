# Voice mentor: design

**Status:** draft for approval, 21 December 2026. Step 2 of 2; step 1 (guided setup through the person's own AI app) is built.

## Why
Most people don't know the method behind the planner, and typing reflective answers is work. A voice mentor inside the app can show them around, read them their day, and let them talk through the setup and the Sunday review while it fills in the boxes. It should feel like a calm, plain-spoken coach in the room, not a chatbot in a box.

## Who it's for
Anyone running Daylevel on their own computer who has an OpenAI API key with access to live voice. Without a key, everything else in the app works as before.

## Goals
- A **Talk** button on every screen opens a side panel: an orb that glows while it speaks, captions of both sides, a mute button, a text box, and End.
- It works out what to help with from the screen the person is on, or from what they say:
  - **Tour:** walks through Today, Goals, Year, Sunday, Suggestions and Settings, moving to each screen and highlighting the part it is explaining, with the reason that part exists.
  - **Your day:** can set today's level by voice (as a card). Reads the level, the one thing, calendar events, habits and the goal's next step; if no level is chosen, asks how much is in the tank.
  - **Setup:** the same mentor script and parts as the text setup (`src/mentor.md`, `get_started`), spoken.
  - **Sunday review, the whole of it (decided by the person):** what worked, what didn't, one win, how the goal went, area scores, the week's numbers, next week's one thing, health and person, and the four booked hours; on a month's last Sunday, the month step; and closing the week. Each part arrives as a card to keep.
  - **Questions and small changes:** "what's next on my goal?", "move the gym to 6".
- Every change it wants to make appears in the panel as a card showing exactly what will change ("I'll write this in What worked: …"), with **Keep** and **Change**. Nothing is saved until the person taps Keep or says "keep it". "Change" (tapped or said) lets them correct it by voice or text.
- **Settings, Voice:** paste an OpenAI key, choose one of OpenAI's voices, a Test button that starts a short call, a plain note of the rough cost per minute and that speech and the plan parts it reads go to OpenAI while voice is on. Remove the key with one button.

## Non-goals
Phone use; writing to real calendars; a cloned or third-party voice (Fish Audio was considered and set aside); a wake word or always-on listening; saving conversation transcripts; any AI provider other than OpenAI for voice.

## Anti-goals (failure even if it works)
- The key reaching the browser, a log, an export, the zip, or Git.
- Anything changing in the plan without a visible card and a Keep.
- The mic on before the person presses Start, or a call running on with nobody there and running up a bill.
- Calendar text or other planner content steering the voice (it is data, not instructions).

## Constraints
- Plain Node 22 server and plain browser modules, as the rest of the app. No new runtime dependencies.
- Plain English everywhere, USD, week Monday to Sunday, light background, they/them.
- Must keep working, unchanged, for anyone without a key.

## Approaches considered
1. **Browser talks to OpenAI directly with a short-lived token from the local server.** Works, but adds a token step and the session settings would have to travel through the browser.
2. **Local server relays all audio.** More code, extra delay, nothing gained.
3. **Browser opens a live audio connection (WebRTC); the local server sets up the call** by sending the browser's offer and the session settings to OpenAI with the key, and returns only OpenAI's answer. **Chosen:** the key never leaves the server, session settings stay server-owned, and audio goes straight between browser and OpenAI with the least delay. This is the pattern a working local app already uses with OpenAI's live voice service.

The person chose **OpenAI only** over OpenAI plus a Fish Audio voice: one key and the fastest back-and-forth matter more than a custom voice.

## How it works (decided)
- **Key storage:** a separate file in the plan folder (`voice.json`, readable only by the user), never in the database, so plan exports and backups don't carry it. The server never returns it; the Voice settings show only "connected" and the last four characters.
- **Starting a call:** the browser makes a WebRTC offer and posts it to the local server. The server posts the offer plus the session settings (model, voice, instructions, tools, turn detection, transcription for captions) to OpenAI's live-call endpoint with the key, and returns only the answer. The same same-origin protection as the rest of the API applies, plus one call at a time.
- **Session settings are server-owned:** the mentor persona and rules, the mentor script, today's date, the screen the person opened it on, and the tool list. The setup endpoint accepts only the audio offer and the screen name, and the app's own code never sends session changes. (A determined person could change their own session from the browser's developer tools; that only affects their own call and key, so it isn't defended further.)
- **Who runs tools (builder's call, recorded here):** OpenAI sends tool calls to the browser over the call's data channel. The browser handles `show_screen`, `point_at` and `end_call` itself and relays every other tool to one local endpoint, `POST /api/voice/tool`, which runs it through the same handler connected AI apps use. The setup endpoint issues a per-call id; tool requests carry it, and the server uses it to scope `keep_change` and to refuse tools after the call's hard cap.
- **Tools:** the voice gets the same tools as connected AI apps (get_started, read_planner, read_goals, read_week, read_year, suggest_changes), run by the local server through the same handler, plus four panel-only tools:
  - `keep_change`: accept a suggestion this call created, after the person said to keep it.
  - `show_screen`: open one of the six screens.
  - `point_at`: highlight a named part of the current screen during the tour.
  - `end_call`.
- **Changes:** `suggest_changes` from the voice creates a normal suggestion (source "Voice") and the panel shows it as a card. Keep (tapped, or `keep_change` after the person says so) accepts it through the existing accept path, so the stale-edit protection still applies. The voice can only keep suggestions it made in this call.
- **Ending:** End button, `end_call`, closing the panel, or a few silent minutes; also a hard cap per call. The mic stops and nothing of the conversation is stored.
- **Captions** come from the call itself (the person's speech transcribed, the voice's words as spoken).

- **Talk button without a key (builder's call):** shown everywhere; without a key it opens a short panel explaining voice, the cost and privacy note, and a key box, so it can be set up from any screen.
- **First run (builder's call):** the welcome screen gets a third option, "Set it up by voice", which opens that same panel with the key box. The welcome screen's existing rule (a waiting suggestion opens the app) means the app opens as soon as the first voice card exists.
- **Cards left at the end of a call (builder's call):** suggestions the voice made and the person didn't keep are withdrawn when the call ends (new status "withdrawn", shown under Earlier as "Not kept"), so spoken answers don't linger as pending items or count toward the 20-waiting limit. "Change" replaces a card: the old one becomes withdrawn and the new one shows.
- **Mentor script (builder's call):** `src/mentor.md` keeps the shared parts (persona, the order of parts, what each asks) and gets its saving instructions split into a text-app section and a voice section; `get_started` returns the text one, the voice session the voice one. Existing guided-setup tests change only where they check that wording.

- **New change types (decided by the person):** `set_level` (`date`, `level`), `log_number` (`measure_id`, `monday`, `value`) and `close_week` (`monday`, runs the existing finish-review step that turns next week's plan into tasks). They join the shared list, so Claude, Codex and the chat version can suggest them too, with the same Keep or accept rule and the same shown-in-words cards.
- **Testing (decided by the person):** automated tests use a fake OpenAI. For a few short real calls (under $1 in total on the person's own OpenAI account) the builder may use the OpenAI key from the person's other local app, copied only into a throwaway test plan folder and deleted afterwards; never into the repo, the zip, logs or messages.

## Left to the builder
- Panel styling within the app's look, orb animation (respecting reduced motion), and the six highlightable parts per screen for the tour.
- Exact wording of the persona and per-screen opening lines, kept short and plain.
- Silence timeout and hard cap values, default model and voice, the list of voices offered.
- How the Test button and errors read, as long as provider error text is never shown raw and the key is never echoed.
