import { z } from 'zod';

const ContentModeSchema = z.enum(['none', 'markdown', 'structured']);
const ViewSchema = z.enum(['compact', 'standard', 'full']);
const RemClassificationSchema = z.enum([
  'document',
  'dailyDocument',
  'concept',
  'descriptor',
  'portal',
  'text',
]);
const AncestorDepthSchema = z
  .number()
  .int()
  .min(0)
  .max(20)
  .default(0)
  .describe('Number of parent Rems to include, direct parent first');

const SearchContentShape = {
  contentMode: ContentModeSchema.default('none').describe(
    'Content rendering mode: "none" omits content, "markdown" renders child subtree, "structured" returns nested child objects with remIds'
  ),
  view: ViewSchema.default('standard').describe('Output detail level: compact, standard, or full'),
  ancestorDepth: AncestorDepthSchema,
  depth: z
    .number()
    .int()
    .min(0)
    .max(10)
    .default(1)
    .describe('Depth of child hierarchy to render when contentMode is markdown or structured'),
  childLimit: z
    .number()
    .int()
    .min(1)
    .max(500)
    .default(20)
    .describe('Maximum children per level in rendered content'),
  maxContentLength: z
    .number()
    .int()
    .min(100)
    .max(200000)
    .default(3000)
    .describe('Maximum character length for rendered content'),
};

export const TimeoutMsSchema = z
  .number()
  .int()
  .min(1)
  .max(180000)
  .optional()
  .describe(
    'Per-call bridge wait timeout in milliseconds (default: writes 60000, reads 30000, max: 180000). A timed-out write may still complete in RemNote; verify current state before retrying.'
  );

const normalizeAliasText = (value: string): string => value.trim().replace(/\s+/g, ' ');
const AliasArraySchema = z
  .array(
    z.string().refine((value) => normalizeAliasText(value).length > 0, {
      message: 'Aliases must not be empty after whitespace normalization',
    })
  )
  .optional();

export const CreateNoteSchema = z
  .object({
    title: z.string().optional().describe('The title of the note'),
    content: z
      .string()
      .optional()
      .describe(
        'Content as child bullets (markdown supported, including exact references as [[id:<remId>]]). Lines starting with /extra become Extra Card Detail powerup Rems; /hint lines nested under a card become card-hint metadata. For native multiple-choice cards use remnote_create_multiple_choice (or remnote_create_multiple_choice_batch), not markdown options.'
      ),
    parentId: z.string().optional().describe('Parent Rem ID'),
    tagRemIds: z.array(z.string()).optional().describe('Exact tag Rem IDs to apply'),
    asDocument: z
      .boolean()
      .optional()
      .describe('Mark the created title/root Rem as a document without changing card status'),
    aliases: AliasArraySchema.describe('Alternate names to create on the explicit title/root Rem'),
    timeoutMs: TimeoutMsSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.title === undefined && value.content === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'create_note requires either title or content',
      });
    }
    if (value.title === undefined && (value.aliases?.length ?? 0) > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'create_note aliases requires title so the alias target is unambiguous',
        path: ['aliases'],
      });
    }
  });

export const SearchSchema = z
  .object({
    query: z.string().describe('Search query text'),
    parentRemId: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Optional non-empty Rem ID. Scope the search to within this Rem's subtree. The Rem itself is excluded from results."
      ),
    limit: z.number().int().min(1).max(150).default(50).describe('Maximum results'),
    cursor: z
      .string()
      .optional()
      .describe('Opaque cursor returned by a previous remnote_search page'),
    timeoutMs: TimeoutMsSchema,
    ...SearchContentShape,
  })
  .strict();

export const SearchByTagSchema = z
  .object({
    tagRemId: z.string().min(1).describe('Exact tag Rem ID to search'),
    resultMode: z
      .enum(['context', 'tagged'])
      .default('context')
      .describe(
        '"context" returns resolved ancestor context targets with matchedRems; "tagged" returns directly tagged Rems with context metadata'
      ),
    limit: z.number().int().min(1).max(150).default(50).describe('Maximum results'),
    cursor: z
      .string()
      .optional()
      .describe('Opaque cursor returned by a previous remnote_search_by_tag page'),
    timeoutMs: TimeoutMsSchema,
    ...SearchContentShape,
  })
  .strict();

export const ReadNoteSchema = z
  .object({
    remId: z.string().describe('The Rem ID to read'),
    depth: z
      .number()
      .int()
      .min(0)
      .max(10)
      .default(5)
      .describe('Depth of child hierarchy to render'),
    contentMode: ContentModeSchema.default('markdown').describe(
      'Content rendering mode: "none" omits content, "markdown" renders child subtree, "structured" returns nested child objects with remIds'
    ),
    view: ViewSchema.default('standard').describe(
      'Output detail level: compact, standard, or full'
    ),
    ancestorDepth: AncestorDepthSchema,
    childLimit: z
      .number()
      .int()
      .min(1)
      .max(500)
      .default(100)
      .describe('Maximum children per level in rendered content'),
    maxContentLength: z
      .number()
      .int()
      .min(100)
      .max(200000)
      .default(100000)
      .describe('Maximum character length for rendered content'),
    includeMediaMetadata: z
      .boolean()
      .default(false)
      .describe('Include ordered image metadata from the root Rem text and backText fields'),
    timeoutMs: TimeoutMsSchema,
  })
  .strict();

