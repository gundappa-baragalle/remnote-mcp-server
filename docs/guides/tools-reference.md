# MCP Tools Reference

Complete reference for all RemNote MCP tools available through the server.

## Overview

The RemNote MCP Server exposes tools that allow AI agents to interact with your RemNote knowledge base. Tools are
automatically available in any connected MCP client.

Tools with an `outputSchema` return machine-readable data in MCP `structuredContent` and also include the serialized
JSON in a top-level `content` text block for compatibility with older clients and transcripts. This follows the
[MCP tools specification](https://modelcontextprotocol.io/specification/2025-11-25/server/tools).

Bridge actions are serialized FIFO by the plugin (`get_status` exempt). Every bridge-backed tool accepts an optional
`timeoutMs` per-call bridge wait timeout: writes default to 60000 ms, reads to 30000 ms, maximum 180000 ms. A timed-out
write may still complete in RemNote — verify current state before retrying and never blindly retry writes.

## Tool Summary

| Tool | Description | Use Case |
|------|-------------|----------|
| `remnote_create_note` | Create new notes or flashcards | Adding new knowledge, ideas, references, or flashcards. Supports hierarchical markdown, real aliases, exact tag Rem IDs, and optional root document status. |
| `remnote_search` | Search knowledge base | Finding existing notes, exploring topics |
| `remnote_search_by_tag` | Search by exact tag Rem ID | Finding ancestor context for tagged notes |
| `remnote_get_referencing_rems` | Inbound references via `remsReferencingThis()` | Concept backlinks & `pquestions` rows referencing a concept |
| `remnote_read_note` | Read note content | Retrieving details, reading hierarchies |
| `remnote_get_media` | Retrieve managed image content | Fetching an embedded RemNote image by stable metadata ID |
| `remnote_list_children` | List direct child Rems | Cheap branch traversal without subtree rendering |
| `remnote_update_note` | Update note metadata/content | Renaming, aliases, highlighting, typed rich-text tokens, card hints, merging |
| `remnote_set_document_status` | Set document status | Dry-run-first document marking without removing concept/card status |
| `remnote_move_note` | Move a Rem safely | Dry-run-first hierarchy reorganization |
| `remnote_delete_note` | Delete a Rem and descendants | Guarded permanent deletion (dry-run default, bridge setting opt-in) |
| `remnote_set_rem_features` | Set powerup features | Extra Card Detail, Todo, Code, quote/list-item, applied template, Multiple Choice questions + card-item options |
| `remnote_create_table` | Create an Advanced Table | Table/tag + property columns from name/type definitions (types applied when the SDK exposes a setter) |
| `remnote_create_table_row` | Add a table row | Tagged row Rem with initial property values |
| `remnote_create_multiple_choice` | Create a native MCQ atomically | One-call question + `mc` + card-item options (correct option first) + Extra Card Detail rationales/explanation |
| `remnote_manage_portal` | Manage portals | Create portals, add/remove Rems, read included Rems without reparenting |
| `remnote_create_link_rem` | Create an external link Rem | http(s) link Rem with optional Title powerup text |
| `remnote_query_cards` | Inspect flashcards | Card IDs/types, history, due/last/wrong, study states, marks, paging |
| `remnote_set_rich_text` | Set raw rich text | Validated multi-line/formatted text elements on non-card Rems |
| `remnote_set_image_size` | Size images | Display width/height on a field or widths for descendant images |
| `remnote_set_font_size` | Set heading size | H1/H2/H3 or clear |
| `remnote_add_source` | Add a source | Attach an existing Rem (e.g. PDF) as a source |
| `remnote_plan_preview` | Preview a reversible move or sibling reorder plan | Saves a local receipt with before/after orders and content/marks/learning stamps |
| `remnote_plan_apply` | Apply a saved move/reorder plan | Stale-plan rejection, post-write verification |
| `remnote_plan_verify` | Verify a saved plan | Read-only state check (original/applied/partial/diverged), move-step progress, and stamp integrity |
| `remnote_plan_undo` | Undo an applied move/reorder plan | Restores original parent/order; refuses diverged states |
| `remnote_insert_children` | Insert child Rems | Ordered hierarchy maintenance, tag descriptions |
| `remnote_replace_children` | Replace direct child Rems | Explicitly approved destructive rewrites |
| `remnote_update_tags` | Mutate tags by exact Rem ID | Production tagging workflows |
| `remnote_set_property` | Set tag/table property values | Exact-ID property writes for property-bearing tags and tables |
| `remnote_append_journal` | Add to daily document | Journaling, logging, daily notes, optional exact tag Rem IDs |
| `remnote_read_table` | Read Advanced Tables | Fetching tabular rows, schema metadata, and filtered columns |
| `remnote_get_playbook` | Get operating playbook | Session preflight, traversal defaults, write safety guidance |
| `remnote_status` | Check connection health | Verifying setup, debugging |

## remnote_create_note

Create a new note/flashcard in RemNote with optional parent hierarchy, exact tag Rem IDs, and real aliases.

### Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `title` | string | No | The title of the note (optional if content is provided); supports `[[id:<remId>]]` |
| `content` | string | No | Child content as bullet points or hierarchical markdown; supports `[[id:<remId>]]` |
| `parentId` | string | No | Parent Rem ID to nest this note under |
| `tagRemIds` | string[] | No | Exact tag Rem IDs to apply |
| `asDocument` | boolean | No | Mark the created title/root Rem as a document while preserving flashcard/concept status |
| `aliases` | string[] | No | Alternate names on the explicit title/root Rem; requires `title` |

Aliases are trimmed, internal whitespace runs collapse to one space, and normalized duplicates or aliases equal to the
primary title are ignored. Comparison is case-sensitive and Unicode is preserved.

### Usage

**Create a simple note:**
```
Create a RemNote note titled "Project Ideas"
```

**Create with content:**
```
Create a note "Shopping List" with content:
- Milk
- Bread
- Eggs
```

**Create under a parent:**
```
Create a note "Chapter 1" under the note with ID abc123
```

**Create with tag Rem IDs:**
```
Create a note "Important Meeting" with tagRemIds ["workTagRemId", "urgentTagRemId"]
```

**Create with aliases:**
```
Create a note "The Shop on Main Street" with aliases ["Obchod na korze"]
```

**Create with an exact inline Rem reference:**
```
Create a note "Compound" with content "Component [[id:componentRemId]]"
```

**Create the root Rem as a document:**
```
Create a note "Project Brief" with asDocument true and content:
- Scope
- Decisions
```

**Create a flashcard:**
```
Create a Concept card titled "Photosynthesis" with content "Photosynthesis :: Process by which plants make food"
```

**Create from an outline or hierarchical note:**
```
Create a markdown tree:
- Programming Languages
  - Python
  - JavaScript
    - React
    - Node
- Databases
```

**Create flashcards via markdown:**
Since this uses RemNote's native markdown parser, you can create flashcards inline using `::` for Concept cards and `;;` for Descriptor cards. This function fully supports RemNote's markdown-based flashcard creation.

For example, if you want to batch create flashcards, you can use the following format:

```
Create a markdown tree of biology terms, titled as "Energy Flow in Biology":
- Photosynthesis :: Process by which plants make food
- Cellular Respiration
  - Definition ;; The process of breaking down glucose for energy
```

For more usage, refer to https://help.remnote.com/en/articles/9252072-how-to-import-flashcards-from-text#h_fc1588b3b7

Returns an array of remIds containing the title (if provided) and each generated markdown line:

```json
{
  "remIds": ["abc123xyz", "def456xyz"],
  "titles": ["Project Ideas", "Child 1"]
}
```

### Tips

- Use descriptive titles for better searchability
- Structure content with bullets (`-` or `•`) for RemNote hierarchy
- Use `parentId` to organize notes within existing hierarchies
- Use `tagRemIds` for production tagging workflows. Create or resolve the tag Rem first, then pass its exact Rem ID.
- Use `[[id:<remId>]]` in markdown-capable title/content fields when a link must target an exact existing Rem.
- Flashcards are created via markdown syntax in `content`, not separate create-note fields
- Tag Rem IDs apply to the created root Rem when `title` is provided, or to top-level created Rems when `title` is omitted


## remnote_search

Search your RemNote knowledge base with full-text search.

### Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `query` | string | Yes | Search query text |
| `limit` | number | No | Maximum results to return (1-150, default: 50) |
| `cursor` | string | No | Opaque cursor from a previous `remnote_search` response |
| `contentMode` | string | No | Content mode: `none` (default), `markdown`, or `structured` |
| `view` | string | No | Output detail level: `compact`, `standard` (default), or `full` |
| `ancestorDepth` | number | No | Number of parent Rems to include, direct parent first |
| `depth` | number | No | Max child depth for rendered content (0-10, default: 1) |
| `parentRemId` | string | No | Non-empty Rem ID to scope search within this Rem's subtree |

### Usage

**Basic search:**
```
Search my RemNote for "machine learning"
```

**Search with more results:**
```
Search for "project management" and show up to 50 results
```

**Continue a paged search:**
```
Search again with the nextCursor from the previous remnote_search response
```

**Search with content:**
```
Search for "AI ethics" and include the note content
```

### Response

Returns matching notes plus paging metadata:

```json
{
  "results": [
    {
      "remId": "abc123",
      "title": "Machine Learning Basics and [[Neural Networks]]",
      "headline": "Machine Learning Basics and [[Neural Networks]]",
      "inlineRefs": [
        { "text": "Neural Networks", "targetRemId": "neuralNetworksRemId789", "kind": "rem" }
      ],
      "parentRemId": "parent987",
      "parentTitle": "AI Notes",
      "tags": [
        { "tagRemId": "mlTagRemId123", "name": "ml" },
        { "tagRemId": "referenceTagRemId456", "name": "reference" }
      ],
      "remType": "document"
    },
    {
      "remId": "def456",
      "title": "Deep Learning Overview",
      "headline": "Deep Learning Overview",
      "remType": "text"
    }
  ],
  "hasMore": true,
  "nextCursor": "search:v1:...",
  "truncated": false
}
```

**With content included:**
```json
{
  "results": [
    {
      "remId": "abc123",
      "title": "Machine Learning Basics",
      "headline": "Machine Learning Basics",
      "parentRemId": "parent987",
      "parentTitle": "AI Notes",
      "tags": [
        { "tagRemId": "mlTagRemId123", "name": "ml" },
        { "tagRemId": "referenceTagRemId456", "name": "reference" }
      ],
      "remType": "document",
      "content": "- Supervised learning\n- Unsupervised learning\n"
    }
  ]
}
```

### Tips

- Use specific terms for better results
- Use `parentRemId` to scope your search within a specific Rem's subtree (e.g. search within a specific folder or document)
- Increase `limit` for comprehensive searches
- Use `contentMode: "none"` (default) for faster searches when you only need titles
- Use `contentMode: "markdown"` when you need rendered child context
- Use `contentMode: "structured"` when you need nested child `remId`s for follow-up reads/navigation
- Use `nextCursor` while `hasMore` is true to continue a stable ordered search snapshot.
- Use `inlineRefs` when rendered titles/headlines contain `[[...]]` references and you need exact graph targets.
- For whole-KB orientation, start with `contentMode: "structured"`, `view: "compact"`, `depth: 1`, `childLimit: 500`
- Use `parentRemId` and `parentTitle` to show the direct parent.
- Use `ancestorDepth` when you need nearby hierarchy context. `ancestors` is parent-first and may include
  `ancestorsTruncated`.
- `tags` is optional and present when the matched Rem has readable tag identity metadata. Each tag includes
  `tagRemId` and `name`.

## remnote_search_by_tag

Search by exact tag Rem ID. By default, returns resolved ancestor context targets and exposes direct matched Rems.

### Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `tagRemId` | string | Yes | Exact tag Rem ID to search |
| `resultMode` | string | No | `context` (default) returns resolved context targets with `matchedRems`; `tagged` returns direct tagged Rems with context metadata |
| `limit` | number | No | Maximum results to return (1-150, default: 50) |
| `cursor` | string | No | Opaque cursor from a previous `remnote_search_by_tag` response |
| `timeoutMs` | number | No | Per-call bridge wait timeout in milliseconds (1-180000, default: 30000); does not cancel plugin-side work |
| `contentMode` | string | No | Content mode: `none` (default), `markdown`, or `structured` |
| `view` | string | No | Output detail level: `compact`, `standard` (default), or `full` |
| `ancestorDepth` | number | No | Number of parent Rems to include on results and `matchedRems`, direct parent first |
| `depth` | number | No | Max child depth for rendered content (0-10, default: 1) |

### Behavior

- For each tagged match, the bridge resolves the returned target to:
  1) nearest ancestor document/daily document,
  2) otherwise nearest non-document ancestor,
  3) otherwise the tagged note itself.
