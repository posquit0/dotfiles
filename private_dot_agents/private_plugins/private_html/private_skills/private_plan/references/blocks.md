# Blocks

For inline code, schemas, drafts and diagram definitions, put **`<script type="text/plain">…</script>` first inside the block**. This protects angle brackets and generics. Mockups use `<template>`. Write prose and form controls as ordinary HTML.

One convention runs through the line-based blocks: start a line with **`+`** for added or proposed, **`-`** for removed, **`~`** for changed.

Everything the reader can see is a comment target: claims, code lines, call rows, arrows, `data-ref` elements in mockups, quotes, notes, list items. You write nothing for that.

## Bilingual text

Write one tree in Simplified Technical English and Simplified Technical Korean. The runtime adds a language switch when it finds `h1[data-ko]`. Every load starts in English. Use `<html lang="en">` and keep English in the markup.

```html
<title data-ko="예약 발송 계획">Scheduled Send Plan</title>
<h1 data-ko="PostBox 메시지 예약 발송">Scheduling Sent Messages in PostBox</h1>
<p data-ko="워커가 발송 시각을 확인합니다.">The worker reads the send time.</p>
<li><code>sendMessage()</code><span data-ko=" 함수는 그대로 유지합니다."> stays the same.</span></li>
<doc-pin line="9" title="Existing route table" data-ko-title="기존 라우팅 테이블"></doc-pin>
```

- Put `data-ko` only on elements that contain plain text. Wrap each text fragment in a `span` if its parent also contains markup or controls. Keep the same inputs in both languages.
- Pair `title`, `caption` or `label` on custom elements with `data-ko-title`, `data-ko-caption` or `data-ko-label` for translated prose. Keep source quotes, UI literals, code, file paths, IDs, field names and values intact.
- For diagram text, add one JSON object with `id="plan-terms"` before `<body>`. Match each complete English display string exactly, including punctuation. Keep labels short in both languages so they fit the same diagram. Translate labels, notes and state descriptions only. Keep identifiers and connections in the diagram source unchanged.

```html
<script type="application/json" id="plan-terms">
{
  "Batch subnet": "배치 서브넷",
  "Route table": "라우팅 테이블",
  "Back in Drafts.": "메시지를 임시보관함으로 되돌렸습니다."
}
</script>
```

The snippets below focus on individual blocks. Use the [product](../examples/scheduled-send.html) and [Terraform](../examples/terraform-network.html) examples for complete bilingual pages.

## `doc-plan` and `doc-claim`

| Attribute | On | Does |
|---|---|---|
| `open="0…3"` or `open="needs"` | `doc-plan` | how far the tree starts open. Default `0`: every claim closed, so the page starts as the list of level-1 claims. Leave it at the default. `needs` opens only the paths to decisions |
| `aux="shared"` / `aux="scope"` | `doc-claim` | the two unnumbered last branches |
| `at="path:line"` | level-3 `doc-claim` | a tap on the call row with the same `@ path:line` opens this claim. With no `<p>`, the file name becomes the claim |
| `id` | `doc-claim` | for links: `<a href="#id">`. A link into a closed claim opens the way to it |

The first child of a claim is a `<p>` with the claim; `<code>` and `<b>` are fine inside it. Then one exhibit. Then, if needed, a `doc-ask` or a `doc-note`. Then child claims.

The reader gets: numbered claims; a tap on a claim opens it and every claim under it; a count of decisions on every closed parent; parents that stay pinned while scrolling; a comment button on every claim.

## `doc-changes` — the size of the proposed change

```html
<doc-changes new="5" changed="4" deleted="1"></doc-changes>
```

Put it in the `<header>`, after the `h1`. It shows “Proposed · 10 files · +5 new · ~4 changed · −1 deleted”, like a diff stat. Count files only. Leave out an attribute that is zero. Do not write the number of decisions here; the page counts them.

## `doc-mock` — real HTML in a frame, scaled to fit

```html
<doc-mock frame="none" w="440"><template>
<div class="ui">
  <div class="ft"><span class="btn pri">Send</span><span class="btn" data-ref="later">Send later ▾</span></div>
</div></template>
  <doc-pin ref="later" title="New button">Send is unchanged.</doc-pin>
</doc-mock>

<doc-mock frame="terminal" title="postbox" w="470"><template><span class="dim">></span> postbox send --at "mon 8:00"
<span class="g">✓</span> Scheduled for <b>Mon 8:00</b></template></doc-mock>
```

