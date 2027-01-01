# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic
Versioning](https://semver.org/spec/v2.0.0.html).

## [0.27.0] - 2027-01-01

### Added

- Add read-only `remnote_get_referencing_rems` MCP tool and `remnote-cli referencing-rems <rem-id>` command backed by
  bridge `get_referencing_rems` (`rem.remsReferencingThis()`): deduplicated, deterministically sorted inbound reference
  lookup with `offset`/`limit` paging, `view` (`compact`/`standard`/`full`), `parentRemId` and `tagRemId` filtering
  (`includeParentTagged` defaults to `true` so table property cells resolve to their parent row with
  `matchedTagOn: "parent"`), `isProperty`, `tags`, `parentTags`, `aliasIds`, and `referenceKind`.
- Classify `get_referencing_rems` in `READ_BRIDGE_ACTIONS` (30s default read timeout).
- Bump `remnote_get_playbook` to `1.22.0`, regenerate MCPB metadata, and update `AGENTS.md`,
  `skills/remnote/SKILL.md`, `docs/guides/tools-reference.md`, and `docs/guides/remnote-cli-command-reference.md`.

## [0.26.1] - 2027-01-01

### Fixed

- Validate each item in `remnote_create_multiple_choice_batch` individually with `CreateMultipleChoiceSchema.safeParse`
  inside the loop instead of rejecting the entire batch at the schema layer when one item has an invalid field (such as
  an out-of-range `correctOption`). Valid items are created and invalid items are returned in `failures` without sending
  them to the bridge.

## [0.26.0] - 2026-12-31

### Added

- Add `remnote_create_multiple_choice_batch` MCP tool (up to 50 cards created sequentially in one call via per-card
  `create_multiple_choice` requests so each card keeps its own fresh 60s timeout and rollback, continuing past per-item
  failures).
- Add optional `rootRemId`, `parentRemIds`, and `warnings` fields to `remnote_create_note` outputSchema (warns when
  markdown content looks like a lettered options list that creates plain bullets instead of native MC cards). Also
  show `[parent: <id>]` and `Warning:` lines in `remnote-cli create --text`.

### Fixed

- Accept canonical non-negative numeric strings (e.g. `"1"`) as 0-based indexes in `CreateMultipleChoiceSchema` and
  `remnote_create_multiple_choice` when no option text matches literally (exact option text match still wins).

### Changed

- Document `\\n` soft line break support in `remnote_create_multiple_choice` (`question`, `options[].text`,
  `explanation`) and `remnote_update_note` (`richText`, `richTextBack`).
- Document automatic hint preservation in `remnote_update_note` when replacing `title`, `richText`, or `richTextBack`
  without explicit `frontCardHint`/`backCardHint`.
- Document exact RemNote SDK `0.0.46` `RemColor` palette for `tc` in `remnote_set_rich_text` (`0=clear`, `1=Red`,
  `2=Orange`, `3=Yellow`, `4=Green`, `5=Purple`, `6=Blue`, `7=Gray`, `8=Brown`, `9=Pink` — noting `5` and `6` order).
- Bump `remnote_get_playbook` to `1.21.0`, regenerate MCPB metadata, and update `docs/guides/tools-reference.md`.

## [0.25.1] - 2026-12-26

### Added

- Support `qId` on `remnote_set_rich_text` raw text elements (`i: "m"`) for `http(s)` URLs and existing target Rem IDs
  (internal bullet links such as superscript footnote links), rejecting `url` + `qId` together and empty `qId` values.
  Regenerated MCPB metadata and updated tool docs.

## [0.25.0] - 2026-12-21

### Added

- Support `literal: true` on `remnote_set_property` / `remnote_create_table_row` text values (`--literal` on
  `remnote-cli set-property --value`) to store exact text verbatim without markdown parsing (preserving blanks like
  `______` and `*asterisks*`).
- Add bulk `remnote-cli set-properties --file <path> [--tag-id <id>] [--dry-run] [--progress] [--timeout-ms <ms>]`
  over a single MCP session (local `SetPropertySchema` validation in `--dry-run`, sequential updates continuing past
  per-item failures, stderr progress lines, exit `1` on any invalid/failed item).
- Support `schemaOnly: true` on `remnote_read_table` / `--schema-only` on `remnote-cli read-table` to skip fetching
  rows and return column metadata (including child select `options: [{ optionId, name }]`) even on multi-thousand-row
  tables.
- Add `--skip-existing` (paging `list_children` with `limit: 150` matching `ListChildrenSchema`, deduplicating against
  direct child titles under `--parent-id` or `<table-rem-id>` and earlier rows in the same batch) and `--progress`
  (stderr progress lines keeping stdout clean) to `remnote-cli create-table-rows`.
- Expose optional `isTable: true` on `remnote_read_note`, `remnote_get_daily_doc`, `remnote_search`,
  `remnote_search_by_tag`, and `remnote_list_children` (standard/full views) plus `[table]` / `Table: true` in CLI
  `--text` output. Reflects RemNote SDK `rem.isTable()`, which marks the visual table portal Rem (`remType: "portal"`),
  not the canonical table tag Rem (`tableRemId`).
- Add `--timeout-ms <ms>` across every bridge-backed CLI command (`addTimeoutOption` in `arg-utils.ts`) and a unit
  test enforcing parity with `ALL_TOOLS`.
- Bump `remnote_get_playbook` to `1.20.0`, regenerate MCPB metadata, and update `AGENTS.md`, `skills/remnote/SKILL.md`,
  `docs/guides/tools-reference.md`, and `docs/guides/remnote-cli-command-reference.md`.

## [0.24.1] - 2026-12-21

### Changed

- Clarify in `remnote_create_multiple_choice` schema/tool descriptions, `remnote-cli create-mcq --tag-ids` help,
  `remnote_get_playbook` (`1.18.0` -> `1.19.0`), `skills/remnote/SKILL.md`, and tool/CLI guides that slotted built-in
  powerups (`t`, `cd`, `at`) passed via `tagRemIds` attach without setting their slot value (use
  `remnote_set_rem_features` / `set-rem-features` to populate `todoStatus`, `codeLanguage`, or `templateRemId`).
- Server-local patch release; remains compatible with bridge `0.24.0` (matching `0.24.x` minor line).

## [0.24.0] - 2026-12-21

### Added

- Add `remnote_get_daily_doc` MCP tool (tool #34; bridge action `get_daily_doc`, 30 s read timeout) and CLI command
  `remnote-cli get-daily-doc [--date YYYY-MM-DD]` to read today's daily document or a validated calendar date (note:
  SDK `getDailyDoc` creates the daily document if a requested date does not yet exist). Reuses `read_note` rendering
  options and output schema plus `date`.
- Support optional `tagRemIds` on `remnote_create_multiple_choice` and `--tag-ids <ids...>` on
  `remnote-cli create-mcq` (disallowed with `--file`, where individual JSON items carry `tagRemIds` directly) to tag
  MCQs atomically during creation; built-in powerup IDs route through `addPowerup`.
- Add bulk CLI command `remnote-cli create-table-rows <table-rem-id> --file <path> [--dry-run] [--parent-id <id>]
  [--timeout-ms <ms>]` (mirroring `create-mcq --file --dry-run`; zero breaking change to `create-table-row`).
  Validates rows locally against `CreateTableRowSchema` in `--dry-run`, or sends sequential `create_table_row` calls
  continuing past per-item failures without aborting; exits `1` if any item is invalid/failed.
- Surface bridge FIFO queue health (`queueDepth`, optional `inFlightAction`, optional `inFlightMs`) in
  `remnote_status` output schema and `remnote-cli status --text` (`Queue: idle` or `Queue: depth=<n> inFlight=...`).
- Bump `remnote_get_playbook` to `1.18.0`, regenerate MCPB metadata, and update `AGENTS.md`, `skills/remnote/SKILL.md`,
  `docs/guides/tools-reference.md`, and `docs/guides/remnote-cli-command-reference.md`.

## [0.23.1] - 2026-12-20

### Added

- Expose `aliasDetails` (`Array<{ aliasRemId, text }>`) on `remnote_read_note` output schema (populated by bridge
  `0.23.1` in `view: "full"`) so callers can discover alias Rem IDs for `remnote_set_property`
  `rem_reference.aliasId`.
- Add `--dry-run` to `remnote-cli create-mcq --file` to validate every MCQ entry locally against
  `CreateMultipleChoiceSchema` without calling the bridge or creating any Rems (reports `valid`/`invalid` counts and
  per-item issues; exits `1` if any item is invalid).

### Fixed

- Validate merged `wsPort`/`httpPort` in `src/config.ts` after applying CLI > env > config file > default precedence so
  invalid ports from environment variables or config files are rejected consistently.
- Surface newer fields in CLI `--text` output: `read` (`aliasDetails` IDs, `frontCardHint`/`backCardHint`, active
  `features`), `status` (`Gates`, `Powerups`), `update` (echoed `frontCardHint`/`backCardHint`), and `plan-*`
  (`steps=completed/total`).
- Bump `remnote_get_playbook` to `1.17.0` with `aliasDetails` discovery guidance and update `SKILL.md` and command/tool
  reference docs.

## [0.23.0] - 2026-12-20

### Added

- Add `remnote_create_multiple_choice` MCP tool (bridge action `create_multiple_choice`, write timeout 60 s default /
  180 s max) and bundled CLI command `remnote-cli create-mcq`:
  - Creates a native RemNote multiple-choice card atomically in one call with the correct option placed first (SDK
    0.0.46 has no correct-answer setter; RemNote treats index `0` as correct by default and shuffles options in
    practice), `mc` powerup on the question, `isCardItem` on each option, optional Extra Card Detail rationales under
    options, and an optional Extra Card Detail explanation under the question.
  - Validates all inputs before creating any Rem (at least 2 options, unique trimmed texts, exactly one matching
    `correctOption` by 0-based index or exact option text) and rolls back created Rems on failure.
  - Optional `frontCardHint` writes `card-hint-back` onto the question text (verified live in RemNote's MC study UI as
    a lightbulb hint pill on both front and answered views); `backCardHint` is intentionally excluded because native MC
    cards are forward-only and never render `card-hint-front`.
  - CLI `create-mcq` supports single mode (`--question`, repeatable `--option`, repeatable `--rationale <index:text>`,
    `--correct-index`/`--correct-text`, `--parent-id`, `--explanation`, `--front-card-hint`, `--timeout-ms`) and
    sequential bulk `--file` JSON array mode (reports created IDs and per-item failures without aborting the batch).
- Bump `remnote_get_playbook` to `1.16.0` with MCQ-creator guidance, regenerate MCPB metadata, and update `AGENTS.md`,
  `skills/remnote/SKILL.md`, `docs/guides/tools-reference.md`, and `docs/guides/remnote-cli-command-reference.md`.

## [0.22.2] - 2026-12-20

### Fixed

- Fix `remnote_plan_*` `captureParentState` pagination on `query_cards`: follow-up cursor pages now send only
  `{ cursor, limit }`, avoiding rejection when a parent has more than 150 children or exceeds the 28,000-character
  `query_cards` soft cap.
- Fix `remnote_plan_undo` for both move and reorder plans so an `original`-order state with changed
  content/marks/learning stamps (`intact: false`) is refused instead of transitioning to `restored`.
- Classify all bridge read/write actions in `websocket-server.ts` (`create_table`, `create_table_row`,
  `create_link_rem`, `set_rich_text`, `set_image_size`, `set_font_size`, `add_source`, `query_cards`,
  `get_property_values`, plus payload-aware `manage_portal`) so they get 60 s write / 30 s read defaults and
  unknown-outcome timeout guidance on writes instead of the legacy 15 s timeout.
- Preserve JSON escape sequences (such as `\n`) in inline CLI JSON flags (`set-rich-text --rich-text-json`,
  `update --rich-text-json`/`--rich-text-back-json`, and `create-table-row --values-json`) instead of un-escaping
  `\n` into raw control characters before `JSON.parse()`.
- Raise the CLI `McpServerClient` MCP SDK request timeout above the server's 60 s default write timeout (and any
  explicit `timeoutMs + 10000`) so server-side timeout errors and unknown-outcome guidance surface intact and
  `--timeout-ms` values above 60 s are not cut off early.
