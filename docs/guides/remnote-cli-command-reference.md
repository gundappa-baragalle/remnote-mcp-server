# remnote-cli Command Reference

`remnote-cli` is automation-first: JSON is the default output mode. Use `--text` for human-readable output.

## Invocation

```bash
remnote-cli [global-options] <command> [command-options]
```

Most commands require a running `remnote-mcp-server`:

```bash
remnote-mcp-server
```

Bridge actions (`create`, `search`, `search-by-tag`, `read`, `get-media`, `list-children`, `move-note`, `delete-note`,
`set-rem-features`, `create-table`, `create-table-row`, `create-mcq`, `manage-portal`, `create-link-rem`, `query-cards`,
`set-rich-text`, `set-image-size`, `set-font-size`, `add-source`, `plan-preview`, `plan-reorder`, `plan-apply`,
`plan-verify`, `plan-undo`, `update`, `set-document-status`, `insert-children`,
`replace-children`, `update-tags`, `set-property`, `journal`, `read-table`, `status`) also require RemNote with the
RemNote Automation Bridge plugin connected to that MCP server.

## Global Options

| Flag              | Default                         | Description                         |
| ----------------- | ------------------------------- | ----------------------------------- |
| `--json`          | enabled                         | JSON output mode                    |
| `--text`          | off                             | Human-readable output mode          |
| `--mcp-url <url>` | `http://127.0.0.1:3001/mcp`     | MCP server URL                      |
| `--verbose`       | off                             | Reserved for verbose stderr logging |
| `--version`       | n/a                             | Show CLI version                    |
| `--help`          | n/a                             | Show help                           |

### Output mode rules

- JSON is the default when no output flag is provided.
- If both `--json` and `--text` are passed, `--text` wins.

### Argument Quoting and Shifting

CLI environments (especially Windows shells) can sometimes "swallow" empty strings or misinterpret arguments if quoting is missing. This can lead to **argument shifting**, where a flag (like `--content`) is incorrectly interpreted as the _value_ for a preceding option (like `--title`).

To prevent this:

1. **Always quote** text values that contain spaces or special characters.
2. **Use explicit equality** for potentially empty values: `--title=""`.
3. `remnote-cli` includes **shifting detection**: if an option value matches a registered global or local flag, the command will fail early with an error message to prevent accidental mis-execution.

## Exit Codes

| Code | Meaning                                 |
| ---- | --------------------------------------- |
| `0`  | Success                                 |
| `1`  | Generic command/action error            |
| `2`  | MCP server not running / unreachable    |
| `3`  | Reserved for bridge-not-connected flows |

## create

Create a new RemNote note or a hierarchical tree.

```bash
remnote-cli create [title] [options]
```

| Option                  | Default | Description                                          |
| ----------------------- | ------- | ---------------------------------------------------- |
| `--title <text>`        | none    | Note title                                           |
| `-c, --content <text>`  | none    | Initial content (markdown supported)                 |
| `--content-file <path>` | none    | Read initial content from UTF-8 file (`-` for stdin) |
| `--parent-id <id>`      | none    | Parent Rem ID                                        |
| `--tag-ids <id...>`     | none    | Exact tag Rem IDs to add                             |
| `--as-document`         | false   | Mark the created title/root Rem as a document        |
| `--aliases <text...>`   | none    | Real aliases to add to the explicit title/root Rem   |

Behavior rules:

- `title` and `content` are both optional, but **at least one must be provided**.
- Title input support positional `[title]` (backward-compatible) and `--title <text>`.
- Title and content input support `[[id:<remId>]]` for exact inline references to existing Rems.
- Content input from `-c`/`--content`/`--content-file` supports RemNote's native markdown syntax for creating nested hierarchies and flashcards inline.
- `--content` and `--content-file` are mutually exclusive.
- Content loaded from file/stdin is passed verbatim (no templating/interpolation).
- Write content from `--content-file` and stdin is capped at 100 KB.
- If `parent-id` is not provided, the note will be created under the default root rem in the setting.
- Tag Rem IDs are applied only to the top-level Rems created. Tag names are not accepted.
- `--as-document` requires a title/root Rem and preserves any flashcard/concept status created by markdown syntax.
- `--aliases` requires a title. Values are whitespace-normalized and deduplicated; matches to the primary title are
  ignored while Unicode and case are preserved.

Examples:

```bash
# Simple note with title only, either by positional argument or --title option, create under default root rem
remnote-cli create "Meeting Notes"
remnote-cli create --title "Meeting Notes"

# Create a new note under a specific parent rem id
remnote-cli create --title "Meeting Notes" --parent-id <parent-rem-id>

# Create a new note with title, content, and exact tag Rem IDs
remnote-cli create --title "Project Plan" --content "Phase 1" --tag-ids <tag-rem-id>

# Create content that links to an existing Rem by exact ID
remnote-cli create --title "Compound" --content "Component [[id:<component-rem-id>]]"

# Create a title/root Rem as a document
remnote-cli create --title "Project Plan" --content "Phase 1" --as-document

# Create real aliases on the title/root Rem
remnote-cli create --title "The Shop on Main Street" --aliases "Obchod na korze"

# Create a new note with markdown content directly under parent rem id
# Note: if the content is in markdown format, --content/--content-file must be used to avoid misinterpretation of the content as command options
remnote-cli create --content "- Item 1\n  - Item 2" --parent-id <parent-rem-id>

# Flashcards
remnote-cli create --title "Photosynthesis" --content "Front :: Back"

# Hierarchical tree from file or from parsed markdown
remnote-cli create --title "Biology Terms" --content-file /tmp/biology.md
remnote-cli create --title "Biology Terms" --content "# Terms 1\n- Item 1\n  - Item 2"
```