- `frame="none|browser|phone|desktop|terminal"`. `w` is the width you design at. The mock renders at that width in a shadow root and scales down to the column. `h` clips the height. `url` and `title` fill the chrome. `label` sits above, `caption` below.
- **Draw the smallest region that makes the point**: one card, one menu, one row, at `w` ≤ 480 with `frame="none"`. It then stays readable on a phone. A full window is an overview only; add `thumbnail` to say you mean it.
- Write real markup with inline styles or a `<style>` in the template. Several mocks of one app share CSS through one page-level `<style data-mock-shared>…</style>`.
- The terminal frame is a dark mono surface with helpers: `<b>`, `.dim .g .r .y .b .m .o .inv .box`. Keep it to `w` ≤ 480, about 55 columns.
- `data-ref="name"` makes an element a comment target. `<doc-pin ref="name" title="…">` puts a numbered pin on its corner (`anchor="tr|tl|br|bl|r|l|c"`, `offset="dx,dy"`). `at="x%,y%"` places a pin with no element. A pin is a description only: the reader taps the number and reads the title and one sentence. Keep it to what the reader must notice. The reader comments on the mockup, not on a pin. The `title` is the point, in a few words; the body is optional. Give two pins on neighbours different anchors.
- **A behaviour whose output is text** (a CLI, a log, a generated file) is a `frame="terminal"` mock, or a `doc-code` of the output.
- `doc-shot src="before.png"` is the same for a screenshot. Use screenshots for UI that exists and mocks for UI that does not.

## `doc-machine` — a lifecycle, with the screen for each state

```html
<doc-machine name="msg" caption="Dashed green is proposed.">
<script type="text/plain">
machine msg initial scheduled
state scheduled   # Saved. Waiting for its time.
state sending     # The worker holds it.
state sent      final   # Moved to Sent.
state failed      # Kept, with the error.
state cancelled final   # Back in Drafts.

| scheduled | sending | sent |
| cancelled | failed  | .    |

scheduled -due->    sending   : at send_at
sending   -ok->     sent      : 250
sending   -fail->   failed    : error
scheduled -cancel-> cancelled : Cancel
failed    -cancel-> cancelled : Cancel
+ failed  -retry->  sending   : retry ×3
</script>
  <div data-state="scheduled"><doc-mock …>…</doc-mock></div>     <!-- the screen while in that state -->
  <div data-state="failed"><doc-mock …>…</doc-mock></div>
</doc-machine>
```

- `state id [final]  # one short sentence`. `from -event-> to : label`. An arrow shows its label, or the event name if it has none, so keep labels to a key, a code or two words.
- **The `| a | b | . |` rows place the states**, like ASCII art. Put the main path on the top row and the ways out below it. Without a grid the layout is automatic and labels overlap once arrows cross.
- The reader sees the diagram, one line about the current state, and that state's screen. A tap on a state moves there. Arrows out of it light up.
- `+` and `-` work on arrows only. Use `+` for an arrow that hangs on a decision. If the whole machine is new, mark nothing.
- Pack refuses states that cannot be reached and dead ends that are not `final`. Keep it to 8 states.
- The state is published like an answer: `<div data-if="msg=failed">…</div>` shows only in that state.

## `doc-calls` — what changes, as call trees

```html
<doc-calls title="Scheduling" caption="Tap the second call to open its code.">
<script type="text/plain">
~ <Composer/>                                  @ web/src/composer/Composer.tsx:41
+   <**SendLaterMenu**/>                       @ web/src/composer/SendLaterMenu.tsx:12
+     POST /api/scheduled                      @ web/src/api/scheduled.ts:9
-   legacyQueue(message)                       @ web/src/composer/queue.ts:30   -- no longer used
?   trackScheduled()                           @ web/src/metrics.ts:14          -- proposed; strike it if not wanted
    saveDraft()                                @ web/src/drafts.ts:22
</script>
</doc-calls>
```

