# Experiment: Kiro Powers format and local-path install

Spec dev-kit, task 5.1. Date: 2026-11-29. Surface: `kiro.dev/docs/powers` + Kiro IDE Powers panel (`+ Add Custom Power -> Import power from a folder`).

## Findings

1. **`plugin.json` key names (Agent Plugins format, recommended by `kiro.dev/docs/powers`):**
   - `$schema`: `"https://agent-plugins.org/schemas/1.0.0/plugin.schema.json"`
   - `name`: string (e.g. `"retrogenie-dev-kit"`)
   - `version`: string (e.g. `"1.0.0"`)
   - `description`: string
   - `author`: `{ "name": "..." }`
   - `keywords`: `string[]` (activation keywords)
   - `skills/`: directory of `<skill-name>/SKILL.md` folders
   - `mcp.json`: sibling file with `{ "mcpServers": { ... } }`

2. **Copy vs. reference on local-path install:**
   - **Copies.** Importing `/tmp/test-power` via **Add Custom Power → Import power from a folder** created `~/.kiro/powers/installed/test-power/` containing regular file copies of `plugin.json` and `mcp.json` (not symlinks), and recorded `{ "name": "test-power", "registryId": "user-added" }` in `~/.kiro/powers/installed.json`.

3. **Working directory & duplicate-server behavior:**
   - The dummy `node -e` probe in `mcp.json` did not register tools in Kiro's catalogue (`plugin::test-power::` had no member IDs). Working directory (`cwd`) and whether a Power MCP server conflicts with `.kiro/settings/mcp.json` will be confirmed with the real `retrogenie-dev-kit` Power in task 5.3.