- Forward empty `--expected-title ""` on `remnote-cli delete-note`, reject non-numeric trailing characters in
  `--expected-descendant-count` and `query-cards --limit`, pass `subprogram` to `checkPayloadForFlags` in `journal`,
  and update `SEARCH_BY_TAG_TOOL` / `search-by-tag --timeout-ms` help text from 60000 ms (default 15000 ms) to
  180000 ms (default 30000 ms).
- Align `PLAYBOOK_TOOL.outputSchema` (`outputViews`, `navigationPresets.branchTraversal`), fix `--include-content` ->
  `--content-mode` in `skills/remnote/SKILL.md`, and align `docs/guides/tools-reference.md` and
  `docs/guides/remnote-cli-command-reference.md` with the current contract.

## [0.22.3] - 2026-12-20

### Fixed

- `remnote_update_note` highlight now accepts only numeric palette IDs (integer, or numeric string; color names such
  as `"Yellow"` are rejected during validation). The bridge likewise rejects non-numeric values before writing,
  preventing live plugin hangs from invalid highlight data.

## [0.22.1] - 2026-12-19

### Fixed

- Add `multipleChoice` and `isCardItem` to the `remnote_read_note` full-view `features` output schema
  (`CONTROLLED_FEATURES_SCHEMA`). The bridge has returned these fields since 0.22.0, so strict output validation
  rejected every full-view read; `view: "standard"` was the workaround until this patch.

