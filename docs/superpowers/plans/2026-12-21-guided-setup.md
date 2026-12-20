# Guided setup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a person's own AI interview them and fill the planner.
**Architecture:** Four new change types in `src/suggestions.js`; `src/guide.js` holds the mentor script and `setupProgress(store)`; a `get_started` MCP tool and a `setup` copy-paste prompt serve it; a `start` skill is the slash command.
**Tech Stack:** as the app.
**Spec:** docs/superpowers/specs/2026-12-21-guided-setup-design.md

## Global Constraints
- Nothing changes until the person accepts. Plain English. No personal data in the repo.

## Review Focus
1. A suggestion replacing all eight areas on a plan that already has scores keeps them under the new names by position.
2. A fifth number is refused at suggestion time, not on Accept.
3. `add_goal` with main true parks the current main goal and says so under "Also".
4. A new planner with a waiting suggestion is reachable without filling the welcome form.
5. `get_started` on a half-finished plan names the next part, not the first.

### Task 1: change types
- [ ] Tests in `test/guide.test.js`: each new type suggests, shows `_before`, accepts; update_settings with no difference refused; fifth measure refused; add_goal main parks the old goal with an Also line; update_year unknown page refused.
- [ ] Implement in `src/suggestions.js`, `src/store.js`; commit.
### Task 2: guide and tools
- [ ] Tests: `setupProgress` on empty, partial and demo plans; `get_started` lists stages and next; chat prompt `setup` includes the script and change format.
- [ ] Implement `src/guide.js`, `src/mcp.js`, `src/prompts.js`, `src/server.js`; commit.
### Task 3: app and packaging
- [ ] Screen tests: Suggestions draws the new types with names; first run with a waiting suggestion shows the app.
- [ ] Implement `web/views/suggestions.js`, `web/app.js`, `web/views/welcome.js`, `web/views/settings.js`, `skills/start/SKILL.md`, README; real run with Claude Code and Codex; rebuild zip; commit.