export const GetReferencingRemsSchema = z
  .object({
    remId: z
      .string()
      .min(1)
      .describe('Target concept or note Rem ID whose inbound references should be listed'),
    tagRemId: z
      .string()
      .min(1)
      .optional()
      .describe(
        'Optional exact tag/table Rem ID filter (matches directly tagged Rems, and parent-tagged rows by default so table property cells resolve)'
      ),
    parentRemId: z
      .string()
      .min(1)
      .optional()
      .describe('Optional exact direct parent Rem ID filter'),
    includeParentTagged: z
      .boolean()
      .default(true)
      .describe(
        'When tagRemId is supplied, also match property/child Rems whose direct parent row carries tagRemId (default: true)'
      ),
    limit: z
      .number()
      .int()
      .min(1)
      .max(150)
      .default(50)
      .describe('Maximum results per page (1-150)'),
    offset: z
      .number()
      .int()
      .min(0)
      .default(0)
      .describe('0-based offset into sorted matching results'),
    view: ViewSchema.default('standard').describe(
      'Output detail level: compact, standard, or full'
    ),
    timeoutMs: TimeoutMsSchema,
  })
  .strict();

export const GetDailyDocSchema = z
  .object({
    date: z
      .string()
      .transform((value) => value.trim())
      .superRefine((value, ctx) => {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
        if (!match) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `date must be in YYYY-MM-DD format (got "${value}")`,
          });
          return;
        }
        const year = Number(match[1]);
        const month = Number(match[2]);
        const day = Number(match[3]);
        const parsed = new Date(year, month - 1, day, 12, 0, 0);
        if (
          parsed.getFullYear() !== year ||
          parsed.getMonth() !== month - 1 ||
          parsed.getDate() !== day
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `date must be a valid calendar date (got "${value}")`,
          });
        }
      })
      .optional()
      .describe(
        'Optional calendar date in YYYY-MM-DD format (creates the daily document if missing per SDK getDailyDoc); omit to read today'
      ),
    depth: z
      .number()
      .int()
      .min(0)
      .max(10)
      .default(5)
      .describe('Depth of child hierarchy to render'),
    contentMode: ContentModeSchema.default('markdown').describe(
      'Content rendering mode: "none" omits content, "markdown" renders child subtree, "structured" returns nested child objects with remIds'
    ),
    view: ViewSchema.default('standard').describe(
      'Output detail level: compact, standard, or full'
    ),
    ancestorDepth: AncestorDepthSchema,
    childLimit: z
      .number()
      .int()
      .min(1)
      .max(500)
      .default(100)
      .describe('Maximum children per level in rendered content'),
    maxContentLength: z
      .number()
      .int()
      .min(100)
      .max(200000)
      .default(100000)
      .describe('Maximum character length for rendered content'),
    includeMediaMetadata: z
      .boolean()
      .default(false)
      .describe('Include ordered image metadata from the root Rem text and backText fields'),
    timeoutMs: TimeoutMsSchema,
  })
  .strict();

export const GetMediaSchema = z
  .object({
    remId: z.string().min(1).describe('Root Rem ID containing the image'),
    field: z.enum(['text', 'backText']).describe('Rich-text field containing the image'),
    mediaId: z.string().min(1).describe('Stable media ID returned by remnote_read_note'),
    maxInlineBytes: z
      .number()
      .int()
      .min(1)
      .max(10 * 1024 * 1024)
      .default(5 * 1024 * 1024)
      .describe('Maximum image bytes to inline (default 5 MiB, hard maximum 10 MiB)'),
    timeoutMs: TimeoutMsSchema,
  })
  .strict();

export const ListChildrenSchema = z
  .object({
    parentRemId: z.string().min(1).describe('Parent Rem ID whose direct children should be listed'),
    limit: z.number().int().min(1).max(150).default(50).describe('Maximum direct children'),
    cursor: z
      .string()
      .optional()
      .describe('Opaque cursor returned by a previous remnote_list_children page'),
    view: ViewSchema.default('compact').describe(
      'Output detail level for child metadata: compact, standard, or full'
    ),
    ancestorDepth: AncestorDepthSchema,
    timeoutMs: TimeoutMsSchema,
  })
  .strict();

export const InsertChildrenPositionSchema = z.enum(['first', 'last', 'before', 'after']);

