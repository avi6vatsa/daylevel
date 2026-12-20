# Daylevel: design

**Status:** approved 20 December 2026. "Daylevel" is a working name.

## Why
Planners and trackers go unused when they only store what you type. This one should be worth opening every morning because it does something: it shapes the day to the energy you have, and your own AI can do the planning legwork.

## Goals
- A light, colourful, tactile web app that runs on the user's computer and keeps their data there.
- The whole loop works: choose one goal, break it into 13 weeks, plan each day, review on Sunday.
- The user's own AI can read the plan and suggest changes. The user accepts or rejects each one.
- Anyone can download it and start it without installing anything except Node.

## Not in this version
Accounts, hosting, phone sync, two-way calendar sync, the year planner and the worksheets.

## What would make it a failure
- A dashboard you look at and don't use.
- Logging that takes more than a minute a day.
- An AI changing the plan without the user seeing it.
- Anyone's real plan, calendar link or data ending up in the repo or zip.

## Approaches
1. **Local app (chosen).** Private, free to run, and AI apps on the same computer can reach it. Not on your phone.
2. Hosted website. Any device, but somebody has to run logins and hold strangers' private plans.
3. Single static page. Simplest, but AI apps can't reach it and the browser can lose the data.

Calendar: **read only (chosen)** through a private calendar link, with planned blocks exported as a file. Two-way sync needs a Google setup per person.

## How it behaves
**Today.** Choose Full, Steady, Rough or Empty.
- Full shows everything. Steady sets aside what's marked "if there's room".
- Rough keeps the one thing, health, a person and anything that has to happen today, in their smaller sizes.
- Empty keeps the first two minutes of the one thing, and what has to happen today.
- Nothing is deleted. Set-aside tasks sit in a tray and can be brought back or moved to tomorrow.
- Calendar events always stay. Drag tasks onto the day, move them, stretch them.
- Press and hold to finish a habit. Each habit has a version for each level. The level is recorded with it.
- A short evening close: hardest, best, looking forward to.

**Goals.** Collect ideas, then pairs go head to head until one is left. The rest are parked with a date to look again. The winner gets a clear finish, floor, target, stretch and a first two minutes, then steps spread over 13 weeks that can be dragged between weeks.

**Sunday.** Five short steps: the week as it happened, what worked and didn't, score eight areas, up to four numbers, plan next week. Finishing creates next week's tasks.

**AI.** Claude, Codex and other apps that can run a local MCP server connect directly. For chat apps that can't, copy a prompt and paste the answer back. Both produce suggestions, never direct changes. A suggestion about something that has changed since is refused, not applied.

## Rules
- Data lives in `~/.daylevel`, outside the app folder. A backup is made each day the app starts; the last 14 are kept.
- Calendar links are secrets: never shown in full after saving, never given to an AI.
- Calendar text is other people's words. It's shown as text, and AI tools are told to treat it as information only.
- Missing numbers read "Not logged", never zero. Number charts are line graphs.
- Wording, names and design are original.

## Left to the builder
Layout, motion, module boundaries, sample data.