- `resultMode: "context"` preserves the navigation workflow and includes `matchedRems` for direct tag verification.
- `resultMode: "tagged"` returns the directly tagged Rems as top-level results and includes `contextRemId`,
  `contextTitle`, and `contextReason`.
- Tag names, `#name` inputs, and aliases are intentionally not resolved. Use the exact tag Rem ID to avoid ambiguity
  from duplicate names, renamed tags, or aliases.
- If `tagRemId` is valid input but does not resolve to a Rem, results are empty.
- Top-level output fields, content rendering, and cursor paging metadata are aligned with `remnote_search`.
- `cursor` is bound to `tagRemId` and `resultMode`; `context` and `tagged` cursors are not interchangeable.

### Usage

**Find notes by exact tag Rem ID:**
```text
Search by tagRemId "dailyTagRemId123"
```

**Find tagged results with content:**
```text
Search by tagRemId "projectReviewTagRemId123" and include structured content
```

## remnote_read_note

Read a specific note by its Rem ID, including child content.

### Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `remId` | string | Yes | The Rem ID to read |
| `depth` | number | No | Depth of children to include in rendered content (0-10, default: 5) |
| `contentMode` | string | No | Content mode: `markdown` (default), `structured`, or `none` |
| `view` | string | No | Output detail level: `compact`, `standard` (default), or `full` |
| `ancestorDepth` | number | No | Number of parent Rems to include, direct parent first |