export const MoveNoteSchema = z
  .object({
    remId: z.string().min(1).describe('Rem ID to move'),
    newParentRemId: z.string().min(1).describe('New parent Rem ID'),
    position: InsertChildrenPositionSchema.default('last').describe(
      'Where to place the moved Rem under the new parent'
    ),
    siblingRemId: z.string().optional().describe('Sibling Rem ID required for before/after'),
    dryRun: z.boolean().default(true).describe('Preview the move without mutating RemNote'),
    expectedOldParentRemId: z
      .string()
      .optional()
      .describe('Reject if the Rem current direct parent is different from this Rem ID'),
    ancestorDepth: AncestorDepthSchema,
    timeoutMs: TimeoutMsSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if ((value.position === 'before' || value.position === 'after') && !value.siblingRemId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `siblingRemId is required when position is ${value.position}`,
        path: ['siblingRemId'],
      });
    }
    if ((value.position === 'first' || value.position === 'last') && value.siblingRemId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `siblingRemId must not be provided when position is ${value.position}`,
        path: ['siblingRemId'],
      });
    }
  });

export const RichTextTokenSchema = z
  .discriminatedUnion('type', [
    z
      .object({
        type: z.literal('text'),
        value: z.string().describe('Plain text (may contain newlines)'),
      })
      .strict(),
    z
      .object({
        type: z.literal('rem'),
        remId: z.string().min(1).describe('Exact Rem ID to reference inline'),
      })
      .strict(),
    z
      .object({
        type: z.literal('image'),
        url: z.string().min(1).describe('http(s) image URL'),
        width: z.number().positive().optional(),
        height: z.number().positive().optional(),
      })
      .strict(),
    z
      .object({
        type: z.literal('link'),
        url: z.string().min(1).describe('http(s) link URL'),
        value: z.string().optional().describe('Visible link text (defaults to the URL)'),
      })
      .strict(),
    z
      .object({
        type: z.literal('code'),
        value: z.string(),
        language: z.string().min(1).optional().describe('Code language (default: text)'),
      })
      .strict(),
  ])
  .describe('Typed rich text token for update_note.richText/richTextBack');

