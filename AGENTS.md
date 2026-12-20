# Daylevel: notes for coding agents

A planner that runs on the user's own computer. Plain Node (22.13 or newer), no npm dependencies, no build step.

- Run: `node bin/daylevel.js`
- Test: `npm test`
- Use a throwaway data folder while developing: `DAYLEVEL_HOME=/tmp/some-folder`

## Where things are
- `shared/` pure rules used by both server and browser
- `src/` storage, calendar reading, web server, MCP server
- `web/` the interface
- `skills/`, `.claude-plugin/`, `.mcp.json` the Claude plugin

## Rules
- Never commit secrets, calendar links, database files or anyone's real plans. Sample data is invented.
- Never push, publish or make anything public without asking.
- AI apps may only write suggestions. Nothing they send changes the plan until the user accepts it.
- The server listens on 127.0.0.1 only. Keep the Host, Origin and content-type checks.
- Light background always. Number charts are line graphs, never bars.
- Plain English in the interface. No em dashes.
- Show evidence (test output, screenshots) before saying something is done.