### Usage

**Read a note:**
```
Read the RemNote note with ID abc123
```

**Read with more depth:**
```
Read note def456 with depth 5 to include more nested children
```

**Read top-level only:**
```
Read note xyz789 with depth 0 (no children)
```

### Response

Returns note metadata plus optional rendered child content:

```json
{
  "remId": "abc123",
  "title": "Project Overview for [[Launch Plan]]",
  "headline": "Project Overview for [[Launch Plan]]",
  "inlineRefs": [
    { "text": "Launch Plan", "targetRemId": "launchPlanRemId789", "kind": "rem" }
  ],
  "parentRemId": "folder001",
  "parentTitle": "Work Projects",
  "tags": [
    { "tagRemId": "workTagRemId123", "name": "work" },
    { "tagRemId": "activeTagRemId456", "name": "active" }
  ],
  "remType": "document",
  "content": "- Goals\n  - Improve performance\n- Timeline\n",
  "contentProperties": {
    "childrenRendered": 3,
    "childrenTotal": 3,
    "contentTruncated": false
  }
}
```

In `contentMode: "structured"` mode, the response includes `contentStructured` (nested child nodes with `remId`s)
instead of markdown `content`. Leaf nodes omit `children` rather than returning an empty array.

### Tips

- Use `depth: 0` for just the note title (no children)
- Use `contentMode: "none"` when you only need metadata and parent context.
- Use `contentMode: "structured"` when you need nested child `remId`s for deterministic follow-up navigation.
- Use `inlineRefs` to follow inline Rem references without parsing `[[...]]` markdown text.
- `tags` is optional and present when the returned Rem has readable tag identity metadata. Each tag includes
  `tagRemId` and `name`.
- Start traversal with `contentMode: "structured"`, `depth: 1`, `childLimit: 500`, then deepen selected branches.
- Use `depth: 1-3` for common hierarchies
- Use `depth: 4-10` for deep nested structures
- Higher depth may be slower for large hierarchies

## remnote_get_daily_doc

Read today's daily document (via `getTodaysDoc` when available) or a specific validated calendar date (`YYYY-MM-DD`).
When `date` is provided and does not yet exist, RemNote SDK `getDailyDoc` creates the daily document. Accepts the same
rendering parameters as `remnote_read_note` (except `remId`), plus optional `date`, and returns `{ date, ...readResult }`.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `date` | string | No | Calendar date in `YYYY-MM-DD` format (omit for today) |
| `depth` | number | No | Child hierarchy depth (0–10, default `5`) |
| `contentMode` | string | No | `"none"`, `"markdown"` (default), or `"structured"` |
| `view` | string | No | `"compact"`, `"standard"` (default), or `"full"` |
| `ancestorDepth` | number | No | Parent-first ancestors (0–20, default `0`) |
| `childLimit` | number | No | Maximum children per level (1–500, default `100`) |
| `maxContentLength` | number | No | Maximum rendered content length (default `100000`) |
| `includeMediaMetadata` | boolean | No | Include root image metadata (default `false`) |
| `timeoutMs` | number | No | Per-call bridge wait timeout in ms (default `30000`, max `180000`) |

## remnote_get_media

Retrieve one RemNote-managed PNG, JPEG, GIF, or WebP image as MCP-native image content. External URLs are deliberately
excluded. First call `remnote_read_note` with `includeMediaMetadata: true`, then pass the returned `remId`, `field`, and
`mediaId`. Media support is part of the complete matching bridge/server minor-version contract.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `remId` | string | Yes | Rem containing the image |
| `field` | string | Yes | `text` or `backText` |
| `mediaId` | string | Yes | Stable ID returned by `remnote_read_note` |
| `maxInlineBytes` | number | No | Per-call byte limit; defaults to 5 MiB and cannot exceed 10 MiB |

The result includes one MCP `image` content block and structured metadata without duplicating base64 in text. Stale
IDs, ambiguous files, unsafe paths, unsupported formats, and files that change during retrieval fail closed.

## remnote_update_note

Update note metadata/content through title, exact additive/removal alias operations, optional text highlighting, typed
rich-text front/back composition, or merging another Rem into this one.

### Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `remId` | string | Yes | The Rem ID to update |
| `title` | string | No | New title for the note (cannot be combined with `richText`) |
| `addAliases` | string[] | No | Aliases to add if not already present after whitespace normalization |
| `removeAliases` | string[] | No | Aliases to remove by exact normalized, case-sensitive match |
| `highlight` | number \| numeric string \| null | No | Highlight color palette ID applied to the Rem text (numeric only, e.g. `3`; color names are rejected), or `null` to remove highlighting |
| `mergeFromRemId` | string | No | Merge this source Rem into the target (keeps the source name as an alias); must differ from `remId` |
| `richText` | token[] | No | Set the front text from typed tokens (cannot be combined with `title`) |
| `richTextBack` | token[] | No | Set the back text (flashcard answer side) from typed tokens |
| `frontCardHint` | string \| null | No | Direct hint shown when practicing the front card (`card-hint-back` metadata); `null` or empty clears |
| `backCardHint` | string \| null | No | Direct hint shown when practicing the back card (`card-hint-front` metadata); `null` or empty clears |

Rich-text tokens are objects with `type`: `text` (`value`), `rem` (`remId`), `image` (`url`, optional `width`/`height`),
`link` (`url`, optional `value`), or `code` (`value`, optional `language`). Image and link URLs must be http(s).

At least one of `title`, `addAliases`, `removeAliases`, `highlight`, `mergeFromRemId`, `richText`, `richTextBack`,
`frontCardHint`, or `backCardHint` is required. Adding an existing alias and removing a missing alias are idempotent.
The same normalized alias cannot appear in both operations.

When `frontCardHint`/`backCardHint` are supplied, the result echoes the current `frontCardHint` and `backCardHint`
(`null` when absent). Hint edits compose with the other update fields in one transaction; `/hint` child lines in
markdown writes remain supported as an alternative on creation.

**Notes:**

- Use `remnote_insert_children` for ordered child creation.
- Use `remnote_replace_children` for explicitly approved direct-child replacement.
- Use `remnote_update_tags` for exact-ID tag mutation.
- Use `remnote_move_note` for dry-run-first hierarchy reparenting.
- Use `remnote_set_document_status` to mark or unmark an existing Rem as a document.

### Usage

**Rename a note:**
```
Rename note abc123 to "Updated Project Name"
```

**Update aliases without renaming:**
```
Add alias "Original Title" and remove alias "Old Title" from note abc123
```

## remnote_set_document_status

Preview or set whether an existing Rem is marked as a document. This preserves the Rem ID, parent, children, tags, and
concept/card status. A Rem can be both a concept/card and a document; this tool changes only document status.

Dry-run is enabled by default. Use a dry run first, inspect `oldRemType`, `newRemType`, `wouldChange`, and `warnings`,
then call again with `dryRun: false` and `expectedOldRemType` when the preview matches your intent.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `remId` | string | Yes | Rem ID to update |
| `isDocument` | boolean | Yes | Desired document status |
| `dryRun` | boolean | No | Preview without mutation (default: `true`) |
| `expectedOldRemType` | string | No | Stale-context guard: `document`, `dailyDocument`, `concept`, `descriptor`, `portal`, or `text` |

**Preview marking a concept as a document:**
```
remnote_set_document_status({ "remId": "abc123", "isDocument": true })
```

**Apply after preview:**
```
remnote_set_document_status({
  "remId": "abc123",
  "isDocument": true,
  "dryRun": false,
  "expectedOldRemType": "concept"
})
```

After a successful write, `remnote_read_note` should report `remType: "document"` for the same Rem ID. Existing card
metadata may still appear through fields such as `cardDirection`.

## remnote_list_children

List direct children under a parent without rendering a whole subtree. Use this for cheap hierarchy traversal before
deepening selected branches with `remnote_read_note`.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `parentRemId` | string | Yes | Parent Rem ID |
| `limit` | number | No | Maximum direct children (1-150, default: 50) |
| `cursor` | string | No | Opaque cursor from a previous page |
| `view` | string | No | `compact` (default), `standard`, or `full` |
| `ancestorDepth` | number | No | Number of parent Rems to include for each child, direct parent first |

## remnote_move_note

Move an existing Rem and its whole subtree under a new parent. The tool defaults to `dryRun: true`; rerun with
`dryRun: false` only after the proposed move is approved. Pass `expectedOldParentRemId` when the move was proposed from
a previous read so stale hierarchy context is rejected.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `remId` | string | Yes | Rem ID to move |
| `newParentRemId` | string | Yes | New parent Rem ID |
| `position` | `"first" \| "last" \| "before" \| "after"` | No | Placement under the new parent (default: `last`) |
| `siblingRemId` | string | For `before`/`after` | Sibling Rem ID used for relative placement |
| `dryRun` | boolean | No | Preview only by default |
| `expectedOldParentRemId` | string | No | Reject if the current direct parent differs |
| `ancestorDepth` | number | No | Number of parent Rems to include before/after the move |

## remnote_delete_note

Permanently delete a Rem and all of its descendants (no undo, no trash). Requires `acceptDeleteOperation=true` in the
bridge plugin settings (off by default, check `remnote_status`). Defaults to `dryRun: true`, which reports
`childCount`/`descendantCount`; rerun with `dryRun: false` only after approval, passing `expectedTitle` and — when the
Rem has descendants — `expectedDescendantCount` from the preview.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `remId` | string | Yes | Rem ID to delete |
| `dryRun` | boolean | No | Preview only by default |
| `expectedTitle` | string | No | Reject if the current title differs |
| `expectedDescendantCount` | number | For deletes with descendants | Must match the preview `descendantCount` |

## remnote_set_rem_features

Set controlled powerup/quote/list features on a Rem. Only provided fields change; at least one feature field is required.
Returns the post-write feature readback (`isExtraCardDetail`, optional `todoStatus`/`codeLanguage`, `isQuote`,
`isListItem`, optional `templateRemId`, `multipleChoice`, `isCardItem`, and `multipleChoiceCorrectNote` when a
correct-answer flag could not be applied).