export const UpdateNoteSchema = z
  .object({
    remId: z.string().describe('The Rem ID to update'),
    title: z
      .string()
      .optional()
      .describe('New title (markdown supported, including exact references as [[id:<remId>]])'),
    addAliases: AliasArraySchema.describe('Aliases to add if not already present'),
    removeAliases: AliasArraySchema.describe('Aliases to remove by exact normalized match'),
    highlight: z
      .union([
        z
          .string()
          .regex(/^\d+$/, 'highlight must be a numeric palette ID (e.g. 3) or null')
          .describe('Numeric highlight palette ID as a string (e.g. "3")'),
        z.number().int().nonnegative().describe('Numeric highlight palette ID (e.g. 3)'),
        z.null().describe('Remove highlighting'),
      ])
      .optional()
      .describe(
        'Highlight color palette ID applied to the Rem text (numeric only, e.g. 3; color names are rejected), or null to remove highlighting'
      ),
    mergeFromRemId: z
      .string()
      .min(1)
      .optional()
      .describe(
        'Merge this source Rem into the target Rem (keeps the source name as an alias); source and target must differ'
      ),
    richText: z
      .array(RichTextTokenSchema)
      .min(1)
      .optional()
      .describe(
        'Set the front text from typed tokens (text, exact Rem reference, http(s) image with optional size, http(s) link, code). Cannot be combined with title'
      ),
    richTextBack: z
      .array(RichTextTokenSchema)
      .min(1)
      .optional()
      .describe('Set the back text (flashcard answer side) from typed tokens'),
    frontCardHint: z
      .string()
      .nullable()
      .optional()
      .describe(
        'Direct hint shown when practicing the front card (card-hint-back metadata), or null/empty to clear'
      ),
    backCardHint: z
      .string()
      .nullable()
      .optional()
      .describe(
        'Direct hint shown when practicing the back card (card-hint-front metadata), or null/empty to clear'
      ),
    timeoutMs: TimeoutMsSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      value.title === undefined &&
      (value.addAliases?.length ?? 0) === 0 &&
      (value.removeAliases?.length ?? 0) === 0 &&
      value.highlight === undefined &&
      value.mergeFromRemId === undefined &&
      value.richText === undefined &&
      value.richTextBack === undefined &&
      value.frontCardHint === undefined &&
      value.backCardHint === undefined
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'remnote_update_note requires title, addAliases, removeAliases, or highlight (or mergeFromRemId, richText, richTextBack, frontCardHint, backCardHint)',
      });
    }

    if (value.title !== undefined && value.richText !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'richText and title cannot be used together',
        path: ['richText'],
      });
    }

    const additions = new Set((value.addAliases ?? []).map(normalizeAliasText));
    const overlap = (value.removeAliases ?? [])
      .map(normalizeAliasText)
      .find((alias) => additions.has(alias));
    if (overlap !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Alias cannot be both added and removed: ${overlap}`,
        path: ['removeAliases'],
      });
    }
  });

export const SetDocumentStatusSchema = z
  .object({
    remId: z.string().min(1).describe('The Rem ID whose document status should change'),
    isDocument: z.boolean().describe('Whether the Rem should be marked as a document'),
    dryRun: z.boolean().default(true).describe('Preview the change without mutating RemNote'),
    expectedOldRemType: RemClassificationSchema.optional().describe(
      'Reject if the current bridge remType differs from this stale-context guard'
    ),
    timeoutMs: TimeoutMsSchema,
  })
  .strict();

export const InsertChildrenSchema = z
  .object({
    parentRemId: z.string().describe('Parent Rem ID that will receive the new children'),
    content: z
      .string()
      .describe(
        'Markdown content to insert as child Rems; use [[id:<remId>]] for exact Rem references. Lines starting with /extra become Extra Card Detail powerup Rems; /hint lines nested under a card become card-hint metadata.'
      ),
    position: InsertChildrenPositionSchema.describe('Where to insert the new child Rems'),
    siblingRemId: z.string().optional().describe('Sibling Rem ID required for before/after'),
    timeoutMs: TimeoutMsSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if ((value.position === 'before' || value.position === 'after') && !value.siblingRemId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `siblingRemId is required when position is ${value.position}`,
        path: ['siblingRemId'],
      });
    }
    if ((value.position === 'first' || value.position === 'last') && value.siblingRemId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `siblingRemId must not be provided when position is ${value.position}`,
        path: ['siblingRemId'],
      });
    }
  });

export const ReplaceChildrenSchema = z
  .object({
    parentRemId: z.string().describe('Parent Rem ID whose direct children will be replaced'),
    content: z
      .string()
      .describe(
        'Markdown content to use as replacement children; use [[id:<remId>]] for exact Rem references. Lines starting with /extra become Extra Card Detail powerup Rems; /hint lines nested under a card become card-hint metadata.'
      ),
    timeoutMs: TimeoutMsSchema,
  })
  .strict();

export const UpdateTagsSchema = z
  .object({
    remId: z.string().describe('The Rem ID whose tags should change'),
    addTagRemIds: z
      .array(z.string())
      .optional()
      .describe(
        'Exact tag Rem IDs to add. Built-in powerup Rem IDs are applied as powerups (addTag does not persist powerup tags).'
      ),
    removeTagRemIds: z
      .array(z.string())
      .optional()
      .describe('Exact tag Rem IDs to remove. Built-in powerup Rem IDs are removed as powerups.'),
    timeoutMs: TimeoutMsSchema,
  })
  .strict()
  .refine((value) => Boolean(value.addTagRemIds?.length || value.removeTagRemIds?.length), {
    message: 'remnote_update_tags requires addTagRemIds or removeTagRemIds',
    path: ['addTagRemIds'],
  });

export const SetPropertyValueSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('text'),
      text: z
        .string()
        .describe(
          'Plain text or markdown value to store in the property; use [[id:<remId>]] for exact Rem references'
        ),
      literal: z
        .boolean()
        .optional()
        .describe(
          'When true, store text verbatim without markdown parsing (preserves blanks like ______ and *asterisks*)'
        ),
    })
    .strict(),
  z
    .object({
      kind: z.literal('rem_reference'),
      remId: z
        .string()
        .min(1)
        .describe('Referenced Rem ID; use this for select-option Rem IDs too'),
      aliasId: z
        .string()
        .min(1)
        .optional()
        .describe(
          'Optional alias Rem ID of the referenced Rem; stores an alias reference (renders the alias text) instead of a primary-name reference'
        ),
    })
    .strict(),
  z
    .object({
      kind: z.literal('clear'),
    })
    .strict(),
]);

export const SetPropertySchema = z
  .object({
    remId: z.string().min(1).describe('The Rem ID whose tag property should be set'),
    tagRemId: z.string().min(1).describe('Exact tag/table Rem ID that owns the property'),
    propertyRemId: z.string().min(1).describe('Exact property Rem ID under the tag/table Rem'),
    value: SetPropertyValueSchema.describe('Property value payload'),
    timeoutMs: TimeoutMsSchema,
  })
  .strict();

export const AppendJournalSchema = z
  .object({
    content: z
      .string()
      .describe(
        "Content to append to today's daily document; use [[id:<remId>]] for exact Rem references"
      ),
    timestamp: z.boolean().default(true).describe('Include timestamp'),
    tagRemIds: z.array(z.string()).optional().describe('Exact tag Rem IDs to apply'),
    timeoutMs: TimeoutMsSchema,
  })
  .strict();

export const ReadTableSchema = z
  .object({
    tableRemId: z.string().min(1).optional().describe('Table Rem ID'),
    tableTitle: z.string().min(1).optional().describe('Exact Advanced Table title'),
    limit: z.number().int().min(1).max(150).default(50).describe('Maximum rows to return'),
    offset: z.number().int().min(0).default(0).describe('0-based row offset for pagination'),
    propertyFilter: z.array(z.string()).optional().describe('Only return these property names'),
    schemaOnly: z
      .boolean()
      .optional()
      .describe(
        'When true, skip taggedRem() and return only table metadata/columns (including child select options when present)'
      ),
    timeoutMs: TimeoutMsSchema,
  })
  .superRefine((value, ctx) => {
    const provided = [value.tableRemId, value.tableTitle].filter(
      (entry) => typeof entry === 'string' && entry.length > 0
    );
    if (provided.length !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide exactly one of tableRemId or tableTitle',
      });
    }
  });

export const DeleteNoteSchema = z
  .object({
    remId: z.string().min(1).describe('Rem ID to delete'),
    dryRun: z
      .boolean()
      .default(true)
      .describe('Preview the deletion (including descendant count) without mutating RemNote'),
    expectedTitle: z
      .string()
      .optional()
      .describe('Reject if the Rem current title is different from this text'),
    expectedDescendantCount: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe(
        'Required when deleting a Rem that has descendants: must equal the descendantCount from the dryRun preview'
      ),
    timeoutMs: TimeoutMsSchema,
  })
  .strict();

export const SetRemFeaturesSchema = z
  .object({
    remId: z.string().min(1).describe('Rem ID whose controlled features should change'),
    isExtraCardDetail: z
      .boolean()
      .optional()
      .describe('Apply (true) or remove (false) the Extra Card Detail powerup'),
    todoStatus: z
      .enum(['todo', 'finished', 'clear'])
      .optional()
      .describe('Set the Todo powerup status, or clear the Todo powerup'),
    codeLanguage: z
      .string()
      .nullable()
      .optional()
      .describe('Set the Code powerup language, or null to remove the Code powerup'),
    isQuote: z.boolean().optional().describe('Whether the Rem is a quote'),
    isListItem: z.boolean().optional().describe('Whether the Rem is a list item'),
    templateRemId: z
      .string()
      .min(1)
      .nullable()
      .optional()
      .describe('Template Rem ID to apply, or null to remove the applied template'),
    multipleChoice: z
      .boolean()
      .optional()
      .describe(
        'Apply (true) or remove (false) the Multiple Choice powerup (mc), turning this Rem into a multiple-choice question whose direct children are the options'
      ),
    isCardItem: z
      .boolean()
      .optional()
      .describe(
        'Mark (true) or unmark (false) this Rem as a card item — for multiple-choice, each option child should be a card item'
      ),
    multipleChoiceCorrectAnswer: z
      .boolean()
      .optional()
      .describe(
        'Mark (true) or unmark (false) this option Rem as the correct multiple-choice answer. The current SDK exposes no setter: the bridge calls it if present, otherwise reports multipleChoiceCorrectNote (RemNote treats the first option as correct by default)'
      ),
    timeoutMs: TimeoutMsSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      value.isExtraCardDetail === undefined &&
      value.todoStatus === undefined &&
      value.codeLanguage === undefined &&
      value.isQuote === undefined &&
      value.isListItem === undefined &&
      value.templateRemId === undefined &&
      value.multipleChoice === undefined &&
      value.isCardItem === undefined &&
      value.multipleChoiceCorrectAnswer === undefined
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'remnote_set_rem_features requires at least one of isExtraCardDetail, todoStatus, codeLanguage, isQuote, isListItem, templateRemId, multipleChoice, isCardItem, multipleChoiceCorrectAnswer',
      });
    }
  });

export const CreateTableSchema = z
  .object({
    title: z.string().min(1).describe('Table title'),
    parentRemId: z.string().min(1).optional().describe('Optional parent Rem ID'),
    columns: z
      .array(
        z
          .object({
            name: z.string().min(1).describe('Column/property name'),
            type: z
              .string()
              .optional()
              .describe(
                'Requested column type: text (default), number, checkbox, date, single_select/select, multi_select, created_at, last_updated, image, url, definition. Applied when the SDK exposes a property-type setter; otherwise reported via typeApplied=false with typeNote.'
              ),
          })
          .strict()
      )
      .min(1)
      .describe('Column definitions (at least one)'),
    timeoutMs: TimeoutMsSchema,
  })
  .strict();

export const CreateTableRowSchema = z
  .object({
    tableRemId: z.string().min(1).describe('Table Rem ID (from remnote_create_table)'),
    title: z.string().min(1).describe('Row title'),
    parentRemId: z.string().min(1).optional().describe('Optional parent Rem ID for the row'),
    values: z
      .record(z.string(), SetPropertyValueSchema)
      .optional()
      .describe('Initial property values keyed by property Rem ID'),
    timeoutMs: TimeoutMsSchema,
  })
  .strict();

const MultipleChoiceOptionSchema = z
  .object({
    text: z
      .string()
      .refine((v) => v.trim().length > 0, 'option text must not be empty')
      .describe('Option label (markdown supported, including [[id:<remId>]] references)'),
    rationale: z
      .string()
      .refine((v) => v.trim().length > 0, 'option rationale must not be empty')
      .optional()
      .describe('Optional Extra Card Detail child attached under this option'),
  })
  .strict();

export const CreateMultipleChoiceSchema = z
  .object({
    question: z
      .string()
      .refine((v) => v.trim().length > 0, 'question must not be empty')
      .describe(
        'Question text (markdown and \\n soft line breaks supported, including [[id:<remId>]] references)'
      ),
    options: z
      .array(MultipleChoiceOptionSchema)
      .min(2, 'options must contain at least 2 entries')
      .describe('Ordered list of answer options (at least 2, unique trimmed text)'),
    correctOption: z
      .union([z.number().int().min(0), z.string().min(1)])
      .describe(
        '0-based integer index into options (preferred), exact option text, or a canonical non-negative numeric string (e.g. "1") when no option text matches literally; placed first in RemNote (default correct answer)'
      ),
    parentRemId: z.string().min(1).optional().describe('Optional parent Rem ID for the question'),
    tagRemIds: z
      .array(z.string().refine((v) => v.trim().length > 0, 'tagRemId must not be empty'))
      .optional()
      .describe(
        'Optional exact tag Rem IDs to apply to the question Rem atomically (built-in powerup IDs route through addPowerup; slotted powerups t/cd/at attach without setting their slot value — use remnote_set_rem_features to populate todoStatus/codeLanguage/templateRemId)'
      ),
    explanation: z
      .string()
      .refine((v) => v.trim().length > 0, 'explanation must not be empty')
      .optional()
      .describe('Optional Extra Card Detail explanation child under the question (\\n supported)'),
    frontCardHint: z
      .string()
      .refine((v) => v.trim().length > 0, 'frontCardHint must not be empty')
      .optional()
      .describe(
        'Optional hint shown as a lightbulb pill on the MC card during practice (card-hint-back metadata). backCardHint is not supported on forward-only MC cards'
      ),
    timeoutMs: TimeoutMsSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    const trimmedTexts = value.options.map((option) => option.text.trim());
    const seen = new Map<string, number>();
    for (let i = 0; i < trimmedTexts.length; i += 1) {
      const text = trimmedTexts[i];
      const existing = seen.get(text);
      if (existing !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate option text "${text}" at options[${existing}] and options[${i}]`,
          path: ['options', i, 'text'],
        });
      } else {
        seen.set(text, i);
      }
    }

    if (typeof value.correctOption === 'number') {
      if (value.correctOption >= value.options.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `correctOption index ${value.correctOption} is out of range (expected 0..${value.options.length - 1})`,
          path: ['correctOption'],
        });
      }
    } else {
      const target = value.correctOption.trim();
      const matches = trimmedTexts.filter((text) => text === target).length;
      if (matches === 0 && /^\d+$/.test(target)) {
        const parsedIndex = Number.parseInt(target, 10);
        if (!Number.isSafeInteger(parsedIndex) || parsedIndex >= value.options.length) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `correctOption index "${target}" is out of range (expected 0..${value.options.length - 1})`,
            path: ['correctOption'],
          });
        }
      } else if (matches !== 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `correctOption "${target}" must match exactly one option text (found ${matches})`,
          path: ['correctOption'],
        });
      }
    }
  });

