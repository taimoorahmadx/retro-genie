# RetroGenie

> Make a retro game by talking to a genie, then share it like a cartridge.

RetroGenie is a mobile-first web app (an installable PWA) for making tiny Game Boy-inspired games. Pick a starter game, say or type a wish to the genie, and play the result right away. Save it as a cartridge, send the link to a friend, and they can play it, remix it, or battle you over a virtual Link Cable. You can also turn a selfie into a four-shade pixel sprite and drop it into your game.

The genie never writes code. Every game is data built from blocks the console understands, and the genie edits that data through validated, all-or-nothing changes. Generated games can't break, and when a wish is out of reach, the genie says so and offers the closest thing it can make.

Built for the **Kiroween Hackathon 2026** (category: Resurrection).

## Status
Planning and context setup. No application code yet.

## Repository layout
| Path | What lives there |
|---|---|
| `.kiro/` | Kiro steering, specs, hooks, custom agents, MCP settings |
| `apps/web/` | the PWA |
| `apps/api/` | serverless routes and the Link Cable relay |
| `packages/` | console runtime, schema, engines, cartridge format, genie, camera, Link Cable |
| `templates/` | starter games as JSON recipes |
| `assets/` | original art and sound data |
| `tools/retrogenie-mcp/` | custom MCP server so Kiro can validate, boot, and see cartridges |
| `docs/` | decision register and Kiro usage evidence |
| `ideation/` | the original idea and hackathon notes |

## How we use Kiro
See [`docs/kiro/`](docs/kiro/README.md): the build log, the write-up draft, property-test catches, and experiments.

## License
[MIT](LICENSE)