To create a native multiple-choice card: create the question Rem and each option as a direct child Rem, apply
`multipleChoice: true` to the question, `isCardItem: true` to each option, and per-option explanations as `/extra`
child lines under each option (markdown creates) or Extra Card Detail children. The current SDK has no
correct-answer setter: `multipleChoiceCorrectAnswer: true` is attempted if exposed and otherwise returns
`multipleChoiceCorrectNote` — RemNote treats the first option (index 0) as correct when none is flagged and shuffles
options in practice, so place the correct option first or mark it via RemNote’s option menu (“Correct Answer”).

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `remId` | string | Yes | Rem ID whose features should change |
| `isExtraCardDetail` | boolean | No | Apply/remove the Extra Card Detail powerup |
| `todoStatus` | `"todo" \| "finished" \| "clear"` | No | Todo powerup status, or clear it |
| `codeLanguage` | string \| null | No | Code powerup language, or null to remove |
| `isQuote` | boolean | No | Quote flag |
| `isListItem` | boolean | No | List-item flag |
| `templateRemId` | string \| null | No | Template Rem to apply, or null to remove |
| `multipleChoice` | boolean | No | Apply/remove the Multiple Choice (`mc`) powerup on a question Rem |
| `isCardItem` | boolean | No | Mark/unmark this Rem as a card item (e.g. an MCQ option) |
| `multipleChoiceCorrectAnswer` | boolean | No | Mark/unmark this option as correct (see note above) |

Markdown writes (`remnote_create_note` content, `remnote_insert_children`, `remnote_replace_children`) also convert
lines starting with `/extra` into Extra Card Detail powerup Rems and `/hint` lines nested under a card into card-hint
metadata. Full views (`view: "full"`) expose `frontCardHint`/`backCardHint` on search/read/structured results and
`features` plus `rawText`/`rawBackText` on `remnote_read_note`.

## remnote_create_multiple_choice

Create a native RemNote multiple-choice card atomically in one call: creates the question Rem with Multiple Choice
(`mc`), creates each option child marked as a card item with the correct option placed at index `0` (SDK 0.0.46 has no
correct-answer setter; RemNote treats the first option as correct by default and shuffles options in practice), adds
optional Extra Card Detail rationales under options, and adds an optional Extra Card Detail explanation under the
question. Validates every input before creating any Rem and rolls back every created Rem if any step fails.

Optional `frontCardHint` writes `card-hint-back` onto the question text (verified live in RemNote's MC study UI as a
lightbulb hint pill on both front and answered views). `backCardHint` is intentionally excluded because native MC cards
are forward-only and never render `card-hint-front`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `question` | string | Yes | Question text (markdown supported, including `[[id:<remId>]]`) |
| `options` | `{ text, rationale? }[]` | Yes | At least 2 options with unique trimmed `text`; `rationale` creates an Extra Card Detail child under that option |
| `correctOption` | integer \| string | Yes | 0-based index into `options` OR exact trimmed option text; placed first in editor order |
| `parentRemId` | string | No | Optional parent Rem ID for the question |
| `tagRemIds` | string[] | No | Optional exact tag Rem IDs to apply to the question Rem atomically (validated before creating; built-in powerups route via `addPowerup`; slotted powerups `t`/`cd`/`at` attach without setting their slot value — use `remnote_set_rem_features` for `todoStatus`/`codeLanguage`/`templateRemId`) |
| `explanation` | string | No | Optional Extra Card Detail child under the question |
| `frontCardHint` | string | No | Optional hint rendered as a lightbulb pill on the MC card during practice |
| `timeoutMs` | number | No | Per-call bridge wait timeout in ms (default `60000`, max `180000`) |

Returns `{ questionRemId, title, optionRemIds, correctOptionId, correctOptionText, tagRemIds?, frontCardHint? }`, where
`optionRemIds` is in editor order (`optionRemIds[0] === correctOptionId`).

## remnote_create_table

Create an Advanced Table: a tag/table Rem, a portal table view Rem, and property columns. `tableRemId` is the
canonical table Rem ID to pass to `remnote_create_table_row` and `remnote_read_table`; `tablePortalRemId` is the portal
view Rem ID.

Requested column types are validated and normalized (`text`, `number`, `checkbox`, `date`, `single_select`/`select`,
`multi_select`, `created_at`, `last_updated`, `image`, `url`, `definition`; aliases like `single-select` are accepted).
Types are applied only when the RemNote SDK exposes a property-type setter; SDK 0.0.46 exposes solely
`getPropertyType()`, so non-text columns are created as text with `typeApplied: false` and an explanatory `typeNote`.
Unknown type names fail before any Rem is created. Set non-text column types in RemNote's table UI.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `title` | string | Yes | Table title |
| `parentRemId` | string | No | Optional parent Rem ID |
| `columns` | `{ name, type? }[]` | Yes | Column definitions (at least one) |

## remnote_create_table_row

Create a row Rem tagged with an Advanced Table, with optional initial property values keyed by exact property Rem ID.
Property IDs are validated against the table's property children before writing.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `tableRemId` | string | Yes | Table Rem ID (from `remnote_create_table`) |
| `title` | string | Yes | Row title |
| `parentRemId` | string | No | Optional parent Rem ID |
| `values` | object | No | Initial values keyed by property Rem ID: `{ kind: "text", text, literal? }`, `{ kind: "rem_reference", remId, aliasId? }`, or `{ kind: "clear" }` |

## remnote_manage_portal

Create a portal, add/remove Rems in it, or read its directly included Rems without changing their hierarchy. `read` works
without write operations; other operations require writes.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `operation` | `"create" \| "add" \| "remove" \| "read"` | Yes | Portal operation |
| `portalRemId` | string | Unless `create` | Portal Rem ID |
| `remId` | string | For `add`/`remove` | Rem ID to include/exclude |
| `title` | string | No | Optional portal title for `create` |
| `parentRemId` | string | No | Optional parent Rem ID for `create` |

## remnote_create_link_rem

Create an external link Rem from an http(s) URL, with optional Title powerup text and parent.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `url` | string | Yes | http(s) URL |
| `title` | string | No | Optional Title powerup text |
| `parentRemId` | string | No | Optional parent Rem ID |

## remnote_query_cards