export const CreateMultipleChoiceBatchSchema = z
  .object({
    items: z
      .array(z.unknown())
      .min(1, 'items must contain at least 1 MCQ definition')
      .max(50, 'items may contain at most 50 MCQ definitions per call')
      .describe(
        'Ordered list of multiple-choice questions to create sequentially; each item is validated individually with CreateMultipleChoiceSchema so one invalid item becomes a per-item failure instead of aborting the batch'
      ),
    parentRemId: z
      .string()
      .min(1)
      .optional()
      .describe('Default parent Rem ID for items that omit parentRemId'),
    tagRemIds: z
      .array(z.string().refine((v) => v.trim().length > 0, 'tagRemId must not be empty'))
      .optional()
      .describe('Default tag Rem IDs for items that omit tagRemIds'),
    timeoutMs: TimeoutMsSchema,
  })
  .strict();

export const ManagePortalSchema = z
  .object({
    operation: z
      .enum(['create', 'add', 'remove', 'read'])
      .describe('Portal operation: create a portal, add/remove a Rem, or read included Rems'),
    portalRemId: z.string().min(1).optional().describe('Portal Rem ID (required unless create)'),
    remId: z
      .string()
      .min(1)
      .optional()
      .describe('Rem ID to include/exclude (required for add/remove)'),
    title: z.string().optional().describe('Optional portal title for create'),
    parentRemId: z.string().min(1).optional().describe('Optional parent Rem ID for create'),
    timeoutMs: TimeoutMsSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if ((value.operation === 'add' || value.operation === 'remove') && !value.remId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `remId is required when operation is ${value.operation}`,
        path: ['remId'],
      });
    }
    if (value.operation !== 'create' && !value.portalRemId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'portalRemId is required unless operation is create',
        path: ['portalRemId'],
      });
    }
  });