## search

Search notes by text query.

```bash
remnote-cli search <query> [options]
```

Shared options for `search` and `search-by-tag`:

| Option                     | Default | Description                          |
| -------------------------- | ------- | ------------------------------------ |
| `-l, --limit <n>`          | `50`    | Maximum number of results            |
| `--content-mode <mode>`    | `none`  | `none`, `markdown`, or `structured`  |
| `--view <view>`            | default | `compact`, `standard`, or `full`     |
| `--ancestor-depth <n>`     | `0`     | Parent Rems to include, parent-first |
| `--depth <n>`              | `1`     | Child depth for rendered content     |
| `--child-limit <n>`        | `20`    | Max children per hierarchy level     |
| `--max-content-length <n>` | `3000`  | Max rendered content character count |

`search` also supports:

| Option              | Default | Description                                      |
| ------------------- | ------- | ------------------------------------------------ |
| `--parent-id <id>`  | none    | Non-empty parent Rem ID to scope search within its subtree |
| `--cursor <cursor>` | n/a     | Opaque cursor from a previous `search` response  |

Behavior rules:

- In `--text` mode, each line includes headline/title and Rem ID.
- JSON output preserves paging metadata (`hasMore`, `nextCursor`, `truncated`, and `truncationReason`).
- In `--text` mode, `nextCursor` is printed after results when another page is available.
- Tags are shown in `--text` mode when the bridge returns them as `[tags: tag1 [tagRemId1], tag2 [tagRemId2]]`.
- Parent context is appended in text output when available as `<- Parent Title [parentRemId]`.
- Ancestors are appended when `--ancestor-depth` is used.
- `--depth`, `--child-limit`, and `--max-content-length` are most relevant when content rendering is enabled.
- `tags` is optional and present when the matched Rem has readable tag identity metadata. JSON output preserves
  `{ tagRemId, name }` objects.
- `--cursor` is bound to the specific search `query` and `--parent-id`. A cursor must be reused with the exact same query and parameters, and cannot be reused across different queries or scopes.

Examples:

```bash
remnote-cli search "meeting"
remnote-cli search "weekly" --limit 10 --content-mode structured --depth 2 --child-limit 10 --text
remnote-cli search "weekly" --limit 10 --cursor "search:v1:..."
remnote-cli search "meeting" --limit 10 --parent-id <parent-rem-id>
remnote-cli search "meeting" --limit 10 --parent-id <parent-rem-id> --cursor "search:v1:..."
```

## search-by-tag

Search notes by exact tag Rem ID (ancestor-context aware).

```bash
remnote-cli search-by-tag --tag-id <tag-rem-id> [options]
```

Options and output/content controls are identical to `search`
(`-l/--limit`, `--content-mode`, `--view`, `--ancestor-depth`, `--depth`, `--child-limit`,
`--max-content-length`).
Use `--result-mode tagged` to return directly tagged Rems instead of the default ancestor-context results.
Use `--cursor <cursor>` to continue a previous search-by-tag page. Use `--timeout-ms <ms>` to extend the bridge wait
timeout for a slow tag call (max 180000 ms); this does not cancel plugin-side work.

`--tag-id` is the exact Rem ID of the tag Rem. Tag names, `#name` inputs, and aliases are not accepted; exact IDs avoid
ambiguity from duplicate names, renamed tags, and aliases.

Examples:

```bash
remnote-cli search-by-tag --tag-id <tag-rem-id>
remnote-cli search-by-tag --tag-id <tag-rem-id> --result-mode tagged
remnote-cli search-by-tag --tag-id <tag-rem-id> --limit 10 --cursor "search_by_tag:v1:..."
remnote-cli referencing-rems <rem-id> [--tag-id <tag-rem-id>] [--parent-id <id>] [--self-only] [--limit <n>] [--offset <n>] [--view compact|standard|full] [--timeout-ms <ms>]
remnote-cli search-by-tag --tag-id <tag-rem-id> --content-mode markdown --depth 2 --text
```

## read

Read one note by Rem ID.

```bash
remnote-cli read <rem-id> [options]
```

| Option                     | Default    | Description                          |
| -------------------------- | ---------- | ------------------------------------ |
| `-d, --depth <n>`          | `5`        | Child depth to render                |
| `--content-mode <mode>`    | `markdown` | `markdown`, `structured`, or `none`  |
| `--view <view>`            | default    | `compact`, `standard`, or `full`     |
| `--ancestor-depth <n>`     | `0`        | Parent Rems to include, parent-first |
| `--child-limit <n>`        | `100`      | Max children per hierarchy level     |
| `--max-content-length <n>` | `100000`   | Max rendered content character count |
| `--include-media-metadata` | false      | Include root image IDs for get-media |