## [0.22.0] - 2026-12-19

### Added

- Native multiple-choice support: `remnote_status.powerupRemIds` now includes `mc` (Multiple Choice), and
  `remnote_set_rem_features` gains `multipleChoice` (apply/remove the `mc` powerup on a question Rem),
  `isCardItem` (mark/unmark an option Rem as a card item), and `multipleChoiceCorrectAnswer` (attempted via SDK
  setter when available; otherwise the result returns `multipleChoiceCorrectNote` — RemNote treats the first option
  as correct by default and shuffles options in practice, so place the correct option first or mark it in RemNote).
  Full-view `features` readback includes `multipleChoice` and `isCardItem`. CLI `set-rem-features` gains
  `--multiple-choice`/`--no-multiple-choice`, `--card-item`/`--no-card-item`, and
  `--multiple-choice-correct`/`--no-multiple-choice-correct`.

### Changed

- Update `remnote_get_playbook` (1.14.0) with native MCQ creation guidance and the `mc` powerup ID.

## [0.21.0] - 2026-12-19

### Added

- Extend `remnote_plan_preview` with sibling reorder plans (`action: "reorder"`, `parentRemId`): explicit target
  `order`, stable sorts by `title`, `extraCardDetail` (asc moves Extra Card Detail Rems last), or `property`
  (`propertyRemId`; numeric/text aware, missing values last, ties keep existing order), and optional `subsetRemIds` to
  reorder/sort selected children in their existing slots. Preview returns computed same-parent `moves`; previews reject
  no-op reorders and never write. `apply`/`undo` execute computed move sequences with before/after verification and
  stale/diverged/content-change guards; `verify` reports `completed`/`total` step progress. New CLI command
  `remnote-cli plan-reorder` (32 CLI commands total).
- Extend `remnote_update_note` (and `remnote-cli update`) with direct card-hint editing: `frontCardHint` and
  `backCardHint` (set, or `null`/empty to clear; CLI `--front-card-hint`/`--back-card-hint` and
  `--clear-front-card-hint`/`--clear-back-card-hint`). Hint edits compose with title/rich text/highlight updates and
  echo current `frontCardHint`/`backCardHint` when hints were supplied.
- `remnote_create_table` now validates and normalizes requested column types (aliases accepted), rejects unknown type
  names before creating anything, applies types when the SDK exposes a property-type setter with readback
  verification, and reports `typeApplied: false` plus an explanatory `typeNote` when unsupported (SDK 0.0.46 exposes
  only `getPropertyType()`). New bridge action `get_property_values` backs property sorting.

### Changed

- Update `remnote_get_playbook` (1.13.0) with reorder-plan, direct card-hint, and column-type guidance; update tool/CLI
  references, AGENTS contract maps, and the `remnote` skill.

## [0.20.0] - 2026-12-19

### Added

- Add optional WebSocket bridge authentication with `--ws-token <token>`, `REMNOTE_WS_TOKEN`, or
  `[server] wsToken`: the server requires a matching `authToken` in the plugin 'hello' message
  (constant-time comparison, rejected with close code 1008 on mismatch). Servers without a
  configured token keep accepting legacy tokenless hellos.
- Add a server heartbeat deadline: after the bridge identifies, the server pings it on an interval
  and closes dead connections (1001 "Heartbeat timeout") when pongs stop (defaults: 30 s interval,
  60 s timeout).
- Add reversible move-plan journal tools `remnote_plan_preview`, `remnote_plan_apply`,
  `remnote_plan_verify`, `remnote_plan_undo` and CLI commands `plan-preview`, `plan-apply`,
  `plan-verify`, `plan-undo`. Receipts (mode 0600) persist before/after parent orders plus
  content/marks/learning stamps under `~/.remnote-mcp-server/plans` (`REMNOTE_PLANS_DIR` override);
  stale previews and diverged or content-changed states are refused without writing, and apply/undo
  verify before and after the move.
- Add `scripts/live-ws-smoke.cjs` (`npm run smoke:live:ws`): a companion-impersonating live
  WebSocket smoke test that exercises the bridge action surface and plan journal in a throwaway
  document and cleans up.

### Changed

- Update `remnote_get_playbook` (1.12.0) with reversible move-plan guidance; update tool/CLI
  references, AGENTS contract maps, and the `remnote` skill.