export const CreateLinkRemSchema = z
  .object({
    url: z.string().min(1).describe('http(s) URL to create as a RemNote link Rem'),
    title: z.string().optional().describe('Optional Title powerup text'),
    parentRemId: z.string().min(1).optional().describe('Optional parent Rem ID'),
    timeoutMs: TimeoutMsSchema,
  })
  .strict();

export const QueryCardsSchema = z
  .object({
    rootRemId: z.string().min(1).optional().describe('Root Rem ID to traverse'),
    tagRemId: z
      .string()
      .min(1)
      .optional()
      .describe('Query Rems directly tagged with this tag Rem ID (alternative to rootRemId)'),
    scope: z
      .enum(['tree', 'children', 'self'])
      .optional()
      .describe('Traversal scope under rootRemId (default: tree)'),
    study: z
      .enum(['reviewed', 'new', 'mixed', 'unknown'])
      .optional()
      .describe('Filter card Rems by derived study state'),
    mark: z
      .enum([
        'extra',
        'legacy',
        'answer',
        'disabled',
        'multipleChoice',
        'typeAnswer',
        'list',
        'autoSort',
      ])
      .optional()
      .describe(
        'Filter by Rem card marker: extra powerup, legacy same-name Extra tag, answer line, etc.'
      ),
    contains: z
      .string()
      .optional()
      .describe('Case-insensitive substring filter on the rendered title'),
    fields: z
      .array(
        z.enum([
          'remId',
          'title',
          'headline',
          'back',
          'cardDirection',
          'study',
          'cards',
          'history',
          'marks',
          'tags',
          'path',
          'document',
          'remType',
        ])
      )
      .min(1)
      .optional()
      .describe('Fields to return (default: remId, title, headline, cardDirection, study, cards)'),
    limit: z.number().int().min(1).max(150).default(50).describe('Maximum results per page'),
    cursor: z
      .string()
      .optional()
      .describe(
        'Opaque cursor from a previous remnote_query_cards page (pass only cursor and limit)'
      ),
    timeoutMs: TimeoutMsSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.cursor !== undefined) {
      if (
        value.rootRemId !== undefined ||
        value.tagRemId !== undefined ||
        value.scope !== undefined ||
        value.study !== undefined ||
        value.mark !== undefined ||
        value.contains !== undefined ||
        value.fields !== undefined
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'When cursor is provided, pass only cursor and optional limit',
        });
      }
      return;
    }
    if ((value.rootRemId === undefined) === (value.tagRemId === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'remnote_query_cards requires exactly one of rootRemId or tagRemId',
      });
    }
  });

