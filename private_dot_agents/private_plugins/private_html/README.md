# html

Create reports, slide decks, and interactive implementation plans as single HTML files.

```
/html:report 결제 파이프라인 인수인계 문서
/html:slidedeck 쿠버네티스 네트워크 정책 교육자료
/html:plan 메시지 작성 화면에 예약 전송 기능 추가
```

| Skill | What it makes |
|---|---|
| `report` | One-page report read top to bottom: sticky table of contents, tables, callouts, code, tabs and mermaid diagrams. Light/dark, print-to-PDF. |
| `slidedeck` | Slide deck for presenting: keyboard navigation, TOC overlay, document mode, fragments, terminal demo, SVG diagrams. 16:9 print-to-PDF. |
| `plan` | Interactive implementation plan with mockups, code, and decisions. Reviewers can select options, add comments, and copy a single response. |

The `report` and `slidedeck` skills use fixed templates with customizable content
and accent colors. Their files carry `<meta name="generator">` plus a template version meta
so they can be found and migrated later.

The `plan` skill uses Node.js to check the page and inline its CSS and JavaScript.
It needs no npm packages. Try the bundled example from the plugin directory.

```sh
node skills/plan/runtime/pack.mjs skills/plan/examples/scheduled-send.html -o /tmp/plan.html
```

The example references a fictional codebase, so the packer warns about missing
source files. For a real plan, pass `--root <checkout>` to include code excerpts.

Adapted from Thariq Shihipar's [html-plan](https://github.com/anthropics/claude-plugins-community/tree/0e5d6c4c598f7e2d8d8086874e07964b1c49fde8/html-plan/skills/html-plan)
([MIT](skills/plan/LICENSE)). The command is `/html:plan` in this plugin.

## Layout

```
html/
├── plugin.json                       # shared Agent Plugins manifest; read directly by Codex
├── skills/report/SKILL.md            # shared instructions
├── skills/report/templates/report.html
├── skills/slidedeck/SKILL.md
├── skills/slidedeck/templates/deck.html
├── skills/plan/SKILL.md
├── skills/plan/LICENSE
├── skills/plan/references/blocks.md
├── skills/plan/examples/scheduled-send.html
├── skills/plan/runtime/              # htmlplan.css, htmlplan.js, pack.mjs
└── .claude-plugin/plugin.json        # symlink to ../plugin.json
```

Canonical copy lives at `~/.agents/plugins/html/`; client symlinks are managed
by the templates under `private_dot_<client>/` in the chezmoi source.