Read-only flashcard inspection under a root Rem (or directly tagged Rems of a tag). Never grades cards. Results are
filtered rows with field selection and cursor-snapshot paging; a cursor call accepts only `cursor` and `limit`.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `rootRemId` | string | One of root/tag | Root Rem ID to traverse |
| `tagRemId` | string | One of root/tag | Query Rems directly tagged with this tag Rem ID |
| `scope` | `"tree" \| "children" \| "self"` | No | Traversal scope (default: `tree`) |
| `study` | `"reviewed" \| "new" \| "mixed" \| "unknown"` | No | Filter card Rems by derived study state |
| `mark` | `"extra" \| "legacy" \| "answer" \| "disabled" \| "multipleChoice" \| "typeAnswer" \| "list" \| "autoSort"` | No | Filter by card marker (real Extra powerup vs legacy same-name tag, etc.) |
| `contains` | string | No | Case-insensitive substring filter on the rendered title |
| `fields` | string[] | No | Fields to return (default: `remId`, `title`, `headline`, `cardDirection`, `study`, `cards`) |
| `limit` | number | No | Maximum results per page (1–150, default: 50) |
| `cursor` | string | No | Opaque cursor from a previous page (pass only `cursor` and `limit`) |

Card entries include `cardId`, `remId`, `type`, `createdAt`, `lastRepetitionTime`, `nextRepetitionTime`,
`timesWrongInRow`, `reviewed`, `repetitions`, and `historyIncomplete`; `history` adds per-card repetition histories.
Study states are derived from graded repetition history: `reviewed`, `new`, `mixed`, or `unknown` (incomplete/uncertain
history).

## remnote_set_rich_text

Replace a non-card Rem's text with validated raw rich-text elements: plain strings (may contain `\n` for multi-line
Rems) and `{ i: "m", text, b/l/u/code/sup/sub/h/tc/url/qId/language }` formatted text elements (`qId` accepts an
`http(s)` URL or an existing target Rem ID for an internal bullet link; cannot be combined with `url`). Refuses Rems
holding flashcard data (back text, cloze `cId`, or occlusion blocks).

Verified `tc` text color values (RemNote SDK `0.0.46` `RemColor`): `0` = clear/default, `1` = Red, `2` = Orange,
`3` = Yellow, `4` = Green, **`5` = Purple**, **`6` = Blue**, `7` = Gray, `8` = Brown, `9` = Pink.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `remId` | string | Yes | Rem ID whose text should be replaced |
| `richText` | `(string \| element)[]` | Yes | Non-empty array of raw rich-text elements |

## remnote_set_image_size

Set image display geometry. `scope: "rem"` resizes images in one Rem's `text` or `backText` field (`width` plus optional
`height`; proportional height when omitted and the image had dimensions). `scope: "descendants"` assigns widths in
document order to descendants whose first image has no width yet, skipping card-data Rems. Non-image elements are
preserved untouched.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `remId` | string | Yes | Rem ID (image holder, or root for descendants) |
| `scope` | `"rem" \| "descendants"` | No | Default: `rem` |
| `field` | `"text" \| "backText"` | No | Field for scope `rem` (default: `text`) |
| `width` | number | Scope `rem` | Display width |
| `height` | number | No | Optional display height |
| `widths` | number[] | Scope `descendants` | Widths per unsized descendant image in document order |

## remnote_set_font_size

Set or clear a Rem's heading font size.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `remId` | string | Yes | Rem ID |
| `size` | `"H1" \| "H2" \| "H3" \| null` | Yes | Heading size, or `null` to clear |

## remnote_add_source

Add an existing Rem (e.g. a PDF or URL Rem) as a source of another Rem and return the current source list.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `remId` | string | Yes | Rem that should receive the source |
| `sourceRemId` | string | Yes | Existing Rem ID to add as a source |

## remnote_plan_preview

Preview a reversible move or sibling reorder plan without writing to RemNote. Saves a local plan receipt (mode 0600
under `~/.remnote-mcp-server/plans`, override with `REMNOTE_PLANS_DIR`) containing affected parents' before/after child
orders and per-child content/marks/learning stamps. The source Rem must have a parent Rem (top-level moves are
rejected); no-op reorders are rejected.

**Move plan** (default action, or `action: "move"`):

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `remId` | string | Yes | Rem ID to move |
| `newParentRemId` | string | Yes | Destination parent Rem ID |
| `position` | `"first" \| "last" \| "before" \| "after"` | No | Placement under the new parent (default: `last`) |
| `siblingRemId` | string | For `before`/`after` | Sibling Rem ID in the destination |

**Reorder plan** (`action: "reorder"`):

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `parentRemId` | string | Yes | Parent Rem whose direct children are reordered/sorted |
| `order` | string[] | One of `order`/`sort` | Explicit target order for the selected children (all children when `subsetRemIds` is omitted) |
| `sort` | `{ by, direction?, propertyRemId? }` | One of `order`/`sort` | Sort key: `title` (case-insensitive natural), `extraCardDetail` (asc moves Extra Card Detail Rems last), or `property` (tag property values; missing values last; stable ties) |
| `subsetRemIds` | string[] | No | Optional subset of direct children to reorder/sort in their existing slots |

Returns `planId`, `action`, `beforeOrders`, `afterOrders`, and the computed `moves` sequence (plus move or reorder
metadata such as `parentRemId`, `subsetRemIds`, or `sort`). Reorder apply/undo execute that sequence of same-parent
moves.

## remnote_plan_apply

Apply a saved move or reorder plan by `planId`. Re-checks that the current state still matches the preview (stale
previews are rejected with nothing written), performs the move or computed move sequence, then verifies the after order
and stamps. On failure it reports `Stopped. Verify plan <planId> before any further changes.`; already-applied plans
are verified and returned with `alreadyApplied: true`.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `planId` | string | Yes | Plan ID from `remnote_plan_preview` |

## remnote_plan_verify

Read-only verification of a saved plan. Reports `phase`, `state` (`original`, `partial`, `applied`, `diverged`), `intact`,
`problems` (`{ id, issue }` for missing/unexpected/changed items), and `completed`/`total` move-step progress for reorder
plans.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `planId` | string | Yes | Plan ID from `remnote_plan_preview` |

## remnote_plan_undo

Undo an applied move or reorder plan: requires the current state to exactly match the applied state (diverged or
content-changed states are refused without writing), restores the original parent/order, and verifies the original
order and stamps. Already-original plans return `alreadyRestored: true`.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `planId` | string | Yes | Plan ID from `remnote_plan_preview` |

## remnote_insert_children

Insert new child Rems under a parent without replacing existing children.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `parentRemId` | string | Yes | Parent Rem ID |
| `content` | string | Yes | Markdown content to insert as child Rems; supports `[[id:<remId>]]` |
| `position` | `"first" \| "last" \| "before" \| "after"` | Yes | Insert position |
| `siblingRemId` | string | For `before`/`after` | Sibling Rem ID to insert before or after |

