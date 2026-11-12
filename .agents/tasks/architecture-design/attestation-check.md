# Attestation comment check (2026-11-12)

Question: does the comment that the `architecture-diagram` skill requires before every Mermaid fence leak visible text on GitHub?

Skill text (required "exact"):

    <!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->

## Method
1. Wrote a test page with the skill's comment and a replacement comment, each followed by a Mermaid block (`/tmp/rg-mermaid/attest.md`).
2. Rendered it with markdown-it 14 (CommonMark HTML-block rules, the same rules GitHub's cmark-gfm follows): `npx -y markdown-it@14 attest.md > attest.html`.
3. Parsed the HTML in headless Chrome 156: `google-chrome --headless=new --dump-dom file:///tmp/rg-mermaid/attest.html`.

GitHub's own renderer was not used: `gh` is installed but its stored token is invalid.

## Result: confirmed
Chrome ends the skill's comment at the first `-->` (after "arrows are"). The rest of the line becomes a visible text node:

    <!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique --&gt;

So a reader would see `|"label"|, all subgraphs closed by end, ids unique -->` above every diagram.

The replacement stays one comment and shows nothing:

    <!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->

## Render check used for the docs
Verified working in this environment:

    cd /tmp/rg-mermaid && PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome timeout 180 npx -y @mermaid-js/mermaid-cli -p /tmp/rg-mermaid/puppeteer.json -i <file>.md -o <name>-out.md > <name>-log.txt 2>&1; echo "exit=$?" >> <name>-log.txt

- `/tmp/rg-mermaid/puppeteer.json` contains `{"args":["--no-sandbox"]}`.
- Without `PUPPETEER_EXECUTABLE_PATH`, mmdc fails: puppeteer looks for chrome-headless-shell 157, which is not installed.
- A good file logs one check mark per chart and `exit=0`. A broken test diagram logged `Error: Parse error on line 6` and `exit=1`, so the check does catch syntax errors.
