# Daylevel

A planner for the day you're actually having.

Each morning you say how much is in the tank: full, steady, rough or empty. The day shrinks or grows to match. Nothing gets lost, it just waits. Behind that sits one goal at a time, split across 13 weeks, and a short review on Sundays.

Your own AI (Claude, Codex, ChatGPT, Grok) can plan with you. It suggests. Nothing changes until you accept.

It runs on your computer and keeps your plan there. No account, no cloud, no tracking.

## Start it

**The easy way: let your AI set it up.** Get the folder (download the zip and unpack it, or `git clone` this repo), open it in Claude Code, Codex or another coding AI, and say *"set this up for me"*. It reads `AGENTS.md`, checks what you need, starts the planner, connects itself, and then walks you through filling in your plan one question at a time.

**Or do it yourself.** You need [Node.js](https://nodejs.org) 22.13 or newer. There is nothing else to install.

1. Download the zip and unpack it.
2. Open **Start Daylevel.command** on a Mac, or **Start Daylevel.bat** on Windows. If a Mac blocks the file, use the command below instead.
3. Your browser opens on Today.

Or in a terminal, from the folder:

```bash
node bin/daylevel.js
```

To look around first with made-up data:

```bash
node bin/daylevel.js demo
```

## What's in it

- **Today.** Choose a level and the plan reshapes. Drag tasks onto the day beside your calendar events, stretch them, or press the clock to find a gap. Press and hold to finish a habit. Every task and habit can have a smaller version for rough days.
- **Goals.** Write down everything you want. Pairs go head to head until one is left. Work back from the finish line and drag the steps across 13 weeks.
- **Year.** Look back at last year, decide who you want to be, map what you want in each area, and give each quarter one goal. Money, people, trips, rest and a bingo card of small adventures. Anything on the goal map can go to Goals as an idea.
- **Sunday.** Five short steps: look, say, score, count, plan. On the last Sunday of a month there's a sixth: look back at the month and plan the next. Closing the week fills in the next one.
- **Suggestions.** Everything your AI proposes, with a tick box for each change.

## Connect your AI

**Claude Code, as a plugin.** Type these in Claude Code, with the real path to the folder:

```
/plugin marketplace add /path/to/daylevel
/plugin install daylevel@daylevel
```

**Codex, or Claude Code without the plugin.** Open Settings, Your AI. The right command for your computer is there to copy.

**Any app that can run a local MCP server.** Command `node`, arguments `/path/to/daylevel/bin/daylevel.js` and `mcp`.

**ChatGPT or Grok in the browser.** They can't reach your computer. Press *Ask your AI*, choose the chat option, copy the request and paste the answer back. It becomes a suggestion like any other.

## Set it up with your AI

Most people have never planned like this, so your AI can walk you through it. It acts as a mentor: it explains each part, asks you one question at a time, and fills in your plan as you answer. You accept each part in the app, so nothing goes in without you seeing it.

- **Claude Code:** type `/daylevel:start`.
- **Codex, or another connected app:** say "set up my Daylevel planner".
- **ChatGPT or Grok:** press *Ask your AI*, choose *Set up my planner* and the chat option, then copy the request into the chat. After each part it gives you a block to paste back.

It goes through: about you, your areas of life and the numbers you track, last year on a page, three years on, the goal map, picking one goal head to head, shaping that goal, its 13 weeks, habits at four levels, and your first week. You can stop any time and pick up where you left off. Until it's finished, Today shows how far you got.

Then say things like "plan my day, I'm running on empty" or "help me with my Sunday review".

## Talk to it

Press **Talk** on any screen (or *Set it up by voice* on the first screen) and talk to your planner. It can give you a tour and point at each part, read you your day, walk you through setup, and do the whole Sunday review with you while it fills things in. You can type instead of talking at any time.

- It needs your own OpenAI API key, with access to the Realtime API. Paste it in Settings, Voice. It costs roughly 5 to 25 cents a minute of conversation on your OpenAI account, more the longer a call runs.
- Every change shows as a card in the panel. Say "keep it" or tap Keep to save it, or tap Change. Cards you don't keep are put away when the call ends.
- Closing the week, removing a task, step or area, clearing something you wrote, setting a new main goal, and finishing or parking a goal need a tap, not just your voice. A spoken "keep it" only counts once you've said something after the card appeared.
- Your voice, and the parts of your plan it reads, go to OpenAI under your account with them. Daylevel keeps no recordings or transcripts. Calls end when you press End, say goodbye, go quiet for a few minutes, or reach 30 minutes.
- The key is kept in `voice.json` in your plan folder, readable only by you. It is never put in your plan or its download, and never sent to your AI app.

## Show your calendar

Settings, Calendars. Paste the private link from Google, Apple or Outlook, or choose a calendar file. Links update about every 15 minutes while Daylevel is running. It only reads your calendar. To take your planned blocks the other way, export them as a file.

## Your data

- Everything is in `~/.daylevel`, outside this folder, so you can replace the app without losing your plan. A backup is made on each day it runs, and the last 14 are kept.
- To go back to a backup, stop Daylevel and close any AI app connected to it. `node bin/daylevel.js restore` lists the days, and `node bin/daylevel.js restore 2027-01-31` goes back to one. The plan you had until then is kept beside it.
- Your AI can start Daylevel in the background when you ask it to open the planner. `node bin/daylevel.js stop` stops it.
- The page only answers your own computer. Other websites are refused.
- Calendar links are never shown again in full, never included in the export, and never given to an AI. The same goes for your OpenAI key.
- An AI you connect reads the plan you ask it about, and its company handles that under your settings with them.

## Not in it yet

Phone app, sync between computers, two-way calendar sync, a vision board with pictures, and the printable worksheets.

## For developers

No dependencies and no build step. `npm test` runs the tests. `scripts/package.sh` makes the zip.

Code is under the MIT licence. The fonts, Bricolage Grotesque and Instrument Sans, are under the SIL Open Font License; see `web/fonts`.