### Fixed

- Plan stamps now ignore volatile list position and hierarchy fields (including legacy `_sourceIndex`
  and `parentRemId`/`parentTitle`/`ancestors` in `list_children` rows) so sibling reordering and
  cross-parent moves do not register as a content/marks/learning change.

## [0.19.0] - 2026-12-19

### Added

- Add `remnote_create_table`, `remnote_create_table_row`, `remnote_manage_portal`,
  `remnote_create_link_rem`, `remnote_query_cards`, `remnote_set_rich_text`,
  `remnote_set_image_size`, `remnote_set_font_size`, and `remnote_add_source` MCP tools
  (28 tools total), with matching `remnote-cli` commands (`create-table`, `create-table-row`,
  `manage-portal`, `create-link-rem`, `query-cards`, `set-rich-text`, `set-image-size`,
  `set-font-size`, `add-source`).
- Extend `remnote_update_note` with `mergeFromRemId` and typed `richText`/`richTextBack` token arrays
  (text, exact Rem reference, http(s) image, http(s) link, code).
- Protect literal `→` arrows in markdown writes and stop cloze/multiline-card hint annotations from
  leaking into rendered titles; render http(s) `qId` inline links as markdown links.
- Update `remnote_get_playbook` (1.11.0) with query_cards, table/portal/link, rich-text token, image
  sizing, heading size, and source guidance; update tool/CLI references and the `remnote` skill.

### Fixed

- Fix `remnote_create_table` output schema and `remnote-cli create-table` text output to expose
  `tablePortalRemId` and treat `tableRemId` as the canonical table Rem ID accepted by
  `remnote_create_table_row` and `remnote_read_table`.

## [0.18.1] - 2026-12-19

### Added

- Add real RemNote alias writes through `remnote_create_note`, `remnote_update_note`, `remnote-cli create`, and
  `remnote-cli update`, with normalization, idempotency, exact removal, Unicode preservation, and MCP/MCPB/CLI parity.
- Add optional `aliasId` to `remnote_set_property` `rem_reference` values (and `--rem-reference-alias-id` on
  `remnote-cli set-property`) so properties can reference a specific alias of a Rem instead of its primary name;
  the bridge verifies the alias belongs to the referenced Rem.
- Add optional `highlight` to `remnote_update_note` (and `--highlight`/`--clear-highlight` on
  `remnote-cli update`) to apply or remove text highlighting by palette ID without changing Rem content.
- Add guarded `remnote_delete_note` (and `remnote-cli delete-note`): dry-run by default with descendant counts,
  `expectedTitle`/`expectedDescendantCount` confirmation, gated by the bridge `acceptDeleteOperation` setting
  (default off) and exposed via `remnote_status` and the playbook.
- Add `remnote_set_rem_features` (and `remnote-cli set-rem-features`) for Extra Card Detail, Todo, Code, quote/list-item,
  and applied-template writes, with MCP/MCPB/CLI parity.
- Expose card hints and controlled features in full views (`frontCardHint`/`backCardHint` on search/read results,
  `features` plus `rawText`/`rawBackText` on `remnote_read_note`); markdown writes convert `/extra` lines to Extra Card
  Detail powerups and `/hint` lines under a card to card-hint metadata.
- Add per-call `timeoutMs` to every bridge-backed tool (writes default 60000 ms, reads 30000 ms, max 180000 ms) with
  action-category defaults in the WebSocket server; timed-out writes now report unknown outcome with
  verify-before-retry guidance instead of a bare timeout.
- Add `powerupRemIds` (built-in powerup code to Rem ID map: `x`, `t`, `cd`, `at`) to `remnote_status` output for
  exact-ID powerup tag workflows.
- Add the flashcard paste/markdown validator `skills/remnote/scripts/check_remnote_text.py` (`--mcp`, `--json`,
  `--strict`) and card-quality gates `skills/remnote/references/card-quality.md`, referenced from
  `skills/remnote/SKILL.md`.

### Changed

- Define synchronized minor releases as the compatibility boundary for new bridge/server protocol features while
  preserving patch-level wire compatibility.
- Clarify and validate across MCP, MCPB, and CLI that `remnote_replace_children` removes only direct content children
  while preserving parent identity, title, aliases, document status, tags, and properties.

### Removed

- Remove the redundant bridge capability list and `media.images.v1` negotiation; matching bridge/server minor versions
  now provide the complete protocol contract.

## [0.17.0] - 2026-07-17

### Added

- Add opt-in image metadata to `remnote_read_note` and capability-gated `remnote_get_media` retrieval for
  RemNote-managed PNG, JPEG, GIF, and WebP images using MCP-native image content. Contributed by Charles
  (`@charleseze356`).
- Add confined media-root discovery/configuration through repeatable `--media-root`, `REMNOTE_MEDIA_ROOTS`, and
  `[server].mediaRoots`, with symlink/traversal checks, unique-match resolution, MIME sniffing, and 5 MiB default /
  10 MiB hard inline limits. Contributed by Charles (`@charleseze356`).
- Add `remnote-cli read --include-media-metadata` and overwrite-safe `remnote-cli get-media --output` parity for
  discovering and saving managed images.
- Add `parentRemId` to `remnote_search` input schema and `--parent-id` option to `remnote-cli search` for scoped
  subtree search. Contributed by Twb06.
- Add exact-ID tag/table property writes through `remnote_set_property` and `remnote-cli set-property`, supporting
  text, Rem-reference/select-option, and clear value payloads.
- Add exact inline Rem reference guidance for `[[id:<remId>]]` in markdown-capable write fields across MCP tools,
  `remnote-cli`, and `remnote_get_playbook`.

### Changed

- Require Node.js `22.13.0` or newer, use Node.js 24 LTS for local development, and validate both Node.js 22 and 24 in
  CI now that Node.js 20 is end-of-life.
- Update `remnote_search` tool docs, CLI reference, agent skill guidance, `remnote_get_playbook`, and smoke-test
  instructions for scoped search with `parentRemId` and document cursor limitations.