Behavior rules:

- `--text` mode prints metadata when present: title/headline, ID, type, parent, aliases, tags, card direction, and content
  stats.
- If `content` exists, it is printed after a blank line.
- In structured mode, use JSON output (default) to preserve `contentStructured` rem IDs and child hierarchy.
- `--content-mode none` suppresses rendered content.
- `tags` is optional and present when the returned Rem has readable tag identity metadata. JSON output preserves
  `{ tagRemId, name }` objects.

Examples:

```bash
remnote-cli read abc123def
remnote-cli read abc123def --content-mode none --depth 2 --child-limit 30 --max-content-length 5000 --text
remnote-cli read abc123def --content-mode structured --depth 2 --child-limit 30
```

## get-daily-doc

Read today's daily document or a specific calendar date (`YYYY-MM-DD`). Note that passing `--date` for a missing date
creates that daily document per RemNote SDK `getDailyDoc`. Supports the same rendering options as `read`.

```bash
remnote-cli get-daily-doc
remnote-cli get-daily-doc --date 2026-12-21 --content-mode structured --depth 1 --view standard
remnote-cli get-daily-doc --content-mode none --view full --text
```

| Option | Default | Description |
| --- | --- | --- |
| `--date <YYYY-MM-DD>` | today | Calendar date to read |
| `-d, --depth <n>` | `5` | Depth of child hierarchy to render |
| `--content-mode <mode>` | `markdown` | `markdown`, `none`, or `structured` |
| `--view <view>` | `standard` | `compact`, `standard`, or `full` |
| `--ancestor-depth <n>` | none | Number of parent Rems to include |
| `--child-limit <n>` | `100` | Maximum children per level |
| `--max-content-length <n>` | `100000` | Maximum content character length |
| `--include-media-metadata` | false | Include ordered root image metadata |
| `--timeout-ms <ms>` | server default | Per-call bridge wait timeout in ms |

## get-media

Save one RemNote-managed image to a local file:

```bash
remnote-cli get-media <rem-id> --field <text|backText> --media-id <id> --output <path>
```

Discover the required IDs with `remnote-cli read <rem-id> --include-media-metadata`. Existing destinations are
protected; pass `--force` only when overwriting is intentional. `--max-inline-bytes` can lower or raise the per-call
limit up to the server's 10 MiB hard maximum. JSON/text output reports metadata and the absolute saved path, never the
base64 payload.

## read-table

Read one Advanced Table by exact title or Rem ID.

```bash
remnote-cli read-table (--title <title> | --rem-id <id>) [options]
```

| Option                     | Default | Description                               |
| -------------------------- | ------- | ----------------------------------------- |
| `--title <title>`          | none    | Exact Advanced Table title                |
| `--rem-id <id>`            | none    | Table Rem ID                              |
| `-l, --limit <n>`          | `50`    | Maximum rows to return                    |
| `--offset <n>`             | `0`     | Zero-based row offset                     |
| `-p, --properties <names>` | none    | Comma-separated property names to include |
| `--schema-only`            | false   | Skip fetching rows and return column IDs, types, and child select `options` |
| `--timeout-ms <ms>`        | server default | Per-call bridge wait timeout in ms (max `180000`) |

Behavior rules:

- Provide exactly one of `--title` or `--rem-id`.
- JSON output includes `tableId`, `tableName`, `columns`, `rows`, `totalRows`, and `rowsReturned`.
- In `--text` mode, output prints table identity, column schema, and a simple row grid.
- `--properties` filters returned columns by property name before rows are formatted.
- Use `--limit` and `--offset` together for incremental reads of large tables.

Examples:

```bash
remnote-cli read-table --title "Projects"
remnote-cli read-table --rem-id abc123def --limit 10
remnote-cli read-table --title "Projects" --properties "Status,Owner" --text
```

## update

Update note metadata.

```bash
remnote-cli update <rem-id> [options]
```

| Option                       | Default | Description                                                  |
| ---------------------------- | ------- | ------------------------------------------------------------ |
| `--title <text>`             | none    | Replace title/headline; supports `[[id:<remId>]]`             |
| `--add-aliases <text...>`    | none    | Add real aliases if not already present                       |
| `--remove-aliases <text...>` | none    | Remove aliases by exact whitespace-normalized, case-sensitive match |
| `--highlight <color>`        | none    | Highlight color palette ID applied to the Rem text (e.g. `3`)         |
| `--clear-highlight`          | false   | Remove highlighting from the Rem text                                 |
| `--merge-from-rem-id <id>`   | none    | Merge this source Rem into the target Rem                             |
| `--rich-text-json <json>`    | none    | Front rich-text token array as JSON (cannot combine with `--title`)   |
| `--rich-text-file <path>`    | none    | Read front rich-text tokens JSON from a UTF-8 file (`-` for stdin)    |
| `--rich-text-back-json <json>` | none  | Back rich-text token array as JSON                                    |
| `--rich-text-back-file <path>` | none  | Read back rich-text tokens JSON from a UTF-8 file (`-` for stdin)     |
| `--front-card-hint <text>`   | none    | Set the hint shown when practicing the front card                      |
| `--clear-front-card-hint`    | false   | Clear the front card hint                                             |
| `--back-card-hint <text>`    | none    | Set the hint shown when practicing the back card                       |
| `--clear-back-card-hint`     | false   | Clear the back card hint                                              |

