# Daylevel: instructions for AI agents

Daylevel is a planner that runs on the person's own computer. Each morning they say how much is in the tank (full, steady, rough or empty) and the day shrinks or grows to match. Behind that sit their goals, each split across 13 weeks, with one main goal at a time, a Sunday review, and a year planner. Plain Node, no npm dependencies, no build step, no account, no cloud.

There are two jobs here. If the person has just downloaded or cloned this and wants to use it, do **First run**. If they want to change the code, skip to **Working on the code**.

## First run: set it up for them

The person may never have used a terminal. Talk in plain English, one step at a time, and say what each step is for in a sentence. Ask before you install anything or change any app's settings. Never ask them to paste a key, password or calendar link into the chat.

### 1. Say what it is and what they need

In three or four sentences: what Daylevel does, that their plan stays on this computer, and that you'll set it up and then walk them through filling it in. Then list what they need:

- **Needed:** Node.js 22.13 or newer. Nothing else to install.
- **Optional, for talking to it:** an OpenAI API key with access to the Realtime API. It costs roughly 5 to 25 cents a minute of conversation on their OpenAI account. They can add it later.
- **Optional:** private calendar links (Google, Apple or Outlook) so their events show on the day. Also later.

### 2. Check Node

Run `node --version`. If it's missing or older than 22.13, tell them and offer the fix: the installer from https://nodejs.org (LTS), or `brew install node` on a Mac that has Homebrew. Install only if they say yes, then check again.

### 3. Start the planner

On a Mac, check where this folder is first. If it's in Downloads, Documents or Desktop, offer to move it to their home folder before anything else: programs in those folders can't start by themselves, and moving it later breaks the AI connection from step 4.

From this folder, start `node bin/daylevel.js` as a background process so it keeps running after your command finishes. It prints the address (usually http://127.0.0.1:4747) and opens their browser. If you can't run background processes, ask them to double-click **Start Daylevel.command** (Mac) or **Start Daylevel.bat** (Windows) instead.

Tell them:
- Their plan is saved in `~/.daylevel` (`node bin/daylevel.js where` prints it), outside this folder, so updating the app never touches it. It keeps a daily backup.
- `node bin/daylevel.js stop` stops it. Starting it again is the same command.
- After a restart it stays closed until someone starts it. Offer to have it start by itself at login (Mac and Windows). If they say yes, run `node bin/daylevel.js autostart on`. It adds one startup file; `autostart off` or Settings, Opening Daylevel removes it.
- `node bin/daylevel.js demo` opens a copy with made-up data if they want to look around first.

### 4. Connect their AI app

This lets their AI read the plan and suggest changes. It can't change anything until they press Accept in the planner. Show them the command, say what it does, and run it only if they agree. Use the full path to this folder and to `node` (`command -v node`, or `where node` on Windows):

- **Claude Code:** `claude mcp add --scope user daylevel -- <node> <this folder>/bin/daylevel.js mcp`. Or the plugin: `/plugin marketplace add <this folder>` then `/plugin install daylevel@daylevel`.
- **Codex:** `codex mcp add daylevel -- <node> <this folder>/bin/daylevel.js mcp`. This covers the Codex app too.
- **Another app that runs local MCP servers** (Claude desktop, others): command `<node>`, arguments `<this folder>/bin/daylevel.js` and `mcp`.
- **ChatGPT or Grok in the browser** can't reach their computer. In the planner they press *Ask your AI*, choose the chat option, copy the request into the chat and paste the answer back.

The planner shows the same commands, ready to copy, in Settings, Your AI.

A new connection usually loads in a new session. If the Daylevel tools (`get_started`, `read_planner`, `suggest_changes`) aren't available to you yet, tell them to start a new session and say "set up my Daylevel planner" (in Claude Code, `/daylevel:start`).

### 5. Walk them through setting up their plan

When the tools are available, call `get_started` and follow its script. You're their planning mentor: one question at a time, a short explanation before each part, examples when they're stuck, their words, never invented answers. Each part becomes a suggestion they accept in the planner. They can stop any time; Today shows how far they got and `get_started` picks up there. After the core parts, offer the rest of the year planner, page by page.

### 6. Tell them about the extras

- **Voice:** if they want to talk to it, they paste their OpenAI key in the planner, Settings, Voice (never into the chat), then press **Talk** on any screen. Every change shows as a card they keep or change. Daylevel keeps no recordings.
- **Calendars:** if you can read their calendar through your own connection, offer to copy it in with `save_calendar`. Otherwise they paste a private link in Settings, Calendars. Their links never leave their computer and are never shown to an AI.
- **Every day:** choose the level on Today in the morning; do the Sunday review each week. They can ask you to "plan my day, I'm running on rough" or "do my Sunday review with me".

## Working on the code

- Run: `node bin/daylevel.js`. Test: `npm test`.
- Use a throwaway data folder while developing: `DAYLEVEL_HOME=/tmp/some-folder`, and another port with `DAYLEVEL_PORT`.

### Where things are
- `shared/` pure rules used by both server and browser
- `src/` storage, calendar reading, web server, MCP server, voice calls (`voice.js`), starting at login (`autostart.js`), the setup mentor (`mentor.md`, `guide.js`)
- `web/` the interface (`voice.js` is the Talk panel)
- `skills/`, `.claude-plugin/`, `.mcp.json` the Claude plugin
- `docs/superpowers/` designs and plans for each feature

### Rules
- Never commit secrets, API keys, calendar links, database files or anyone's real plans. Sample data is invented.
- Never push, publish or make anything public without asking.
- AI apps and the voice may only write suggestions. Nothing they send changes the plan until the person accepts it. Hard-to-undo changes by voice need a tap.
- The OpenAI key stays in `voice.json` in the plan folder and never reaches the page, the export or an AI app.
- The server listens on 127.0.0.1 only. Keep the Host, Origin and content-type checks.
- Light background always. Number charts are line graphs, never bars. Weeks run Monday to Sunday. Money in US dollars.
- Plain English in the interface. No em dashes.
- Show evidence (test output, screenshots) before saying something is done.