- Improve live validation fixture setup and failure reporting for persistent RemNote table, tag, and media fixtures
  across MCP, MCPB, CLI, and smoke tests.
- Link the canonical cross-repo pull request validation and adoption workflow for maintainers and coding agents.

### Fixed

- Make Node.js environment checks reject malformed versions cleanly and report a missing `.nvmrc` without leaking
  shell errors.
- Reject empty `parentRemId` values for `remnote_search` instead of treating them as unscoped search.
- Mark structured content node `children` arrays optional in `remnote_search` and `remnote_read_note` output schemas,
  matching bridge responses that omit `children` for leaf nodes. Contributed by Charles (`@charleseze356`).

### Security

- Validate bridge media locators at runtime and read matched files through bounded handles so symlink replacement,
  stale identity, malformed payloads, and files changing during retrieval fail closed.

## [0.16.0] - 2026-06-05

### Added

- Add document-status support through `remnote_set_document_status`, `remnote-cli set-document-status`,
  `remnote_create_note.asDocument`, and `remnote-cli create --as-document`.
- Add discovery-oriented API support for parent-first `ancestors`, compact/full output `view`, `remnote_list_children`,
  and dry-run-first `remnote_move_note`.
- Add advanced RemNote MCP use-case documentation for knowledge-base discovery, tag design, reviewed exact-ID tag
  writes, and strict audit loops.
- Add cursor paging support to `remnote_search`, `remnote_search_by_tag`, `remnote-cli search`, and
  `remnote-cli search-by-tag`, with `hasMore`, `nextCursor`, and explicit snapshot-cap truncation metadata.
- Add bounded per-call bridge wait timeout support for `remnote_search_by_tag.timeoutMs` and
  `remnote-cli search-by-tag --timeout-ms`.
- Add `inlineRefs` metadata to `remnote_search`, `remnote_search_by_tag`, and `remnote_read_note` output schemas so
  clients can follow inline Rem references by exact target Rem ID.
- Add `remnote_search_by_tag.resultMode` and CLI `search-by-tag --result-mode` for direct tagged Rem results while
  preserving context navigation with `matchedRems`.

### Changed

- Update `remnote_get_playbook`, tool docs, and bundled `remnote-cli` skill guidance for document status, hierarchy
  traversal, cursor paging, direct-tag verification, exact-ID writes, and tag/table retrieval workflows.

### Fixed

- Fix bundled CLI runtime mapping for `list-children` and `move-note`.

## [0.15.0] - 2026-05-15

### Added

- Add split RemNote write tools: `remnote_insert_children`, `remnote_replace_children`, and `remnote_update_tags`, plus
  matching `remnote-cli` commands for ordered child insertion, destructive child replacement, and exact-ID tag mutation.
- Add exact-ID tag assignment to `remnote_append_journal` and `remnote-cli journal --tag-ids`.
- Add `remnote-mcp-server daemon` lifecycle commands for detached background startup, status, logs, graceful shutdown,
  duplicate-start protection, stable log routing, and macOS `launchd` login persistence.
- Add `~/.remnote-mcp-server/config.toml` for persistent server and daemon defaults, including ports, host, log levels,
  file logs, and WebSocket request/response JSON Lines logs.
- Add end-user validation guidance for MCP setup checks, including a zero-config agent validation prompt.

### Changed

- Change `tags` output metadata to preserve exact tag Rem IDs plus names as `{ tagRemId, name }` objects.
- Change `remnote_search_by_tag` and `remnote-cli search-by-tag --tag-id` to search by exact tag Rem ID instead of tag
  name or alias lookup.
- Update `remnote_get_playbook` guidance for the split write tools and exact-ID tag fields without expanding the
  playbook shape.
- Limit `remnote_update_note` and `remnote-cli update` to metadata title updates so child and tag writes use focused
  non-duplicative interfaces.
- Change `remnote_create_note` and `remnote-cli create` to use exact tag Rem IDs via `tagRemIds` / `--tag-ids` instead
  of name-based `tags` / `--tags`.
- Generate MCPB manifest tools and fallback tool metadata from the canonical server tool definitions instead of
  maintaining those copies by hand.
- Add daemon startup, status, log, and macOS persistence pointers to installation, configuration, and troubleshooting
  docs.
- Make daemon lifecycle commands launchd-aware on macOS when the LaunchAgent is installed, and document the shared
  control surface.
- Update agent-assisted live integration safeguards so agents preflight port `3001`, refuse to run when an existing
  server is listening, and use `run-agent-integration-test.sh --preflight-only` for the same guard as real live runs.
- Clarify setup documentation for the official bridge plugin, compatible `remnote-mcp-server` versions, and explicit
  `remnote-mcp-server` versus `remnote-cli` documentation targets.

### Fixed

- Keep advertised MCPB Markdown files covered by Prettier format and format-check scripts.
- Keep generated `dist` and `coverage` output out of Vitest test discovery when integration tests are excluded.
- Prevent TypeScript builds from emitting `dist` artifacts when compilation reports errors.
- Normalize `remnote-cli` endpoints ending in `/mcp/` without appending a duplicate `/mcp` path.
- Normalize `remnote-mcp-stdio` endpoints ending in `/mcp/` without appending a duplicate `/mcp` path.
- Bound `remnote-mcp-server` signal shutdown so failed or stuck cleanup exits instead of hanging silently.
- Fix OpenAI/Codex tool registration compatibility by removing top-level JSON Schema composition keywords from
  advertised MCP tool input schemas while keeping server-side validation strict.
- Align MCPB manifest and fallback tool metadata with the split write tools so local Claude Desktop/MCPB clients no
  longer see stale `remnote_update_note` content/tag fields or name-based create tags.
- Tighten runtime validation for split child insertion and tag updates while keeping advertised MCP JSON schemas
  client-compatible.

## [0.14.2] - 2026-05-08

### Changed

- Reject RemNote bridge WebSocket connections that do not send a compatible bridge `hello.version`, with a clearer
  disconnect reason and server log message pointing users to `MCP/OpenClaw Automation Bridge`.