- One call per line. Column 0 is the mark: `+` new call, `-` removed, `~` changed entrypoint, `?` proposed (drawn dashed), a space for context. An entrypoint's text starts at column 2, marked or not. Each level adds 2 spaces.
- `**bold**` marks a **new symbol**. A `+` row without bold is a new call to something that exists.
- End a line with `@ path:line` and, if needed, `-- one clause`. A blank line starts a new entrypoint.
- A tap on a row opens the code there. Pack embeds ±6 lines when it can find the file (`--root <repo>`, `ref="<sha>"`), so always write `@ path:line`. Files that do not exist yet open nothing. For a new function in a file that exists, cite the line it goes after. Either way, give the important one a level-3 claim with a sketch; a tap then opens that claim as well.
- The reader can **strike** or comment on any marked row: the two buttons show on hover, or after a tap. A struck row takes its subtree with it, and the response lists it. `files` adds a pane of files touched. `<template for="symbol">…</template>` hangs any block off a row.
- Keep one tree under about 15 rows in a plan.

## `doc-schema` — a data shape, as text in its own language

```html
<doc-schema id="table" lang="sql" diff title="scheduled_messages" caption="Green is proposed. Red goes away.">
<script type="text/plain">
 CREATE TABLE scheduled_messages (
   id       uuid PRIMARY KEY,
-  state    text NOT NULL,
+  status   text NOT NULL CHECK (status IN ('scheduled','sent','failed')),
   send_at  timestamptz NOT NULL
 );
</script>
</doc-schema>
```

- `lang` is required: `ts`, `sql`, `proto`, `json`, `py`, `graphql`, whatever the project states the shape in. In untyped code, write a JSDoc typedef or an object literal with a comment per key (`lang="js"`). `title` names it. Give it an `id` so edits survive a reload.
- If the shape exists, cite it: `src="path" lines="a-b"` fills the block from the file.
- `diff` marks a change: `+`, `-`, and a leading space on every other line.
- Notes are comments in that language, a clause long. Show the 5 to 10 members that matter, then `// … 14 more`.
- The reader can comment on a line and press **Edit**. An edit comes back as a diff.

## `doc-code` — a slice of code, with pins

```html
<doc-code src="server/src/mail/send.ts" lines="20-34" hl="27">
  <doc-pin line="27" tone="warn" title="Throws on a refused address">The worker must catch this.</doc-pin>
</doc-code>

<doc-code title="limits.ts · sketch" lang="ts">
<script type="text/plain">
export async function assertUnderLimit(userId: string) {
  if (await store.countScheduled(userId) >= 50) throw new LimitError(50)
}
</script>
</doc-code>
```

- **Code that exists:** `src` + `lines="a-b"` (`lines="40"` is one line). Pack reads the file under `--root`, and stamps the commit if that is a git checkout. `ref="<sha|branch>"` reads it from git.
- **Code that does not exist:** paste a sketch and say “sketch” in `title`. `lang` sets the highlighting. `start="38"` sets the first line number.
- **A change to code that exists:** add `diff` and `file="path"`, and paste unified-diff lines. `start="N"` or an `@@ -a,b +c,d @@` header numbers the gutter. One file per block. Never cut lines out of the middle of a hunk. A diff is a proposal already, so it needs no “sketch”.
- `doc-pin line="N"` uses the number shown in the gutter (`old="N"` for a removed line). `tone="info|warn|risk|ok"`. A pin says what the line is, in a clause.
- 10 to 25 lines. `hl="4-5,9"` highlights. `wrap` soft-wraps long lines. `caption` adds a line under the header. `collapsed` starts it closed.

## `doc-ask` — a decision

Include 0–5 decisions per plan. Omit this block when the design has no open choices. Name the cost or consequence of each option where it matters.

```html
<doc-ask id="retry">
  <p data-ko="발송에 실패하면 자동으로 재시도할까요?">Do we retry failed sends automatically?</p>
  <label><input type="radio" name="retry" value="3" checked> <span data-ko="예, 5분 간격으로 3회 재시도합니다.">Yes, 3 times, 5 minutes apart</span></label>
  <label><input type="radio" name="retry" value="no"> <span data-ko="아니요">No</span> <small data-ko="사용자가 ‘Try again’을 누릅니다.">the user presses “Try again”</small></label>
</doc-ask>
<div data-if="retry=no"><doc-note tone="warn" data-ko="처음 실패했을 때 바로 알립니다.">The first failure triggers the notification.</doc-note></div>
```

