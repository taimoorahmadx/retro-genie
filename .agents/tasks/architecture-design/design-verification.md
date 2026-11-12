# Design verification (author pass 1, 2026-11-12)

No `design-verdict-run2.json` existed, so this was the from-scratch pass.

## Files changed
- `docs/architecture.md` (new): 24 sections, 16 Mermaid diagrams.
- `docs/decisions.md`: appended D-21 to D-38 to the Open table (18 rows: 15 proposed, 3 open: D-30, D-34, D-35). Existing rows untouched.
- `git status --short`: ` M docs/decisions.md`, `?? docs/architecture.md`, `?? .agents/tasks/`. Nothing else.

## Render check
Command, run from `/tmp/rg-mermaid/design-author-1/` with `arch.md` copied from `docs/architecture.md`:

    PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome timeout 180 npx -y @mermaid-js/mermaid-cli -p /tmp/rg-mermaid/puppeteer.json -i arch.md -o out.md > mmdc-log.txt 2>&1; echo "exit=$?" >> mmdc-log.txt

Result (`mmdc-log.txt`): "Found 16 mermaid charts in Markdown input", 16 check marks (out-1.svg to out-16.svg), `exit=0`.
- `mmdc --version`: 12.2.0 (`ver-log.txt`, exit=0).
- `grep -c '^```mermaid' docs/architecture.md` = 16, equal to the chart count.
- No SVG contains "syntax error" or "parse error".
- Not done: visual inspection of SVGs for clipped labels. The file-read tool does not display SVG. The reviewer should open a few (for example out-2, out-4, out-6) in a browser.

## Static checks
- Em and en dashes (U+2014, U+2013) in `docs/architecture.md`: 0.
- Every Mermaid fence has the replacement attestation comment on the line before it: 16 of 16. The skill's original text (`arrows are -->`): 0 occurrences.
- Every `(proposed ...)` marker cites a D-ID: no marker without one.
- Every D-ID cited in the doc (D-01 to D-38) exists in `decisions.md`.
- Non-ASCII characters in the doc: only `×` in prose (matching steering). None inside diagrams.

## Diagrams (section: type)
1. 3 System context: flowchart LR (`ctx`)
2. 4 Application Architecture: flowchart TD (`app`)
3. 5 Package dependencies: flowchart TD (`dep`); 9 solid package edges exactly as tech-conventions.md
4. 6 Component Relationships: flowchart LR (`c`)
5. 7 One frame: flowchart LR (`frm`)
6. 8 Recipe data model: erDiagram
7. 9 One edit path: flowchart TD (`edt`)
8. 10 Genie wish sequence: sequenceDiagram
9. 11 Cartridge encode and decode: flowchart TD (`cod`)
10. 11 Share and remix sequence: sequenceDiagram
11. 12 Camera pipeline: flowchart LR (`cam`)
12. 13 Link Cable battle sequence: sequenceDiagram
13. 13 Link session state machine: stateDiagram-v2
14. 14 Screens and navigation: flowchart TD (`nav`)
15. 16 Trust boundaries: flowchart LR (`tb`)
16. 18 Kiro dev-time loop: flowchart LR (`kiro`)

## Sources fetched
Cloudflare docs pages were fetched with curl into `/tmp/rg-docs/` and cited inline: KV FAQ, How KV works (confirms negative lookups are cached), KV limits and pricing, KV read API (cacheTtl default 60 s, minimum 30 s), Workers limits and pricing, Workers static assets, Migrate from Pages, Version skew, DO WebSockets (Hibernation API), DO alarms, DO limits and pricing, Rate Limiting binding (approximate, per location; strict limits need a DO), Web standards (deflate-raw streams), Secrets, Workers AI JSON mode, static asset headers.

Not verified (marked "verify" in the doc): iOS Safari and Android Chrome facts (speech, vibration, wake lock and camera in installed PWAs, storage eviction, deflate-raw stream support), whether CSP `'self'` covers same-host `wss:` in Safari, and chat apps cutting long links.