- Added prominent README troubleshooting guidance for wrong or incompatible RemNote Marketplace plugin installs,
  including the related `quentintou/remnote-mcp-bridge#8` report.
- Updated Claude Desktop / Cowork setup docs to clarify that local MCPB works for Cowork in the Claude Desktop app
  when desktop extensions are enabled, while remote connectors remain required for web/mobile, cloud-hosted clients,
  and managed deployments without local MCPB.

## [0.14.1] - 2026-05-08

### Added

- Added a `remnote-local` MCPB package for Claude Desktop that proxies stdio MCP calls to a locally running
  `remnote-mcp-server` Streamable HTTP endpoint without public HTTPS, including setup docs, screenshots, and official
  MCPB references.
- Added `remnote-mcp-server mcpb-path` to print the bundled Claude Desktop extension path after npm installation.
- Added the `remnote-mcp-stdio` executable for local MCP clients that consume stdio servers, including help/version
  output and smoke-test commands in the configuration guide.
- Added Codex TUI and Codex.app configuration documentation covering Streamable HTTP MCP, `remnote-mcp-stdio`, and
  `remnote-cli` skill setup.
- Added MCP protocol compatibility guidance clarifying that `2025-11-25` initialize requests are supported and separate
  from bridge/server package versions.
- Added clearer stdio proxy prerequisites and cross-links between the generic stdio MCP client section and the Codex
  stdio setup example.

### Changed

- Reordered the README AI client setup list to include Codex and prioritize the local Claude Desktop MCPB path before
  remote connector setup.
- Updated documentation and agent repo maps to reflect that the old standalone `remnote-cli` repository is
  discontinued and the maintained CLI lives in this package.

## [0.14.0] - 2026-05-07

### Added

- Bundled the `remnote-cli` executable into the `remnote-mcp-server` package. The package now provides both
  `remnote-mcp-server` and `remnote-cli`.
- Added local `link-cli.sh` and `unlink-cli.sh` helpers for linking both executables during development.

### Changed

- Consolidated CLI installation guidance around `npm install -g remnote-mcp-server`; the old standalone
  `remnote-cli` package is now treated as a legacy migration path.
- Updated agent-assisted and manual integration workflows so the direct MCP and bundled CLI paths run through the
  unified MCP server, with `--suite mcp|cli|all` for targeted reruns.
- Added server-owned CLI command, troubleshooting, demo, and skill documentation.

## [0.13.1] - 2026-05-06

### Changed

- Increased the RemNote bridge request timeout from 5 seconds to 15 seconds.

## [0.13.0] - 2026-04-24

### Added

- Added optional `tags` metadata to `remnote_search`, `remnote_search_by_tag`, and `remnote_read_note` output
  schemas, including structured child nodes.

## [0.12.0] - 2026-04-09

### Added
- Added OAuth 2.1 support (`LocalhostOAuthProvider`) so MCP clients that proactively initiate OAuth, including
  Claude Code with MCP SDK 1.26 and newer, can connect successfully.
- OAuth client registrations and authorization requests are auto-approved locally, tokens stay in memory only, and
  clients re-authenticate automatically after server restart.

### Changed
- Expanded the Claude Desktop / Cowork configuration guide with remote connector setup steps and aligned the docs
  with the current OAuth flow.

### Fixed
- Returned `structuredContent` for tools with `outputSchema`, so strict MCP clients accept successful tool results.
  Thanks to @gasteigerjo for PR #7, which added this support.

## [0.11.0] - 2026-03-27

### Added
- Added the `remnote_read_table` tool for reading Advanced Table data with pagination and column filtering.
- Added a `companion_info` WebSocket handshake so the bridge sidebar can identify a connected MCP server instance and
  show its version.

### Changed
- Changed `remnote_read_table` input validation to require exactly one explicit identifier: `tableRemId` or
  `tableTitle`.

### Fixed
- Hardened `run-agent-integration-test.sh` to build the MCP server before startup, stop the CLI daemon before MCP
  startup, reuse server-log context on timeouts, and stop the MCP server it started after runs.

## [0.10.0] - 2026-03-18

### Documentation

- Updated `README.md` capability and MCP tool summaries to reflect hierarchical markdown and flashcard creation.
- Pointed server setup/troubleshooting docs to the bridge repo's connection lifecycle guide as the canonical connection reference.

## [0.9.0] - 2026-03-17

### Added
- Enhanced `remnote_create_note` with direct hierarchical tree creation and flashcards via RemNote native markdown syntax.

### Changed
- Updated `remnote_create_note` input schema:
  - Made `title` optional (at least one of `title` or `content` must be provided).
- Updated `remnote_create_note` output schema to return plural `remIds` and `titles` arrays.
- Clarified unified create-note docs and added integration coverage for markdown-tree retrieval.

### Documentation

- Clarified across setup guides that MCP clients must use HTTP transport (`http://localhost:3001/mcp`), not `stdio`.
- Updated the startup flow to reflect automatic bridge startup on plugin activation; opening the Automation Bridge
  sidebar panel is now optional for status and manual reconnect.
- Replaced misleading plugin auto-reconnect wording with the current background retry plus manual-`Reconnect` behavior.

### Attribution

- Most of the cross-repo `create_note` / markdown-tree work in this release was implemented by @Twb06.

## [0.8.0] - 2026-03-04

### Added

- Added `replaceContent` support for `remnote_update_note` in MCP input validation and tool schemas.
- Added schema-level validation that rejects `appendContent` + `replaceContent` in one update request.
- Added `remnote_get_playbook`, a read-only MCP tool that returns navigation defaults, content-mode guidance, and a
  short decision tree for MCP agents.
- Added `outputSchema` metadata for `remnote_create_note`, `remnote_update_note`, `remnote_append_journal`,
  `remnote_status`, and `remnote_get_playbook`.

### Changed

- Updated tool reference docs for `remnote_update_note` to document direct-child replace semantics, empty-string clear
  behavior, and bridge write/replace policy gates.
- Updated `remnote_search`/`remnote_read_note`/`remnote_status` tool descriptions to make status-first preflight and
  ID-first traversal recommendations explicit for non-skill MCP clients.
