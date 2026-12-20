# Guided setup through your own AI: design

**Status:** approved 21 December 2026. Step 1 of 2; the in-app voice mentor is step 2.

## Why
Most people won't know the method behind the planner or what each part is for. Their own AI app can interview them like a mentor, explain each part, and fill the planner from their answers, so they finish with a real plan instead of empty boxes.

## Goals
- Install from GitHub or the zip. Claude Code: plugin. Codex: one command. ChatGPT or Grok: a copy-and-paste interview.
- A start place: `/daylevel:start` in Claude Code, or "set up my planner" in any connected app. A `get_started` tool gives the AI the mentor's script and which parts are already done, so a new chat picks up where the last one stopped.
- The mentor explains each part in two sentences, asks one question at a time, gives examples when someone is stuck, says back what it understood, then saves.
- Order: about you; areas and numbers; last year on a page; three years on; goal map; pick one goal head to head in the chat; that goal's finish, why, floor, target, stretch, first two minutes; 13 weeks; habits at four levels; the first week; optionally a private calendar link.
- Saving goes through Suggestions, one suggestion per part, accepted in the app. New change types: `update_settings`, `add_measure`, `update_year`, and `add_goal` (a main goal with its steps in one change, since a new goal's id isn't known in advance).
- A brand-new planner with suggestions waiting opens straight into the app instead of the welcome form. Accepting settings with a name counts as set up.

## Non-goals
Voice (step 2). The AI writing without the person accepting. Calendar links through the AI (they stay out of its reach; the person pastes them in Settings).

## Approaches
Direct writes during setup (faster, breaks the promise that nothing changes without you); one suggestion at the end (a wall to read); a suggestion per part (chosen: the plan fills up in front of them, which doubles as the tour).