const RawRichTextElementSchema = z
  .object({
    i: z.literal('m'),
    text: z.string(),
    b: z.boolean().optional(),
    l: z.boolean().optional(),
    u: z.boolean().optional(),
    code: z.boolean().optional(),
    sup: z.boolean().optional(),
    sub: z.boolean().optional(),
    h: z.union([z.string(), z.number()]).optional(),
    tc: z
      .union([z.string(), z.number()])
      .optional()
      .describe(
        'Text color from RemNote SDK RemColor: 0=clear/default, 1=Red, 2=Orange, 3=Yellow, 4=Green, 5=Purple, 6=Blue, 7=Gray, 8=Brown, 9=Pink (note: 5 is Purple, 6 is Blue)'
      ),
    url: z.string().optional(),
    qId: z.string().min(1).optional(),
    language: z.string().optional(),
  })
  .strict()
  .refine((el) => !(el.url !== undefined && el.qId !== undefined), {
    message: 'Cannot specify both url and qId on the same rich-text element',
  });

export const SetRichTextSchema = z
  .object({
    remId: z
      .string()
      .min(1)
      .describe('Rem ID whose text should be replaced (must not hold card data)'),
    richText: z
      .array(z.union([z.string(), RawRichTextElementSchema]))
      .min(1)
      .describe(
        'Raw rich-text elements: plain strings (may contain newlines) or { i:"m", text, b/l/u/code/sup/sub/h/tc/url/qId/language } (tc RemColor: 0=clear, 1=Red, 2=Orange, 3=Yellow, 4=Green, 5=Purple, 6=Blue, 7=Gray, 8=Brown, 9=Pink)'
      ),
    timeoutMs: TimeoutMsSchema,
  })
  .strict();