At least one update option is required. Alias additions/removals are idempotent, and the same normalized alias cannot
be requested in both operations. Setting and clearing the same card hint together is rejected; `--front-card-hint` /
`--back-card-hint` compose with title, highlight, and rich-text updates.

Use the dedicated commands below for child content and tag writes.

Examples:

```bash
remnote-cli update abc123def --title "Updated Title"
remnote-cli update abc123def --title "See also [[id:<target-rem-id>]]"
remnote-cli update abc123def --add-aliases "Original Title" --remove-aliases "Old Title"
```

## set-document-status

Preview or set document status on an existing Rem. The command is a dry-run unless `--apply` is provided. Concept/card
status is preserved.

```bash
remnote-cli set-document-status <rem-id> --document
remnote-cli set-document-status <rem-id> --document --expected-old-rem-type concept --apply
remnote-cli set-document-status <rem-id> --no-document --apply
```

| Option                          | Default | Description                                                   |
| ------------------------------- | ------- | ------------------------------------------------------------- |
| `--document`                    | none    | Mark the Rem as a document                                    |
| `--no-document`                 | none    | Remove document status from the Rem                           |
| `--apply`                       | false   | Perform the change instead of dry-run preview                 |
| `--expected-old-rem-type <type>` | none    | Reject stale context before changing document status          |

Accepted `--expected-old-rem-type` values: `document`, `dailyDocument`, `concept`, `descriptor`, `portal`, `text`.

## list-children

List direct children under a parent without rendering a whole subtree.

```bash
remnote-cli list-children <parent-rem-id> --limit 50 --ancestor-depth 1
```

| Option                 | Default | Description                                  |
| ---------------------- | ------- | -------------------------------------------- |
| `--limit <n>`          | `50`    | Maximum direct children                      |
| `--cursor <cursor>`    | none    | Continue a previous page                     |
| `--view <view>`        | compact | `compact`, `standard`, or `full`             |
| `--ancestor-depth <n>` | `0`     | Parent Rems to include for each child        |

## insert-children

Insert child Rems under a parent at an explicit position.

```bash
remnote-cli insert-children <parent-rem-id> --content <text> --position <first|last|before|after>
```

| Option                    | Default | Description                                      |
| ------------------------- | ------- | ------------------------------------------------ |
| `--content <text>`        | none    | Content to insert                                |
| `--content-file <path>`   | none    | Read inserted content from UTF-8 file (`-` stdin) |
| `--position <position>`   | none    | `first`, `last`, `before`, or `after`             |
| `--sibling-rem-id <id>`   | none    | Required for `before` and `after`                 |

Examples:

```bash
remnote-cli insert-children cEZH8DJYED3RQIB7k --content "description: Use for Codex app/CLI/skills/ExecPlans notes." --position first
remnote-cli insert-children cEZH8DJYED3RQIB7k --content "Related [[id:<target-rem-id>]]" --position last
remnote-cli insert-children cEZH8DJYED3RQIB7k --content-file /tmp/child.md --position before --sibling-rem-id abc123def
```

## move-note

Move an existing Rem and its subtree under a new parent. The command is a dry-run unless `--apply` is provided.

```bash
remnote-cli move-note <rem-id> --new-parent-rem-id <parent-rem-id>
remnote-cli move-note <rem-id> --new-parent-rem-id <parent-rem-id> --expected-old-parent-rem-id <old-parent-rem-id> --apply
```

| Option                         | Default | Description                                  |
| ------------------------------ | ------- | -------------------------------------------- |
| `--new-parent-rem-id <id>`     | none    | New parent Rem ID                            |
| `--position <position>`        | `last`  | `first`, `last`, `before`, or `after`        |
| `--sibling-rem-id <id>`        | none    | Required for `before` and `after`            |
| `--apply`                      | false   | Perform the move instead of dry-run preview  |
| `--expected-old-parent-rem-id` | none    | Reject stale parent context before moving    |
| `--ancestor-depth <n>`         | `0`     | Parent Rems to include before/after the move |

## delete-note

Permanently delete a Rem and all of its descendants (no undo, no trash). Dry-run unless `--apply` is provided; requires
the bridge `acceptDeleteOperation` setting. For Rems with descendants, rerun with `--apply` and
`--expected-descendant-count` from the dry-run preview.

```bash
remnote-cli delete-note <rem-id>
remnote-cli delete-note <rem-id> --apply --expected-title "Old Title" --expected-descendant-count 3
```

| Option                         | Default | Description                                      |
| ------------------------------ | ------- | ------------------------------------------------ |
| `--apply`                      | false   | Perform the deletion instead of dry-run preview  |
| `--expected-title <text>`      | none    | Reject if the current title differs              |
| `--expected-descendant-count`  | none    | Descendant count from the dry-run preview        |

## set-rem-features