- Refreshed ChatGPT docs screenshots and flow in `docs/demo.md` and
  `docs/guides/configuration-chatgpt.md` with a status-check + synthesis + diff sequence.

## [0.7.0] - 2026-03-01

### Changed

- `remnote_read_note` now accepts `includeContent: "structured"` in MCP input validation and tool schemas, aligning
  server contracts with bridge/CLI structured read traversal.
- `remnote_read_note` output schema now documents optional `contentStructured` for structured mode.

### Fixed

- Stabilized logger coverage runs in CI by enabling automatic directory creation for file logger destinations and
  hardening logger tests against async transport timing races.
- Added/updated unit and integration coverage for `remnote_read_note` structured mode schema validation and request
  pass-through.

## [0.6.0] - 2026-02-25

### Added

- `remnote_status` now includes `serverVersion` and `version_warning`, powered by bridge `hello` handshake tracking to
  surface bridge/server 0.x minor-version mismatches.
- Added `remnote_search_by_tag` with the same content controls as `remnote_search`
  (`includeContent`, `depth`, `childLimit`, `maxContentLength`).
- `remnote_search` and `remnote_read_note` output schemas now include richer bridge metadata:
  `headline`, `aliases`, `parentRemId`, `parentTitle`, and `contentProperties`.
- `remnote_search` now supports `includeContent: "structured"` and returns `contentStructured` payloads for
  downstream navigation.

### Changed

- **BREAKING**: Search/read `includeContent` changed from boolean to string mode
  (`'none' | 'markdown'`; search also supports `'structured'`).
- **BREAKING**: `remnote_read_note` no longer returns `children`; `content` now returns rendered markdown subtree
  output, and `detail` was removed from search/read schemas.
- Default content/query limits changed: read depth now defaults to 5, plus schema defaults for `childLimit` and
  `maxContentLength`.

### Fixed

- `remnote_status` now reports compatibility warnings for legacy 0.5.x bridge plugins that do not send `hello`, by
  falling back to `pluginVersion` from `get_status`.
- Stabilized websocket startup and logger file handling in automated tests to reduce intermittent
  environment-sensitive failures.

## [0.5.1] - 2026-02-24

### Changed

- Improved invalid MCP session error responses to explicitly indicate session reinitialization is required after
  restart/expiry, with structured error metadata for clients and diagnostics.

### Documentation

- Added troubleshooting guidance for Claude Code `Invalid session ID` errors after restarting `remnote-mcp-server`,
  including restart/refresh steps and log checks.

## [0.5.0] - 2026-02-21

### Added

- Added `outputSchema` metadata for `remnote_search` and `remnote_read_note`, including `detail`, `remType`, and
  `cardDirection` response fields for AI clients.
- Search responses now include `detail`, `remType`, and `cardDirection`.
- Added end-to-end integration test tooling with `npm run test:integration` and a standalone `./run-status-check.sh`
  helper.
- Added ChatGPT setup documentation with screenshots and linked it from quick-start/docs navigation.

### Changed

- Increased search default limit from 20 to 50 and maximum limit from 100 to 150.
- Reorganized setup docs to reduce overlap and centralize remote-access guidance.

### Removed

- Removed `preview` from search responses to align with bridge plugin output.

## [0.4.0] - 2026-02-14

### Added

- Host binding configuration for HTTP and WebSocket servers
- `--http-host` CLI option to control HTTP server binding address
- `REMNOTE_HTTP_HOST` environment variable for HTTP server binding
- Support for binding HTTP server to `0.0.0.0` for remote access (Docker, VPS deployments)
- Host validation in CLI with support for localhost, 127.0.0.1, 0.0.0.0, and valid IPv4 addresses

### Changed

- HTTP server can now bind to configurable host address (default: 127.0.0.1)
- Improved logging to show bound host addresses on startup
- Updated all tests to pass host parameters to server constructors

### Security

- WebSocket server host binding enforced to localhost (127.0.0.1) only - cannot be overridden
- Ensures RemNote plugin connection is never exposed remotely

### Documentation

- Streamlined README.md, created `docs/guides/` with focused guides
- Created dedicated configuration guides for each AI client (Claude Code, Accomplish, Claude Cowork)
- Fixed curl examples to include required `Accept: application/json, text/event-stream` header
- Corrected ngrok documentation: clarified 0.0.0.0 is for Docker/VPS, not needed for ngrok
- Enhanced demo documentation with multi-client examples (Claude Code, Accomplish, Claude Cowork)

### Internal

- Fixed intermittent test failures on GitHub Actions caused by race condition between HTTP server start and connection
  readiness
- Fixed intermittent logger test failures on GitHub Actions caused by missing directory creation before file logger
  instantiation

## [0.3.1] - 2026-02-12

### Fixed

- Fixed crash on global installation when `pino-pretty` (devDependency) is unavailable
  - Added graceful fallback to JSON logging when pretty transport initialization fails
  - Logs warning to console when pretty logging unavailable but requested
  - Maintains development experience while ensuring production robustness

## [0.3.0] - 2026-02-12

### Added

- Comprehensive logging infrastructure with Pino logger
- CLI argument parsing with Commander for server configuration
- Configurable log levels (debug, info, warn, error) for console and file output
- Optional file logging with separate log level control
- Optional request/response logging to JSON Lines files for debugging
- Verbose mode (`--verbose`) for quick debug logging enablement
- CLI flags for port configuration (`--ws-port`, `--http-port`)
- Structured logging throughout the application with contextual information
- Debug-level logging for detailed troubleshooting
- Request timing and duration tracking in logs
- Graceful error handling with comprehensive error logging

### Changed

- Startup message now includes version number and port information
- All console.error calls replaced with structured Pino logging
- Server startup sequence now validates configuration before starting services
- Environment variable configuration now validated with better error messages
- Port validation moved earlier in startup process for faster failure feedback

### Dependencies