export const SetImageSizeSchema = z
  .object({
    remId: z
      .string()
      .min(1)
      .describe('Rem ID (scope rem: holds the image; scope descendants: root)'),
    scope: z
      .enum(['rem', 'descendants'])
      .default('rem')
      .describe(
        '"rem" resizes images in one field; "descendants" assigns widths in document order'
      ),
    field: z
      .enum(['text', 'backText'])
      .optional()
      .describe('Rich-text field for scope "rem" (default: text)'),
    width: z.number().positive().optional().describe('Display width for scope "rem"'),
    height: z
      .number()
      .positive()
      .optional()
      .describe('Optional display height for scope "rem" (default: proportional)'),
    widths: z
      .array(z.number().positive())
      .min(1)
      .optional()
      .describe('Widths per unsized descendant image in document order for scope "descendants"'),
    timeoutMs: TimeoutMsSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.scope === 'descendants') {
      if (value.widths === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'widths is required when scope is descendants',
          path: ['widths'],
        });
      }
      if (value.width !== undefined || value.height !== undefined || value.field !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'scope "descendants" accepts widths only; do not pass field, width, or height',
        });
      }
      return;
    }
    if (value.width === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'width is required when scope is rem',
        path: ['width'],
      });
    }
    if (value.widths !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'widths is only valid with scope "descendants"',
        path: ['widths'],
      });
    }
  });

export const SetFontSizeSchema = z
  .object({
    remId: z.string().min(1).describe('Rem ID whose heading size should change'),
    size: z
      .union([z.enum(['H1', 'H2', 'H3']), z.null()])
      .describe('Heading size H1/H2/H3, or null to clear'),
    timeoutMs: TimeoutMsSchema,
  })
  .strict();

export const AddSourceSchema = z
  .object({
    remId: z.string().min(1).describe('Rem ID that should receive the source'),
    sourceRemId: z.string().min(1).describe('Existing Rem ID to add as a source (e.g. a PDF Rem)'),
    timeoutMs: TimeoutMsSchema,
  })
  .strict();

export const PlanMovePreviewSchema = z
  .object({
    action: z.literal('move').optional(),
    remId: z.string().min(1).describe('Rem ID to move (must have a parent Rem)'),
    newParentRemId: z.string().min(1).describe('Destination parent Rem ID'),
    position: InsertChildrenPositionSchema.default('last').describe(
      'Placement under the new parent (default: last)'
    ),
    siblingRemId: z.string().optional().describe('Sibling Rem ID required for before/after'),
    timeoutMs: TimeoutMsSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if ((value.position === 'before' || value.position === 'after') && !value.siblingRemId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `siblingRemId is required when position is ${value.position}`,
        path: ['siblingRemId'],
      });
    }
    if ((value.position === 'first' || value.position === 'last') && value.siblingRemId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `siblingRemId must not be provided when position is ${value.position}`,
        path: ['siblingRemId'],
      });
    }
  });

export const PlanSortSpecSchema = z
  .object({
    by: z
      .enum(['title', 'extraCardDetail', 'property'])
      .describe(
        'Sort key: title (case-insensitive natural), extraCardDetail (Extra Card Detail marks), or property (tag property values)'
      ),
    direction: z
      .enum(['asc', 'desc'])
      .optional()
      .describe(
        'Sort direction (default asc; for extraCardDetail asc puts Extra Card Detail Rems last)'
      ),
    propertyRemId: z
      .string()
      .min(1)
      .optional()
      .describe('Property Rem ID; required when by is property'),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.by === 'property' && !value.propertyRemId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'sort.propertyRemId is required when sort.by is property',
        path: ['propertyRemId'],
      });
    }
    if (value.by !== 'property' && value.propertyRemId !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'sort.propertyRemId is only valid when sort.by is property',
        path: ['propertyRemId'],
      });
    }
  });

export const PlanReorderPreviewSchema = z
  .object({
    action: z.literal('reorder'),
    parentRemId: z.string().min(1).describe('Parent Rem whose direct children should be reordered'),
    order: z
      .array(z.string().min(1))
      .min(2)
      .optional()
      .describe(
        'Explicit target order for the selected children (all direct children when subsetRemIds is omitted)'
      ),
    sort: PlanSortSpecSchema.optional().describe(
      'Sort specification for the selected children (stable; ties keep existing order)'
    ),
    subsetRemIds: z
      .array(z.string().min(1))
      .min(2)
      .optional()
      .describe(
        'Optional subset of direct children to reorder or sort in place; omitted = all children'
      ),
    timeoutMs: TimeoutMsSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if ((value.order !== undefined) === (value.sort !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Reorder preview requires exactly one of order or sort',
        path: ['order'],
      });
    }
    if (value.order && new Set(value.order).size !== value.order.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'order must not contain duplicates',
        path: ['order'],
      });
    }
    if (value.subsetRemIds && new Set(value.subsetRemIds).size !== value.subsetRemIds.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'subsetRemIds must not contain duplicates',
        path: ['subsetRemIds'],
      });
    }
  });

export const PlanPreviewSchema = z.union([PlanReorderPreviewSchema, PlanMovePreviewSchema]);

export const PlanIdSchema = z
  .object({
    planId: z.string().min(1).describe('Plan ID returned by remnote_plan_preview'),
    timeoutMs: TimeoutMsSchema,
  })
  .strict();
