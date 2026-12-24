# html

Create reports, slide decks, and interactive implementation plans as single HTML files.

```
/html:report 결제 파이프라인 인수인계 문서
/html:slidedeck 쿠버네티스 네트워크 정책 교육자료
/html:plan 메시지 작성 화면에 예약 전송 기능 추가
/html:plan Terraform으로 배치용 프라이빗 서브넷 추가
```

| Skill | What it makes |
|---|---|
| `report` | One-page report read top to bottom: sticky table of contents, tables, callouts, code, tabs and mermaid diagrams. Light/dark, print-to-PDF. |
| `slidedeck` | Slide deck with flexible layouts, display typography, automatic motion, keyboard navigation, TOC, document mode, terminal demos and SVG diagrams. Prints to 16:9 PDF. |
| `plan` | Interactive implementation plan in English and Korean with diagrams, code, comments and optional decisions. |

The `report` and `slidedeck` files carry `<meta name="generator">` plus a template version meta
so they can be found and migrated later.

## Present a slide deck

By default, compose each slide around its main idea. Use `.slide.ed` with a
`.sheet` for a large headline, an asymmetric split, a full-width chart or a
custom illustration. A turning point can use `.ed.dark`. Keep reference tables
and procedures aligned with the standard `.slide` components. Both layouts
share the same controls, document view and print behavior.

Slides animate on entry. Use the built-in effects for flows, charts, counters and
object movement. For a custom animation, scope CSS to the slide and use the
`customMotion(slide, signal)` hook for any JavaScript. See the
[slide guide](skills/slidedeck/SKILL.md) for examples. Document mode, printing
and reduced motion show the final state of automatic effects.

## Review an implementation plan

Use `/html:plan` or explicitly request an HTML implementation plan, RFC or design.
Each page opens in **Simplified Technical English**. Select **한국어** to read the
same plan in **Simplified Technical Korean**. The switch keeps the current
answers, comments and edits. Code, identifiers and quotations stay in the original language.

Use **Respond → Copy response** to share feedback in chat. If the plan has no
decisions, the button starts as **Comment**. Copy feedback before you replace a
plan. A new revision starts a separate review in the browser.

Run either example from the plugin directory. Node.js checks the source and
inlines the runtime without npm packages.

```sh
node skills/plan/runtime/pack.mjs skills/plan/examples/scheduled-send.html -o /tmp/plan.html
node skills/plan/runtime/pack.mjs skills/plan/examples/terraform-network.html -o /tmp/network.html
```

The scheduled send example has four decisions and a fictional codebase, so the
packer warns about missing excerpts. The Terraform example has no open decisions.
It shows the network, resource dependencies, expected changes and rollback.
For a real plan, pass `--root <checkout>` to include code excerpts. See the
[authoring guide](skills/plan/references/blocks.md#bilingual-text) for the markup.
Packed pages include `generator`, `html-plan-version` and `html-plan-revision` metadata.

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
├── skills/plan/examples/terraform-network.html
├── skills/plan/runtime/              # htmlplan.css, htmlplan.js, pack.mjs
└── .claude-plugin/plugin.json        # symlink to ../plugin.json
```

Canonical copy lives at `~/.agents/plugins/html/`; client symlinks are managed
by the templates under `private_dot_<client>/` in the chezmoi source.