- Added `pino@^9.6.0` for structured logging
- Added `commander@^13.0.0` for CLI argument parsing
- Added `pino-pretty@^11.0.0` (dev) for human-readable development logs

## [0.2.1] - 2026-02-11

### Added

- `publish-to-npm.sh` script to automate npm publishing workflow with proper error checking
  - Pre-flight checks: git clean, npm authentication, package.json validation
  - Automatic code quality verification via `./code-quality.sh`
  - Package contents verification with `npm pack --dry-run`
  - User confirmation required before actual publish
  - Post-publication git tag creation and push
  - Success summary with next-step reminders (GitHub release, CHANGELOG update)

## [0.2.0] - 2026-02-11

### Changed

- **BREAKING**: Transport refactored from stdio to Streamable HTTP (SSE)
  - Users must start server independently with `npm start` or `npm run dev`
  - Server runs as long-running process on port 3001 (HTTP) and 3002 (WebSocket)
  - Claude Code configuration must use `http` transport type instead of `stdio`
  - Multiple Claude Code sessions can now connect to a single server instance
- TypeScript module resolution changed from "node" to "Node16" for SDK deep imports compatibility
- README.md "Claude Code CLI" section now includes complete `claude mcp` command examples
  - Shows `claude mcp add` command with expected output
  - Shows `claude mcp list` for verifying connection health
  - Shows `claude mcp remove` for unregistering the server
  - Positioned before manual configuration section as recommended approach

### Added

- Multi-agent support: Multiple AI agents can now connect to the same RemNote knowledge base simultaneously
- HTTP MCP server with Streamable HTTP (SSE) transport for session management
- New `REMNOTE_HTTP_PORT` environment variable (default: 3001)
- Express-based HTTP server with JSON parsing middleware
- Session lifecycle management: multiple concurrent MCP sessions with independent state
- Comprehensive HTTP server test suite (15 tests covering initialization, session management, SSE streams, and error
  cases)
- "Two-Component Architecture" section in README.md for consistency with RemNote MCP Bridge documentation

### Dependencies

- Added `express` ^5.2.0 for HTTP server
- Added `@types/express` ^5.0.0 for TypeScript support

### Fixed

- Fixed `remnote_status` tool action name mismatch (server sent 'status', plugin expected 'get_status')

## [0.1.3] - 2026-02-07

### Added

- Demo documentation with screenshot showing Claude Code searching RemNote via MCP Bridge & Server
  - New `docs/demo.md` with visual demonstration
  - Demo section in README.md with preview image
  - Screenshot file: `docs/remnote-mcp-server-demo.jpg`
- npm package badge in README.md linking to npm registry page
- npm installation instructions as recommended installation method in README.md
  - Global installation via `npm install -g remnote-mcp-server`
  - Uninstall instructions for both npm and source installations
- Enhanced troubleshooting section covering both npm and source installation methods

## [0.1.2] - 2026-02-07

### Added

- Documentation of multi-agent limitations in README.md
  - Explains 1:1:1 architecture constraint (one AI agent ↔ one server ↔ one RemNote connection)
  - Details three architectural constraints: stdio point-to-point transport, single-client WebSocket, port binding
  - Provides practical implications and alternative approaches for users needing multiple agents
  - Notes planned migration to HTTP transport (SSE) which would enable multi-agent support
- Comprehensive testing infrastructure with Vitest (95 tests)
  - Unit tests for WebSocketServer, tools, schemas
  - Coverage thresholds enforced (80% lines/functions/statements, 75% branches)
- Code quality tools
  - ESLint with TypeScript-specific rules
  - Prettier for consistent code formatting
  - `./code-quality.sh` script for unified quality checks
- CI/CD integration
  - GitHub Actions workflow running all quality checks on push/PR
  - CI status badge in README
- npm scripts for testing, linting, and formatting
- Test helpers and mock implementations for isolated testing

### Changed

- MCP server version is now dynamically read from package.json instead of being hardcoded in src/index.ts

## [0.1.1] - 2026-02-07

### Added

- README.md now includes explanation of stdio transport architecture and its implications (lifecycle management, message
  protocol, logging constraints)
- AGENTS.md now references `.agents/dev-documentation.md` for documentation guidelines
- AGENTS.md now includes critical reminder to read `.agents/dev-workflow.md` before writing code or docs
- README.md now includes inline verification step for `npm link` using `which` command with concise explanation of what
  npm link creates
- README.md now explains Node.js environment requirement for Claude Code CLI to execute the `remnote-mcp-server` command
- LICENSE file (MIT License)
- Repository, homepage, and bugs fields in package.json for npm registry
- Files field in package.json to explicitly control published files
- prepublishOnly script to ensure build before publishing
- Additional keywords for improved npm discoverability
- Publishing documentation in docs/publishing.md for maintainers

### Fixed

- Version mismatch between package.json (0.1.0) and MCP server declaration (was 1.0.0)
- Corrected critical configuration error in all documentation files that would prevent users from successfully setting
  up the server

### Changed

- **BREAKING**: Documentation now shows correct Claude Code configuration format using `~/.claude.json` with
  `mcpServers` key instead of deprecated `~/.claude/.mcp.json` format
- Completely rewrote README.md for better user experience with comprehensive installation, verification,
  troubleshooting, and usage examples
- Updated AGENTS.md with correct configuration format and deprecation notices
- Updated IMPLEMENTATION.md with correct configuration examples

### Removed

- Deleted CLAUDE_CODE_CONFIG.md (content consolidated into README.md and AGENTS.md to eliminate redundancy)

## [0.1.0] - 2026-02-06

### Added

- Initial release: RemNote MCP Server
- WebSocket server for RemNote plugin bridge
- MCP stdio transport for Claude Code integration
- Six RemNote tools: create_note, search, read_note, update_note, append_journal, status
- Request/response correlation with UUID tracking
- 5-second request timeout handling
- Heartbeat support (ping/pong)
- Single-client connection model
- Graceful shutdown handling (SIGINT/SIGTERM)
- Zod schema validation for all tool parameters
- TypeScript strict mode compilation
- Development mode with hot reload
- Global npm linking support