Set controlled powerup/quote/list features on a Rem. At least one feature option is required.

```bash
remnote-cli set-rem-features <rem-id> --extra-card-detail --todo-status finished
remnote-cli set-rem-features <rem-id> --code-language typescript --quote
remnote-cli set-rem-features <rem-id> --no-extra-card-detail --clear-code --clear-template
```

| Option                        | Default | Description                          |
| ----------------------------- | ------- | ------------------------------------ |
| `--extra-card-detail`         | unset   | Apply Extra Card Detail powerup      |
| `--no-extra-card-detail`      | unset   | Remove Extra Card Detail powerup     |
| `--todo-status <status>`      | none    | `todo`, `finished`, or `clear`       |
| `--code-language <language>`  | none    | Code powerup language                |
| `--clear-code`                | false   | Remove the Code powerup              |
| `--quote` / `--no-quote`      | unset   | Set/clear the quote flag             |
| `--list-item` / `--no-list-item` | unset | Set/clear the list-item flag         |
| `--template-rem-id <id>`      | none    | Template Rem to apply                |
| `--clear-template`            | false   | Remove the applied template          |
| `--multiple-choice` / `--no-multiple-choice` | unset | Apply/remove Multiple Choice (`mc`) on a question Rem |
| `--card-item` / `--no-card-item` | unset | Mark/unmark a card item (MCQ option) |
| `--multiple-choice-correct` / `--no-multiple-choice-correct` | unset | Mark/unmark correct MCQ answer (SDK may report `multipleChoiceCorrectNote`; first option is correct by default) |

## create-mcq

Create a native RemNote multiple-choice card atomically via `remnote_create_multiple_choice` (or bulk-create
sequentially from a JSON array via `--file`). Optional `--front-card-hint` renders as a lightbulb hint pill on the MC
card during practice; `backCardHint` is unsupported on forward-only MC cards.

```bash
remnote-cli create-mcq \
  --question "Which planet is closest to the Sun?" \
  --option "Venus" --option "Mercury" --option "Mars" \
  --rationale "0:Second planet" --rationale "1:Innermost planet" \
  --correct-index 1 \
  --explanation "Order: Mercury, Venus, Earth, Mars." \
  --front-card-hint "Think innermost rocky planet" \
  --parent-id <parent-rem-id>
```

| Option | Default | Description |
| --- | --- | --- |
| `--question <text>` | none | Question text (supports markdown and `[[id:<remId>]]`) |
| `--option <text>` | none | Option label (repeatable; at least 2 in single mode) |
| `--rationale <index:text>` | none | Extra Card Detail child under option `<index>` (0-based into `--option` order; repeatable) |
| `--correct-index <n>` | none | 0-based index of the correct `--option` (mutually exclusive with `--correct-text`) |
| `--correct-text <text>` | none | Exact text of the correct `--option` |
| `--parent-id <id>` | none | Parent Rem ID (default parent in `--file` mode when item omits `parentRemId`) |
| `--tag-ids <tagRemIds...>` | none | Exact tag Rem IDs to apply to the question Rem in single mode (in `--file` mode, set `tagRemIds` per item; slotted powerups `t`/`cd`/`at` attach without setting their slot value — use `set-rem-features` for `todoStatus`/`codeLanguage`/`templateRemId`) |
| `--explanation <text>` | none | Extra Card Detail child under the question |
| `--front-card-hint <text>` | none | Optional hint pill shown on the MC card during practice |
| `--file <path>` | none | Bulk JSON array file (`-` for stdin) of `{ question, options, correctOption, parentRemId?, tagRemIds?, explanation?, frontCardHint?, timeoutMs? }`; sequential, reports `created` and `failures` without aborting |
| `--dry-run` | false | With `--file`, validate every item locally against the MCQ schema without calling the bridge or creating Rems |
| `--timeout-ms <ms>` | server default | Per-call bridge wait timeout in ms |

In `--file` mode the exit code is `0` when all items succeed (or pass `--dry-run`) and `1` when any item fails (after
printing the full JSON or `--text` summary).

## create-table