Use this for tag description nodes, for example:

```
Insert under tag cEZH8DJYED3RQIB7k at first:
description: Use for Codex app/CLI/skills/ExecPlans notes.
```

Use `[[id:<remId>]]` inside inserted markdown to create exact inline references without name lookup.

## remnote_replace_children

Replace all direct content children under a parent Rem. Existing content-child Rem IDs are removed, while parent
identity, title, aliases, document status, tags, and properties remain unchanged.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `parentRemId` | string | Yes | Parent Rem ID whose direct children will be replaced |
| `content` | string | Yes | Markdown replacement content; empty string clears direct content children; supports `[[id:<remId>]]` |

Bridge policy can reject this tool when `acceptReplaceOperation=false`.

## remnote_update_tags

Add or remove tags using exact tag Rem IDs.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `remId` | string | Yes | Rem ID whose tags should change |
| `addTagRemIds` | string[] | No | Exact tag Rem IDs to add |
| `removeTagRemIds` | string[] | No | Exact tag Rem IDs to remove |

Use this for production tagging workflows. Name-based tag mutation is intentionally absent from the write tool surface
because same-name Rems can exist in different branches. Built-in powerup Rem IDs are routed through
`addPowerup`/`removePowerup` instead of `addTag`/`removeTag` (which does not persist powerup tags); for Extra Card
Detail, Todo, and Code prefer `remnote_set_rem_features`.

## remnote_set_property

Set or clear a tag/table property value on a Rem using exact IDs.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `remId` | string | Yes | Rem ID whose property value should change |
| `tagRemId` | string | Yes | Exact tag/table Rem ID that owns the property |
| `propertyRemId` | string | Yes | Exact property Rem ID under the tag/table Rem |
| `value` | object | Yes | `{ kind: "text", text, literal? }`, `{ kind: "rem_reference", remId, aliasId? }`, or `{ kind: "clear" }` |

The bridge verifies that `propertyRemId` is a property child of `tagRemId` (O(1) via `findOne` + parent + `isProperty()`), adds the tag idempotently to `remId`, and
then writes the property value. Pass `literal: true` on text values to store exact text verbatim without markdown parsing (preserving blanks like `______` and `*asterisks*`). For single-select and multi-select properties, pass the option Rem ID through
`value.kind: "rem_reference"`. To reference a specific alias of a Rem instead of its primary name, pass
`value.aliasId` (the alias Rem ID); the bridge verifies it belongs to the referenced Rem. Text values also support
`[[id:<remId>]]` for exact inline references.

Examples:

```json
{
  "remId": "targetRemId",
  "tagRemId": "nounTypeTagRemId",
  "propertyRemId": "nounUseContextPropertyRemId",
  "value": { "kind": "rem_reference", "remId": "peopleOptionRemId" }
}
```

```json
{
  "remId": "targetRemId",
  "tagRemId": "tagRemId",
  "propertyRemId": "propertyRemId",
  "value": { "kind": "clear" }
}
```

## remnote_append_journal

Append content to today's daily document in RemNote with optional exact tag Rem IDs.

### Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `content` | string | Yes | Content to append to today's daily document; supports `[[id:<remId>]]` |
| `timestamp` | boolean | No | Include timestamp (default: true) |
| `tagRemIds` | string[] | No | Exact tag Rem IDs to apply |

### Usage

**Add journal entry:**
```
Add to my journal: "Completed the MCP integration today"
```

**Add without timestamp:**
```
Add to my journal without timestamp: "Project milestone reached"
```

**Add with tag Rem IDs:**
```
Add to my journal with tagRemIds ["dailyLogTagRemId"]: "Completed the MCP integration today"
```

### Response

Returns confirmation:

```json
{
  "success": true,
  "date": "2024-01-15",
  "timestamp": "10:30:45",
  "content": "Completed the MCP integration today"
}
```

### Tips

- Entries are added to today's daily document (created automatically if it doesn't exist)
- Use `timestamp: true` (default) for timestamped entries
- Use `timestamp: false` for plain entries
- Use `[[id:<remId>]]` for exact inline references to existing Rems.
- Great for logging daily activities, thoughts, or progress notes

## remnote_read_table

Read an Advanced Table by exact title or Rem ID and return structured column and row data.

### Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `tableTitle` | string | Conditionally | Exact Advanced Table title |
| `tableRemId` | string | Conditionally | Table Rem ID |
| `limit` | number | No | Maximum rows to return (1-150, default: 50) |
| `offset` | number | No | Zero-based row offset for pagination (default: 0) |
| `propertyFilter` | string[] | No | Only include these property/column names |
| `schemaOnly` | boolean | No | Skip fetching rows and return column IDs, types, and child select `options: [{ optionId, name }]` |

Provide exactly one of `tableTitle` or `tableRemId`.

### Usage

**Read a table by name:**
```
Read the RemNote table "Projects"
```

**Read a table by Rem ID:**
```
Use remnote_read_table with tableRemId "abc123def"
```

**Limit rows for a large table:**
```
Read the first 10 rows from table "Projects"
```

**Filter to selected columns:**
```
Read table "Projects" but only return the columns "Status" and "Owner"
```

Returns the table identity, column schema, row values keyed by `propertyId`, and pagination metadata:

```json
{
  "tableId": "abc123def",
  "tableName": "Projects",
  "columns": [
    { "propertyId": "prop1", "name": "Status", "type": "single_select" }
  ],
  "rows": [
    {
      "remId": "row1",
      "name": "Project Alpha",
      "values": { "prop1": "In Progress" }
    }
  ],
  "totalRows": 12,
  "rowsReturned": 1
}
```

### Tips

- Prefer table Rem IDs when you need deterministic lookup across renamed tables.
- Use `propertyFilter` to reduce payload size for wide tables.
- Use `limit` and `offset` together for incremental reads of large tables.

## remnote_get_playbook

Return a compact operational playbook for MCP agents.

Use this tool when an agent needs built-in guidance for:

- status-first session preflight recommendations,
- hierarchy traversal presets for whole-KB navigation,
- tag navigation vs strict direct-tag verification guidance,
- scoped branch search with `remnote_search.parentRemId`,
- `markdown` vs `structured` content-mode decisions,
- write/replace/document-status safety checks.
- exact inline Rem reference writes with `[[id:<remId>]]`.

