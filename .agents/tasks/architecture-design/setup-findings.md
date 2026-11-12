# Setup findings: architecture-design

Date: 2026-11-12. Setup step for the design-only docs task. Nothing was committed.

## Render check tooling

- Tool: @mermaid-js/mermaid-cli 12.2.0 (from `npx -y @mermaid-js/mermaid-cli --version`, run from /tmp/rg-mermaid).
- Working command, run from /tmp/rg-mermaid:

```
PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome npx -y @mermaid-js/mermaid-cli -p /tmp/rg-mermaid/puppeteer.json -i <file>.md -o out.md
```

- /tmp/rg-mermaid/puppeteer.json contains `{"args":["--no-sandbox"]}`.
- Sample result: sample.md (one `flowchart LR` fence) rendered to out-1.svg, and out.md replaced the fence with `![diagram](./out-1.svg)`.
- A deliberately broken flowchart makes mermaid-cli exit 1 with a parse error (mmdc-bad.txt), so a failed block cannot pass silently.

## Attestation comment verification

Result: **confirmed**. The skill's comment leaks visible text on GitHub.

- Method: GitHub's own renderer, `gh api markdown -f mode=gfm -f text="$(cat attest.md)"` (gh is now logged in as the repo owner). Input: /tmp/rg-mermaid/attest.md. Output: /tmp/rg-mermaid/gh-attest.html.
- Skill comment: the `-->` after `arrows are ` closes the HTML comment. GitHub outputs this as visible text above the diagram:
  `|"label"|, all subgraphs closed by end, ids unique -->`
- Replacement comment: produced no visible text. GitHub dropped the comment completely.
- A local check agrees. marked output parsed in Chrome (attest-dom.html) shows the first comment ending at `arrows are -->`, with the remainder as text.

Use this comment before every mermaid fence:

```
<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```

## What could not run, and caveats

- The tool shell often returned exit code -1 with no output, even when the command had worked. Results were read back from files, not from the console. Later steps should send command output to files the same way.
- Some files in /tmp/rg-mermaid (attest.md, attest.html, attest-dom.html, chrome-profile, mmdc-good.txt, mmdc-bad.txt, broken.md) were made during this step while the shell showed no output. I read them and they are consistent, but I did not see them being created. The GitHub API result above is the authoritative evidence.
- Before re-authentication, `gh` reported an invalid token. The user logged in again with HTTPS as the git protocol.