Create an Advanced Table: a tag Rem, the table Rem, and property columns. Requested column types are validated and
applied only when the RemNote SDK exposes a property-type setter; on SDK 0.0.46 non-text columns report
`typeApplied=false` with a `typeNote` (set non-text types in RemNote's table UI).

```bash
remnote-cli create-table "Projects" --column Status:text --column Score:number --parent-id <parent-rem-id>
```

| Option              | Default | Description                                            |
| ------------------- | ------- | ------------------------------------------------------ |
| `--parent-id <id>`  | none    | Optional parent Rem ID                                 |
| `--column <spec>`   | none    | `name` or `name:type`; repeat the option per column    |

## create-table-row

Create a row Rem tagged with an Advanced Table, optionally with initial property values keyed by property Rem ID.

```bash
remnote-cli create-table-row <table-rem-id> --title "Row One" --values-json '{"<property-rem-id>":{"kind":"text","text":"Active"}}'
remnote-cli create-table-row <table-rem-id> --title "Row Two" --values-file values.json
```

| Option                   | Default | Description                                              |
| ------------------------ | ------- | -------------------------------------------------------- |
| `--title <text>`         | none    | Row title (required)                                     |
| `--parent-id <id>`       | none    | Optional parent Rem ID for the row                       |
| `--values-json <json>`   | none    | Initial property values JSON keyed by property Rem ID    |
| `--values-file <path>`   | none    | Read initial property values JSON from a file (`-` stdin) |

## create-table-rows

Bulk-create Advanced Table rows sequentially from a JSON array file (`-` for stdin) via `create_table_row`, continuing
past per-item failures without aborting. Each object accepts `{ title, tableRemId?, parentRemId?, values?, timeoutMs? }`;
when `tableRemId` is omitted, the positional `<table-rem-id>` is used.

```bash
remnote-cli create-table-rows <table-rem-id> --file rows.json --dry-run
remnote-cli create-table-rows <table-rem-id> --file rows.json --parent-id <parent-rem-id> --timeout-ms 90000
```

| Option | Default | Description |
| --- | --- | --- |
| `--file <path>` | required | JSON array file of row objects (`-` for stdin) |
| `--dry-run` | false | Validate every row locally against `CreateTableRowSchema` without calling the bridge |
| `--parent-id <id>` | none | Default parent Rem ID when an item omits `parentRemId` |
| `--skip-existing` | false | Skip rows whose title already exists under `--parent-id` (or `<table-rem-id>`) or earlier in this batch |
| `--progress` | false | Print per-row progress lines to `stderr` (keeps `stdout` clean) |
| `--timeout-ms <ms>` | server default | Default per-call bridge wait timeout in ms |

Exit code is `0` when all items succeed (or pass `--dry-run`) and `1` when any item is invalid or fails.

## manage-portal

Create a portal, add/remove Rems in it, or read its included Rems without reparenting them. `read` works without write
operations.

```bash
remnote-cli manage-portal --operation create --title "Reading"
remnote-cli manage-portal --operation add --portal-id <portal-rem-id> --rem-id <rem-id>
remnote-cli manage-portal --operation read --portal-id <portal-rem-id>
```

| Option                | Default | Description                                        |
| --------------------- | ------- | -------------------------------------------------- |
| `--operation <op>`    | none    | `create`, `add`, `remove`, or `read` (required)    |
| `--portal-id <id>`    | none    | Portal Rem ID (required unless `create`)           |
| `--rem-id <id>`       | none    | Rem to include/exclude (required for add/remove)   |
| `--title <text>`      | none    | Optional portal title for `create`                 |
| `--parent-id <id>`    | none    | Optional parent Rem ID for `create`                |

## create-link-rem

Create an external link Rem from an http(s) URL, with optional Title powerup text and parent.

```bash
remnote-cli create-link-rem https://example.com --title "Example" --parent-id <parent-rem-id>
```

| Option             | Default | Description                 |
| ------------------ | ------- | --------------------------- |
| `--title <text>`   | none    | Optional link Title text    |
| `--parent-id <id>` | none    | Optional parent Rem ID      |

## query-cards

Read-only flashcard inspection under a root Rem or directly tagged Rems of a tag. Never grades cards.

```bash
remnote-cli query-cards --root-id <root-rem-id> --study reviewed --fields remId,title,study --limit 25
remnote-cli query-cards --tag-id <tag-rem-id> --mark extra --text
remnote-cli query-cards --cursor <cursor> --limit 50
```

| Option                | Default | Description                                                                                   |
| --------------------- | ------- | --------------------------------------------------------------------------------------------- |
| `--root-id <id>`      | none    | Root Rem ID to traverse                                                                       |
| `--tag-id <id>`       | none    | Query Rems directly tagged with this tag Rem ID                                               |
| `--scope <scope>`     | `tree`  | `tree`, `children`, or `self`                                                                 |
| `--study <state>`     | none    | `reviewed`, `new`, `mixed`, or `unknown`                                                      |
| `--mark <mark>`       | none    | `extra`, `legacy`, `answer`, `disabled`, `multipleChoice`, `typeAnswer`, `list`, `autoSort`   |
| `--contains <text>`   | none    | Case-insensitive substring filter on the title                                                |
| `--fields <list>`     | default set | Comma-separated fields: `remId`, `title`, `headline`, `back`, `cardDirection`, `study`, `cards`, `history`, `marks`, `tags`, `path`, `document`, `remType` |
| `--limit <n>`         | `50`    | Maximum results per page (1-150)                                                              |
| `--cursor <cursor>`   | none    | Opaque cursor from a previous page (pass only `--cursor` and `--limit`)                       |

## set-rich-text

Replace a non-card Rem's text with validated raw rich-text JSON elements: strings (may contain `\n`) and formatted text
elements with `b`/`l`/`u`/`code`/`sup`/`sub`/`h`/`tc`/`url`/`language`. Refuses Rems holding flashcard data.

```bash
remnote-cli set-rich-text <rem-id> --rich-text-json '["plain ",{"i":"m","text":"bold","b":true}]'
remnote-cli set-rich-text <rem-id> --rich-text-file rich-text.json
```

| Option                   | Default | Description                                                    |
| ------------------------ | ------- | -------------------------------------------------------------- |
| `--rich-text-json <json>`| none    | Raw rich-text elements as JSON                                 |
| `--rich-text-file <path>`| none    | Read raw rich-text elements JSON from a file (`-` for stdin)   |

## set-image-size

Set image display geometry for one Rem field or assign widths to descendant images.

```bash
remnote-cli set-image-size <rem-id> --width 300 --height 200 --field backText
remnote-cli set-image-size <root-rem-id> --scope descendants --widths 250,350
```

| Option             | Default | Description                                                       |
| ------------------ | ------- | ----------------------------------------------------------------- |
| `--scope <scope>`  | `rem`   | `rem` (one field) or `descendants` (widths in document order)     |
| `--field <field>`  | `text`  | `text` or `backText` for scope `rem`                              |
| `--width <n>`      | none    | Display width for scope `rem`                                     |
| `--height <n>`     | none    | Optional display height for scope `rem` (default: proportional)   |
| `--widths <list>`  | none    | Comma-separated widths for scope `descendants`                    |

## set-font-size

Set or clear a Rem's heading font size.

```bash
remnote-cli set-font-size <rem-id> --size H2
remnote-cli set-font-size <rem-id> --size clear
```

| Option           | Default | Description                          |
| ---------------- | ------- | ------------------------------------ |
| `--size <size>`  | none    | `H1`, `H2`, `H3`, or `clear` (required) |

## add-source

Add an existing Rem (e.g. a PDF) as a source of another Rem.

```bash
remnote-cli add-source <rem-id> <source-rem-id>
```

## plan-preview

Preview a reversible move plan and save a local plan receipt (no RemNote writes).

```bash
remnote-cli plan-preview <rem-id> --new-parent-id <parent-rem-id> --position after --sibling-rem-id <sibling-rem-id>
```

| Option                    | Default | Description                                  |
| ------------------------- | ------- | -------------------------------------------- |
| `--new-parent-id <id>`    | none    | Destination parent Rem ID (required)         |
| `--position <position>`   | `last`  | `first`, `last`, `before`, or `after`        |
| `--sibling-rem-id <id>`   | none    | Required for `before` and `after`            |

## plan-reorder

Preview a reversible sibling reorder/sort and save a local plan receipt (no RemNote writes). Provide either
`--order` or `--sort-by`; optional `--subset-ids` limits the reorder/sort to those children in their existing slots.

```bash
remnote-cli plan-reorder <parent-rem-id> --order r3,r1,r2 --text
remnote-cli plan-reorder <parent-rem-id> --sort-by extraCardDetail --direction asc --text
remnote-cli plan-reorder <parent-rem-id> --sort-by title --direction desc --subset-ids r1,r2,r3 --text
remnote-cli plan-reorder <parent-rem-id> --sort-by property --property-rem-id <property-rem-id> --text
```

| Option                    | Default | Description                                                        |
| ------------------------- | ------- | ------------------------------------------------------------------ |
| `--order <ids>`           | none    | Explicit target order (comma-separated Rem IDs)                    |
| `--sort-by <key>`         | none    | `title`, `extraCardDetail` (asc puts Extra Card Detail last), or `property` |
| `--direction <direction>` | `asc`   | `asc` or `desc`                                                     |
| `--property-rem-id <id>`  | none    | Required for `--sort-by property`                                   |
| `--subset-ids <ids>`      | all     | Optional subset of direct children (comma-separated)                |

Apply, verify, and undo the returned plan ID with `plan-apply`, `plan-verify`, and `plan-undo`.

## plan-apply

Apply a saved move or reorder plan by ID (rejects stale plans; verifies before and after).

```bash
remnote-cli plan-apply <plan-id> --text
```

## plan-verify

Verify a saved plan state (read-only): `original`, `partial`, `applied`, or `diverged`, plus stamp integrity problems
and `completed`/`total` reorder move-step progress.

```bash
remnote-cli plan-verify <plan-id> --text
```

## plan-undo

Undo an applied move or reorder plan by ID (restores original parent/order; refuses diverged or content-changed states).

```bash
remnote-cli plan-undo <plan-id> --text
```

## replace-children

Replace all direct content child Rems under a parent while preserving parent identity, title, aliases, document status,
tags, and properties. This is destructive for existing content-child Rem IDs and can be blocked by bridge policy.

```bash
remnote-cli replace-children <parent-rem-id> --content-file <path>
```

| Option                  | Default | Description                                                                      |
| ----------------------- | ------- | -------------------------------------------------------------------------------- |
| `--content <text>`      | none    | Replacement content                                                              |
| `--content-file <path>` | none    | Read replacement content from UTF-8 file (`-` stdin; empty file clears content children) |

Replacement content supports `[[id:<remId>]]` for exact inline references to existing Rems.

## update-tags

Add or remove tags by exact tag Rem ID.

```bash
remnote-cli update-tags <rem-id> --add-tag-ids <tag-rem-id...>
```

| Option                          | Default | Description              |
| ------------------------------- | ------- | ------------------------ |
| `--add-tag-ids <tag-rem-id...>`    | none    | Exact tag Rem IDs to add |
| `--remove-tag-ids <tag-rem-id...>` | none    | Exact tag Rem IDs to remove |

Use exact IDs for production tagging workflows. Name-based tag mutation is intentionally not exposed.

## set-property

Set or clear a tag/table property value by exact IDs.

```bash
remnote-cli set-property <rem-id> --tag-id <tag-rem-id> --property-id <property-rem-id> (--value <text> | --rem-reference-id <id> | --clear)
```

| Option                    | Default | Description                                           |
| ------------------------- | ------- | ----------------------------------------------------- |
| `--tag-id <id>`           | none    | Exact tag/table Rem ID that owns the property         |
| `--property-id <id>`      | none    | Exact property Rem ID under the tag/table Rem         |
| `--value <text>`          | none    | Set a plain text or markdown property value           |
| `--literal`               | false   | With `--value`, store text verbatim without markdown parsing (preserves `______` and `*asterisks*`) |
| `--rem-reference-id <id>` | none    | Set a Rem reference value; use select option IDs here |
| `--rem-reference-alias-id <id>` | none | Reference this alias of `--rem-reference-id` instead of its primary name (requires `--rem-reference-id`) |
| `--clear`                 | false   | Clear the property value                              |
| `--timeout-ms <ms>`       | server default | Per-call bridge wait timeout in ms |

Examples:

```bash
remnote-cli set-property abc123def --tag-id tag123 --property-id prop123 --value "People" --text
remnote-cli set-property abc123def --tag-id tag123 --property-id prop123 --value "Fill ______" --literal --text
remnote-cli set-property abc123def --tag-id tag123 --property-id prop123 --value "See [[id:<target-rem-id>]]" --text
remnote-cli set-property abc123def --tag-id tag123 --property-id prop123 --rem-reference-id option123 --text
remnote-cli set-property abc123def --tag-id tag123 --property-id prop123 --clear --text
```

## set-properties

Bulk-update tag/table properties sequentially over a single MCP session from a JSON array file (`-` for stdin). Each
object matches `SetPropertySchema` (`{ remId, tagRemId?, propertyRemId, value, timeoutMs? }`).

```bash
remnote-cli set-properties --file updates.json --tag-id <tag-rem-id> --dry-run
remnote-cli set-properties --file updates.json --tag-id <tag-rem-id> --progress --timeout-ms 120000
```

| Option | Default | Description |
| --- | --- | --- |
| `--file <path>` | required | JSON array file of property updates (`-` for stdin) |
| `--tag-id <id>` | none | Default tag/table Rem ID when an item omits `tagRemId` |
| `--dry-run` | false | Validate every update locally against `SetPropertySchema` without calling the bridge |
| `--progress` | false | Print per-item progress lines to `stderr` (keeps `stdout` clean) |
| `--timeout-ms <ms>` | server default | Default per-call bridge wait timeout in ms |

Exit code is `0` when all items succeed (or pass `--dry-run`) and `1` when any item is invalid or fails.

## journal

Append to today's daily document.

```bash
remnote-cli journal [content] [options]
```

| Option                  | Default           | Description                                        |
| ----------------------- | ----------------- | -------------------------------------------------- |
| `--content <text>`      | none              | Journal entry content                              |
| `--content-file <path>` | none              | Read journal entry from UTF-8 file (`-` for stdin) |
| `--tag-ids <id...>`     | none              | Exact tag Rem IDs to add                           |
| `--no-timestamp`        | timestamp enabled | Disable `[HH:MM:SS]` prefix                        |

Behavior rules:

- Provide exactly one content source:
  - positional `[content]` (backward-compatible)
  - `--content <text>`
  - `--content-file <path|->`
- Content input from `--content`/`--content-file` supports RemNote's native markdown syntax for creating nested hierarchies and flashcards inline.
- Journal content supports `[[id:<remId>]]` for exact inline references to existing Rems.
- `--tag-ids` applies exact tag Rem IDs to the created journal entry root/top-level Rems. Tag names are not accepted.

Examples:

```bash
remnote-cli journal "Finished sprint review"
remnote-cli journal --content "Quick thought" --no-timestamp --tag-ids <tag-rem-id> --text
remnote-cli journal --content-file /tmp/entry.md --text
cat /tmp/entry.md | remnote-cli journal --content-file - --text
```

## status

Check bridge connection state.

```bash
remnote-cli status
```

Behavior rules:

- Calls the MCP server `remnote_status` tool and reports bridge connectivity.
- JSON output includes bridge write-policy flags when available:
  - `acceptWriteOperations`
  - `acceptReplaceOperation`
  - `acceptDeleteOperation`
  - `powerupRemIds`
  - `queueDepth`, `inFlightAction`, `inFlightMs` (bridge FIFO queue health)
- In text mode, output includes:
  - bridge connection status
  - plugin version when provided
  - CLI version when provided
  - `Gates:` and `Powerups:` lines when provided
  - `Queue: idle` or `Queue: depth=<n> inFlight=<action> (<ms>ms)` when `queueDepth` is reported
  - compatibility warning (`version_warning`) when provided
- Returns exit code `2` when the MCP server is unreachable.

Examples:

```bash
remnote-cli status
remnote-cli --mcp-url http://127.0.0.1:3005/mcp status --text
```