### Parameters

None.

### Usage

```text
Get the RemNote MCP playbook
```

Or:

```text
Call remnote_get_playbook and follow its navigation defaults
```

### Response

Returns a structured playbook object, including:

- `decisionTree` - short natural-language operating decisions.
- `navigationPresets.orientation` - recommended traversal defaults (`structured`, `depth: 1`, `childLimit: 500`).
- `contentModes` - when to use `structured` vs `markdown` vs `none`.
- Search paging guidance - continue `remnote_search` / `remnote_search_by_tag` with `nextCursor` while `hasMore` is
  true.
- Scoped search guidance - pass `parentRemId` to `remnote_search` when searching inside a known branch; reuse the same
  `parentRemId` with `nextCursor`.
- `remnote_search_by_tag` guidance - when to use default context results, `matchedRems`, `resultMode: "tagged"`, or a
  bounded `timeoutMs` fallback.
- `writePolicy` - how to interpret `acceptWriteOperations` / `acceptReplaceOperation`, document-status writes,
  exact-ID tag writes, exact inline references, and property writes.
- `currentStatus` - live `remnote_status` snapshot when available.

### Tips

- Treat this as guidance, not rigid policy.
- Use the playbook's write guidance to choose between metadata updates, ordered child insertion, destructive replacement,
  document-status writes, exact-ID tag writes, exact inline references, and property writes without overloading
  `remnote_update_note`.
- Call `remnote_status` once per session (recommended) and before high-risk writes.
- For whole-KB orientation, start shallow and ID-first:
  - `structured` mode, `depth: 1`, `childLimit: 500`.

## remnote_status

Check connection status, compatibility warnings, and write-policy settings.

### Parameters

None.

### Usage

```
Check the RemNote connection status
```

Or:
```
Use remnote_status to verify the bridge is working
```

### Response

Returns connection health and write-policy settings:

```json
{
  "connected": true,
  "serverVersion": "0.8.0",
  "pluginVersion": "0.3.2",
  "acceptWriteOperations": true,
  "acceptReplaceOperation": false,
  "acceptDeleteOperation": false,
  "powerupRemIds": {
    "x": "<Extra Card Detail powerup Rem ID>",
    "t": "<Todo powerup Rem ID>",
    "cd": "<Code powerup Rem ID>",
    "at": "<Applied Templates powerup Rem ID>",
    "mc": "<Multiple Choice powerup Rem ID>"
  },
  "queueDepth": 0,
  "statistics": {
    "requestsSent": 142,
    "responsesReceived": 141,
    "errors": 1,
    "uptime": "2h 34m"
  }
}
```

**If disconnected:**
```json
{
  "connected": false,
  "error": "RemNote plugin not connected"
}
```

### Tips

- Use this to verify your setup after installation
- Call once per session before normal operations (recommended)
- When bridge actions are executing, `queueDepth` reports queued + active actions and `inFlightAction` / `inFlightMs` identify the active action (`remnote_status` bypasses the FIFO queue)
- Check after configuration changes
- Check before write operations when safety settings matter
- Useful for debugging connection and compatibility issues
- See [Troubleshooting Guide](troubleshooting.md) if status shows disconnected

## Conversational Usage

AI agents automatically select the appropriate tool based on natural language commands. You don't need to specify tool
names.

### Examples

**Natural command → Tool used**

| User says | AI uses |
|-----------|---------|
| "Create a note about X" | `remnote_create_note` |
| "Search for Y" | `remnote_search` |
| "Show me note abc123" | `remnote_read_note` |
| "Add Z to note def456" | `remnote_insert_children` |
| "Log today's progress" | `remnote_append_journal` |
| "How should I navigate this KB?" | `remnote_get_playbook` |
| "Is RemNote connected?" | `remnote_status` |

### Complex Workflows

AI agents can chain multiple tools:

**"Find my project management notes and create a summary"**

1. `remnote_search` - Search for "project management"
2. `remnote_read_note` - Read each result
3. `remnote_create_note` - Create summary note

**"Update my tasks note with today's completed items"**

1. `remnote_search` - Find "tasks" note
2. `remnote_read_note` - Read current tasks
3. `remnote_insert_children` - Insert completed items

## Error Handling

### Common Errors

**Note not found:**
```json
{
  "error": "Note with ID abc123 not found"
}
```

**Invalid parameters:**
```json
{
  "error": "Parameter 'limit' must be between 1 and 100"
}
```

**Connection error:**
```json
{
  "error": "RemNote plugin not connected"
}
```

### Troubleshooting

- **Note not found:** Verify the Rem ID is correct (use search to find it)
- **Invalid parameters:** Check parameter types and ranges
- **Connection errors:** See [Troubleshooting Guide](troubleshooting.md#plugin-wont-connect)
- **Timeout errors:** Check RemNote app is running and plugin is connected

## Best Practices

### Creating Notes

- Use descriptive titles for better searchability
- Structure content hierarchically with bullet points
- Use `tagRemIds` for exact tag assignment; name-based tag mutation is intentionally avoided in production writes
- Set parent relationships to maintain organization

### Searching

- Start with broad searches, then refine
- Use `contentMode: "none"` for title-only searches (faster)
- Use `contentMode: "markdown"` or `"structured"` when you need content analysis
- Increase `limit` for comprehensive searches

### Reading Notes

- Use appropriate `depth` based on hierarchy complexity
- Lower depths are faster for shallow structures
- Higher depths capture more context for nested content

### Updating Notes

- Use descriptive titles after renaming
- Use `remnote_update_tags` with exact tag Rem IDs for tag changes
- Use `remnote_insert_children` for additive content and `remnote_replace_children` only when destructive replacement is explicitly intended

### Journaling

- Use timestamps for time-tracking
- Use plain entries for topic-based organization
- Log regularly for better knowledge capture

## Related Documentation

- [Configuration Guide](configuration.md) - Set up MCP clients
- [Installation Guide](installation.md) - Install the server
- [Troubleshooting](troubleshooting.md) - Common issues
- [Demo](../demo.md) - See tools in action

## Need Help?

- [GitHub Issues](https://github.com/robert7/remnote-mcp-server/issues) - Report bugs or ask questions