- It is a form. Radios pick one; checkboxes with one `name` pick several; `<textarea name>` and `<input type=text name>` take text; `<input type=range name min max value>` is a scale; `<ol class="rank" data-name="x"><li data-value="a">` is drag to rank. `<div class="opts-row">` lays short options side by side.
- The first `<p>` is the question, 15 words at most.
- **`checked` is your recommendation.** Select one default per radio group. A default does not imply approval.
- Control names must be unique on the page.
- `data-if="name=value"` (`!=`, `~` contains, `&&`) shows an element only under that answer. Inactive decisions drop out of counts, navigation and the response. Closing a claim keeps its decisions active.

## `doc-quote` — who asked, in their words

```html
<details class="thread"><summary>Why · 2 requests</summary>
  <doc-quote via="prompt" from="the user">add send later to the composer… it must never go out early</doc-quote>
  <doc-quote via="github" from="dana" at="2026-03-02" href="https://…">…</doc-quote>
</details>
```

`via="prompt|slack|github|doc|email|meeting|transcript"`. Quote, do not paraphrase. Trim with `…`.

## `doc-note`

`<doc-note tone="info|warn|risk|ok|idea"><strong>Risk</strong> One or two sentences.</doc-note>`. Use it under an exhibit for a risk the reader should weigh.

## `doc-flow` — topology and dependencies

Use one diagram per relationship. For **Before** and **After**, keep the same node names and positions or mark the changes in one diagram. Define `id = Label / optional detail`, place nodes in a grid or let the runtime arrange them, then draw `from -> to : label`. Keep to 12 nodes and 2–3 columns.

```html
<doc-flow caption="The worker claims rows from the same table." data-ko-caption="워커가 같은 테이블에서 레코드를 선점합니다.">
<script type="text/plain">
api  = API / routes.ts
db   = scheduled_messages [db]
+ wk = Worker / worker.ts [green]
| api | db |
| .   | wk |
api -> db : insert
wk -> db : claim
</script>
</doc-flow>
```

For Terraform, separate traffic paths from resource dependencies. In the second diagram, draw arrows from each resource to the resource that consumes its ID. Pair the diagram with a separate `doc-code lang="hcl"` claim. Show expected plan counts, a test after deployment, and what a rollback would remove. Label sample output and mark proposed HCL as a sketch.

## Also in the runtime

```html
<doc-tree caption="One new folder.">                       <!-- which files exist -->
<script type="text/plain">
server/src/
  + scheduled/     # all new
  ~ mail/send.ts   # called, not changed
</script>
</doc-tree>

<doc-draft id="copy" label="The failure notice">            <!-- long text the reader should edit; comes back as a diff -->
<script type="text/plain">
We tried 3 times. It is in Scheduled.
</script>
</doc-draft>
```

For a few steps in order, use plain cards: `<div class="cols"><div class="card"><h4>1 · Reader</h4><p>…</p></div>…</div>`.

## pack.mjs

```
node runtime/pack.mjs plan.src.html [--root <repo>]… [-o out.html] [--lint-only] [--artifact] [--quiet]
```

- Pack `plan.src.html` to get `plan.html`. An input named `plan.html` produces `plan.packed.html`. Use `-o` to choose another output. Keep the source, output and optional artifact in distinct files. Edit and repack the source.
- `--lint-only` runs the checks without writing output. Errors stop the build. Review warnings for missing excerpts, language and phone layout. Check the embedded file list and the page for sensitive content before sharing.
- For `src` and call excerpts, the packer searches the `--root` directories in order, then the source page's folder. With no `--root`, it uses that folder. Set `ref="<sha>"` on the block to read only from that Git revision, with paths relative to each root. A missing revision or required source is an error. A missing call target at a valid revision produces a warning and no excerpt.
- The packer inlines the runtime and local assets. Check for external URLs and assets left as links before offline delivery. `--artifact` also writes `plan.artifact.html` for a host that supplies the document wrapper.
- The packed file carries `generator="html:plan"`, `html-plan-version` and `html-plan-revision` metadata. Where local storage is available, the browser saves answers, comments, draft edits and strikes by path, title and revision. Copy feedback before replacing a plan. A new revision starts a separate review.
