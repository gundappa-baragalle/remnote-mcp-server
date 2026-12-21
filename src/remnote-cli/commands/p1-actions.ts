import { Command, InvalidArgumentError } from 'commander';
import { readFile } from 'node:fs/promises';
import { createCommandClient } from '../client/command-client.js';
import { formatResult, formatError, type OutputFormat } from '../output/formatter.js';
import { EXIT } from '../config.js';
import { resolveOptionalInlineOrFileContent } from './content-input.js';
import { addTimeoutOption, validateNotFlag } from './arg-utils.js';
import { CreateTableRowSchema } from '../../schemas/remnote-schemas.js';

function parsePositiveNumber(value: string, label: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new InvalidArgumentError(`${label} must be a positive number.`);
  }
  return parsed;
}

async function parseJsonFromInput(
  inline: string | undefined,
  file: string | undefined,
  inlineFlag: string,
  fileFlag: string,
  label: string
): Promise<unknown | undefined> {
  const raw = await resolveOptionalInlineOrFileContent({
    inlineText: inline,
    filePath: file,
    inlineFlag,
    fileFlag,
    preserveEscapes: true,
  });
  if (raw === undefined) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch (error) {
    throw new Error(
      `${label} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error }
    );
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function registerCreateTableCommand(program: Command): void {
  const subprogram = program.command('create-table <title>');
  const validate = (val: string) => validateNotFlag(val, subprogram);

  subprogram
    .description('Create an Advanced Table with a tag Rem and property columns')
    .option('--parent-id <id>', 'Optional parent Rem ID', validate)
    .option(
      '--column <spec>',
      'Column definition as name or name:type (repeatable)',
      (value: string, previous: string[]) => {
        validate(value);
        return [...previous, value];
      },
      []
    );

  addTimeoutOption(subprogram).action(async (title: string, opts) => {
    const globalOpts = program.opts();
    const format: OutputFormat = globalOpts.text ? 'text' : 'json';
    const client = createCommandClient(program);

    try {
      const specs = (opts.column as string[] | undefined) ?? [];
      if (specs.length === 0) {
        throw new Error('Provide at least one --column <name[:type]>.');
      }
      const columns = specs.map((spec) => {
        const separator = spec.indexOf(':');
        const name = (separator >= 0 ? spec.slice(0, separator) : spec).trim();
        const type = separator >= 0 ? spec.slice(separator + 1).trim() : undefined;
        if (!name) {
          throw new Error(`Invalid --column "${spec}": column name must not be empty.`);
        }
        return { name, ...(type ? { type } : {}) };
      });

      const payload: Record<string, unknown> = { title, columns };
      if (opts.parentId) payload.parentRemId = opts.parentId;
      if (opts.timeoutMs !== undefined) payload.timeoutMs = opts.timeoutMs;

      const result = await client.execute('create_table', payload);
      console.log(
        formatResult(result, format, (data) => {
          const r = data as {
            tableRemId?: string;
            tablePortalRemId?: string;
            title?: string;
            columns?: Array<{ name?: string; typeApplied?: boolean }>;
          };
          const cols = (r.columns ?? [])
            .map((c) => `${c.name ?? '?'}${c.typeApplied ? '' : ' (type not applied)'}`)
            .join(', ');
          return `Created table ${r.title ?? title} (${r.tableRemId ?? '?'}); portal=${r.tablePortalRemId ?? '?'}; columns=${cols || 'none'}`;
        })
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(formatError(message, format));
      process.exit(EXIT.ERROR);
    } finally {
      await client.close();
    }
  });
}

export function registerCreateTableRowCommand(program: Command): void {
  const subprogram = program.command('create-table-row <table-rem-id>');
  const validate = (val: string) => validateNotFlag(val, subprogram);

  subprogram
    .description('Create a row Rem tagged with an Advanced Table')
    .requiredOption('--title <text>', 'Row title', validate)
    .option('--parent-id <id>', 'Optional parent Rem ID for the row', validate)
    .option(
      '--values-json <json>',
      'Initial property values JSON keyed by property Rem ID',
      validate
    )
    .option(
      '--values-file <path>',
      'Read initial property values JSON from a UTF-8 file ("-" for stdin)',
      validate
    );

  addTimeoutOption(subprogram).action(async (tableRemId: string, opts) => {
    const globalOpts = program.opts();
    const format: OutputFormat = globalOpts.text ? 'text' : 'json';
    const client = createCommandClient(program);

    try {
      const values = await parseJsonFromInput(
        opts.valuesJson,
        opts.valuesFile,
        '--values-json',
        '--values-file',
        'Initial property values'
      );
      if (values !== undefined && !isPlainObject(values)) {
        throw new Error('Initial property values must be a JSON object keyed by property Rem ID.');
      }
      const payload: Record<string, unknown> = { tableRemId, title: opts.title };
      if (opts.parentId) payload.parentRemId = opts.parentId;
      if (values !== undefined) payload.values = values;
      if (opts.timeoutMs !== undefined) payload.timeoutMs = opts.timeoutMs;

      const result = await client.execute('create_table_row', payload);
      console.log(
        formatResult(result, format, (data) => {
          const r = data as {
            remId?: string;
            title?: string;
            tableRemId?: string;
            propertyIds?: string[];
          };
          return `Created table row: ${r.title ?? opts.title} (${r.remId ?? '?'}) in table ${r.tableRemId ?? tableRemId}; properties=${(r.propertyIds ?? []).join(', ') || 'none'}`;
        })
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(formatError(message, format));
      process.exit(EXIT.ERROR);
    } finally {
      await client.close();
    }
  });
}

async function readStdinText(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

function parsePositiveInt(value: string, label: string): number {
  if (!/^\d+$/.test(value)) {
    throw new InvalidArgumentError(`${label} must be a positive integer.`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new InvalidArgumentError(`${label} must be a positive integer.`);
  }
  return parsed;
}

export function registerCreateTableRowsCommand(program: Command): void {
  const subprogram = program.command('create-table-rows <table-rem-id>');
  const validate = (val: string) => validateNotFlag(val, subprogram);

  subprogram
    .description('Bulk-create table rows sequentially from a JSON array file ("-" for stdin)')
    .requiredOption('--file <path>', 'JSON array file of row objects ("-" for stdin)', validate)
    .option(
      '--dry-run',
      'Validate every row locally against CreateTableRowSchema without calling the bridge'
    )
    .option('--parent-id <id>', 'Default parent Rem ID for items that omit parentRemId', validate)
    .option(
      '--skip-existing',
      'Skip rows whose title already exists as a direct child of --parent-id (or <table-rem-id>) or earlier in this batch'
    )
    .option('--progress', 'Print per-row progress lines to stderr (keeps stdout clean)')
    .option(
      '--timeout-ms <ms>',
      'Default per-call bridge wait timeout in milliseconds',
      (value: string) => {
        validate(value);
        return parsePositiveInt(value, '--timeout-ms');
      }
    )
    .action(async (tableRemId: string, opts) => {
      const globalOpts = program.opts();
      const format: OutputFormat = globalOpts.text ? 'text' : 'json';
      const client = createCommandClient(program);

      try {
        const raw =
          opts.file === '-' ? await readStdinText() : await readFile(opts.file as string, 'utf8');
        let parsedJson: unknown;
        try {
          parsedJson = JSON.parse(raw) as unknown;
        } catch (error) {
          throw new Error(
            `--file JSON is invalid: ${error instanceof Error ? error.message : String(error)}`,
            { cause: error }
          );
        }
        if (!Array.isArray(parsedJson)) {
          throw new Error('--file JSON must be an array of table row objects.');
        }

        if (opts.dryRun) {
          const items: Array<{ index: number; title?: string; valid: boolean; error?: string }> =
            [];
          let validCount = 0;
          for (let index = 0; index < parsedJson.length; index += 1) {
            const rawItem = parsedJson[index];
            if (!isPlainObject(rawItem)) {
              items.push({
                index,
                valid: false,
                error: 'Item must be a JSON object with title (and optional values/parentRemId).',
              });
              continue;
            }
            const candidate: Record<string, unknown> = { ...rawItem };
            if (candidate.tableRemId === undefined) candidate.tableRemId = tableRemId;
            if (candidate.parentRemId === undefined && opts.parentId !== undefined) {
              candidate.parentRemId = opts.parentId;
            }
            if (candidate.timeoutMs === undefined && opts.timeoutMs !== undefined) {
              candidate.timeoutMs = opts.timeoutMs;
            }
            const parsed = CreateTableRowSchema.safeParse(candidate);
            if (parsed.success) {
              validCount += 1;
              items.push({ index, title: parsed.data.title, valid: true });
            } else {
              const detail = parsed.error.issues
                .map((issue) =>
                  issue.path.length > 0
                    ? `${issue.path.join('.')}: ${issue.message}`
                    : issue.message
                )
                .join('; ');
              items.push({
                index,
                ...(typeof rawItem.title === 'string' ? { title: rawItem.title } : {}),
                valid: false,
                error: detail,
              });
            }
          }
          const dryRunResult = {
            dryRun: true as const,
            tableRemId,
            total: parsedJson.length,
            valid: validCount,
            invalid: parsedJson.length - validCount,
            items,
          };
          console.log(
            formatResult(dryRunResult, format, (data) => {
              const r = data as typeof dryRunResult;
              const lines = [
                `Dry run table rows (${r.tableRemId}): ${r.valid}/${r.total} valid, ${r.invalid} invalid (no Rems created)`,
              ];
              for (const item of r.items) {
                lines.push(
                  item.valid
                    ? `  [${item.index}] VALID${item.title ? ` (${item.title})` : ''}`
                    : `  [${item.index}] INVALID${item.title ? ` (${item.title})` : ''}: ${item.error}`
                );
              }
              return lines.join('\n');
            })
          );
          if (dryRunResult.invalid > 0) {
            process.exitCode = EXIT.ERROR;
          }
          return;
        }

        const created: Array<{
          index: number;
          remId?: string;
          title?: string;
          tableRemId?: string;
          propertyIds?: string[];
        }> = [];
        const skippedItems: Array<{ index: number; title: string; reason: string }> = [];
        const failures: Array<{ index: number; title?: string; error: string }> = [];

        const existingTitles = new Set<string>();
        if (opts.skipExisting) {
          const scanParentId = (opts.parentId as string | undefined) ?? tableRemId;
          let cursor: string | undefined;
          do {
            const page = (await client.execute('list_children', {
              parentRemId: scanParentId,
              limit: 150,
              view: 'compact',
              ...(cursor ? { cursor } : {}),
              ...(opts.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}),
            })) as {
              children?: Array<{ title?: string }>;
              hasMore?: boolean;
              nextCursor?: string;
            };
            for (const child of page.children ?? []) {
              if (typeof child.title === 'string') {
                existingTitles.add(child.title);
              }
            }
            cursor = page.hasMore ? page.nextCursor : undefined;
          } while (cursor);
        }

        for (let index = 0; index < parsedJson.length; index += 1) {
          const rawItem = parsedJson[index];
          if (!isPlainObject(rawItem)) {
            failures.push({
              index,
              error: 'Item must be a JSON object with title (and optional values/parentRemId).',
            });
            if (opts.progress) {
              process.stderr.write(`[${index + 1}/${parsedJson.length}] invalid object\n`);
            }
            continue;
          }
          const titleLabel = typeof rawItem.title === 'string' ? rawItem.title : '';
          if (opts.skipExisting && titleLabel && existingTitles.has(titleLabel)) {
            skippedItems.push({ index, title: titleLabel, reason: 'existing_title' });
            if (opts.progress) {
              process.stderr.write(
                `[${index + 1}/${parsedJson.length}] ${titleLabel} skipped (existing)\n`
              );
            }
            continue;
          }
          const payload: Record<string, unknown> = { ...rawItem };
          if (payload.tableRemId === undefined) payload.tableRemId = tableRemId;
          if (payload.parentRemId === undefined && opts.parentId !== undefined) {
            payload.parentRemId = opts.parentId;
          }
          if (payload.timeoutMs === undefined && opts.timeoutMs !== undefined) {
            payload.timeoutMs = opts.timeoutMs;
          }
          const startedAt = Date.now();
          try {
            const res = (await client.execute('create_table_row', payload)) as Record<
              string,
              unknown
            >;
            created.push({ index, ...res });
            if (titleLabel) {
              existingTitles.add(titleLabel);
            }
            if (opts.progress) {
              process.stderr.write(
                `[${index + 1}/${parsedJson.length}] ${titleLabel || '?'} ok (${Date.now() - startedAt}ms)\n`
              );
            }
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            failures.push({
              index,
              ...(titleLabel ? { title: titleLabel } : {}),
              error: message,
            });
            if (opts.progress) {
              process.stderr.write(
                `[${index + 1}/${parsedJson.length}] ${titleLabel || '?'} failed (${Date.now() - startedAt}ms): ${message}\n`
              );
            }
          }
        }

        const bulkResult = {
          tableRemId,
          total: parsedJson.length,
          succeeded: created.length,
          skipped: skippedItems.length,
          failed: failures.length,
          created,
          skippedItems,
          failures,
        };
        console.log(
          formatResult(bulkResult, format, (data) => {
            const r = data as typeof bulkResult;
            const lines = [
              `Bulk table rows (${r.tableRemId}): ${r.succeeded}/${r.total} created, ${r.skipped} skipped, ${r.failed} failed`,
            ];
            for (const item of r.created) {
              lines.push(`  [${item.index}] CREATED ${item.remId ?? '?'} (${item.title ?? ''})`);
            }
            for (const skipped of r.skippedItems) {
              lines.push(`  [${skipped.index}] SKIPPED (${skipped.title}): ${skipped.reason}`);
            }
            for (const fail of r.failures) {
              lines.push(
                `  [${fail.index}] FAILED${fail.title ? ` (${fail.title})` : ''}: ${fail.error}`
              );
            }
            return lines.join('\n');
          })
        );
        if (failures.length > 0) {
          process.exitCode = EXIT.ERROR;
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(formatError(message, format));
        process.exit(EXIT.ERROR);
      } finally {
        await client.close();
      }
    });
}

export function registerManagePortalCommand(program: Command): void {
  const subprogram = program.command('manage-portal');
  const validate = (val: string) => validateNotFlag(val, subprogram);

  subprogram
    .description('Create a portal, add/remove Rems in it, or read its included Rems')
    .requiredOption(
      '--operation <operation>',
      'Portal operation: create, add, remove, or read',
      (value: string) => {
        validate(value);
        if (!['create', 'add', 'remove', 'read'].includes(value)) {
          throw new InvalidArgumentError('operation must be one of: create, add, remove, read');
        }
        return value;
      }
    )
    .option('--portal-id <id>', 'Portal Rem ID (required unless create)', validate)
    .option('--rem-id <id>', 'Rem ID to include/exclude (required for add/remove)', validate)
    .option('--title <text>', 'Optional portal title for create', validate)
    .option('--parent-id <id>', 'Optional parent Rem ID for create', validate);

  addTimeoutOption(subprogram).action(async (opts) => {
    const globalOpts = program.opts();
    const format: OutputFormat = globalOpts.text ? 'text' : 'json';
    const client = createCommandClient(program);

    try {
      const payload: Record<string, unknown> = { operation: opts.operation };
      if (opts.portalId) payload.portalRemId = opts.portalId;
      if (opts.remId) payload.remId = opts.remId;
      if (opts.title !== undefined) payload.title = opts.title;
      if (opts.parentId) payload.parentRemId = opts.parentId;

      if (opts.timeoutMs !== undefined) payload.timeoutMs = opts.timeoutMs;
      const result = await client.execute('manage_portal', payload);
      console.log(
        formatResult(result, format, (data) => {
          const r = data as {
            portalRemId?: string;
            portalType?: string;
            includedRems?: Array<{ remId: string; title: string }>;
          };
          const included = (r.includedRems ?? [])
            .map((rem) => `${rem.title} (${rem.remId})`)
            .join(', ');
          return `Portal ${opts.operation}: ${r.portalRemId ?? '?'} (${r.portalType ?? 'portal'}); included=${(r.includedRems ?? []).length}${included ? ` [${included}]` : ''}`;
        })
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(formatError(message, format));
      process.exit(EXIT.ERROR);
    } finally {
      await client.close();
    }
  });
}

export function registerCreateLinkRemCommand(program: Command): void {
  const subprogram = program.command('create-link-rem <url>');

  subprogram
    .description('Create an external link Rem from an http(s) URL')
    .option('--title <text>', 'Optional link Title powerup text', (val) =>
      validateNotFlag(val, subprogram)
    )
    .option('--parent-id <id>', 'Optional parent Rem ID', (val) =>
      validateNotFlag(val, subprogram)
    );

  addTimeoutOption(subprogram).action(async (url: string, opts) => {
    const globalOpts = program.opts();
    const format: OutputFormat = globalOpts.text ? 'text' : 'json';
    const client = createCommandClient(program);

    try {
      const payload: Record<string, unknown> = { url };
      if (opts.title !== undefined) payload.title = opts.title;
      if (opts.parentId) payload.parentRemId = opts.parentId;

      if (opts.timeoutMs !== undefined) payload.timeoutMs = opts.timeoutMs;
      const result = await client.execute('create_link_rem', payload);
      console.log(
        formatResult(result, format, (data) => {
          const r = data as { remId?: string; title?: string; url?: string };
          return `Created link Rem: ${r.title ?? '?'} (${r.remId ?? '?'}) -> ${r.url ?? url}`;
        })
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(formatError(message, format));
      process.exit(EXIT.ERROR);
    } finally {
      await client.close();
    }
  });
}

export function registerQueryCardsCommand(program: Command): void {
  const subprogram = program.command('query-cards');
  const validate = (val: string) => validateNotFlag(val, subprogram);

  subprogram
    .description('Inspect flashcards under a root Rem or tagged Rems (read-only)')
    .option('--root-id <id>', 'Root Rem ID to traverse', validate)
    .option('--tag-id <id>', 'Tag Rem ID for directly tagged Rems', validate)
    .option('--scope <scope>', 'Traversal scope: tree, children, or self', validate)
    .option('--study <state>', 'Filter by study state: reviewed, new, mixed, or unknown', validate)
    .option(
      '--mark <mark>',
      'Filter by marker: extra, legacy, answer, disabled, multipleChoice, typeAnswer, list, or autoSort',
      validate
    )
    .option('--contains <text>', 'Case-insensitive substring filter on the title', validate)
    .option('--fields <list>', 'Comma-separated fields to return', validate)
    .option('--limit <n>', 'Maximum results per page (1-150, default 50)', validate)
    .option('--cursor <cursor>', 'Opaque cursor from a previous page', validate);

  addTimeoutOption(subprogram).action(async (opts) => {
    const globalOpts = program.opts();
    const format: OutputFormat = globalOpts.text ? 'text' : 'json';
    const client = createCommandClient(program);

    try {
      const payload: Record<string, unknown> = {};
      if (opts.rootId) payload.rootRemId = opts.rootId;
      if (opts.tagId) payload.tagRemId = opts.tagId;
      if (opts.scope) payload.scope = opts.scope;
      if (opts.study) payload.study = opts.study;
      if (opts.mark) payload.mark = opts.mark;
      if (opts.contains !== undefined) payload.contains = opts.contains;
      if (opts.fields) {
        const fields = String(opts.fields)
          .split(',')
          .map((field) => field.trim())
          .filter(Boolean);
        if (fields.length === 0) throw new Error('--fields must list at least one field.');
        payload.fields = fields;
      }
      if (opts.limit !== undefined) {
        if (!/^\d+$/.test(String(opts.limit))) {
          throw new Error('--limit must be a positive integer.');
        }
        const limit = Number.parseInt(opts.limit, 10);
        if (!Number.isInteger(limit) || limit < 1)
          throw new Error('--limit must be a positive integer.');
        payload.limit = limit;
      }
      if (opts.cursor) payload.cursor = opts.cursor;
      if (opts.timeoutMs !== undefined) payload.timeoutMs = opts.timeoutMs;

      const result = await client.execute('query_cards', payload);
      console.log(
        formatResult(result, format, (data) => {
          const r = data as {
            results?: Array<{
              remId: string;
              title?: string;
              study?: string;
              cards?: Array<{ type: string; cardId: string }>;
            }>;
            hasMore?: boolean;
            nextCursor?: string;
            totalResults?: number;
            scanned?: number;
          };
          const lines = [
            `Cards query: ${r.results?.length ?? 0} of ${r.totalResults ?? 0} results (scanned ${r.scanned ?? 0})`,
          ];
          for (const item of r.results ?? []) {
            const cardSummary = (item.cards ?? [])
              .map((card) => `${card.type}:${card.cardId}`)
              .join(', ');
            lines.push(
              `- ${item.title ?? item.remId} (${item.remId}) study=${item.study ?? 'n/a'}${cardSummary ? ` cards=[${cardSummary}]` : ''}`
            );
          }
          if (r.hasMore && r.nextCursor) lines.push(`nextCursor: ${r.nextCursor}`);
          return lines.join('\n');
        })
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(formatError(message, format));
      process.exit(EXIT.ERROR);
    } finally {
      await client.close();
    }
  });
}

export function registerSetRichTextCommand(program: Command): void {
  const subprogram = program.command('set-rich-text <rem-id>');
  const validate = (val: string) => validateNotFlag(val, subprogram);

  subprogram
    .description('Replace a non-card Rem text with raw rich-text JSON')
    .option('--rich-text-json <json>', 'Raw rich-text elements as JSON', validate)
    .option(
      '--rich-text-file <path>',
      'Read raw rich-text elements JSON from a UTF-8 file ("-" for stdin)',
      validate
    );

  addTimeoutOption(subprogram).action(async (remId: string, opts) => {
    const globalOpts = program.opts();
    const format: OutputFormat = globalOpts.text ? 'text' : 'json';
    const client = createCommandClient(program);

    try {
      const richText = await parseJsonFromInput(
        opts.richTextJson,
        opts.richTextFile,
        '--rich-text-json',
        '--rich-text-file',
        'Rich text'
      );
      if (richText === undefined) {
        throw new Error('Provide --rich-text-json <json> or --rich-text-file <path>.');
      }
      if (!Array.isArray(richText)) {
        throw new Error('Rich text must be a JSON array of strings or raw text element objects.');
      }

      const payload: Record<string, unknown> = { remId, richText };
      if (opts.timeoutMs !== undefined) payload.timeoutMs = opts.timeoutMs;
      const result = await client.execute('set_rich_text', payload);
      console.log(
        formatResult(result, format, (data) => {
          const r = data as { remId?: string; title?: string; elementCount?: number };
          return `Updated rich text on ${r.remId ?? remId}: ${r.title ?? ''} (${r.elementCount ?? 0} elements)`;
        })
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(formatError(message, format));
      process.exit(EXIT.ERROR);
    } finally {
      await client.close();
    }
  });
}

export function registerSetImageSizeCommand(program: Command): void {
  const subprogram = program.command('set-image-size <rem-id>');
  const validate = (val: string) => validateNotFlag(val, subprogram);

  subprogram
    .description('Set image display size on a Rem or assign widths to descendant images')
    .option('--scope <scope>', 'Scope: rem (default) or descendants', validate)
    .option('--field <field>', 'Field for scope rem: text (default) or backText', validate)
    .option('--width <n>', 'Display width for scope rem', validate)
    .option('--height <n>', 'Optional display height for scope rem', validate)
    .option('--widths <list>', 'Comma-separated widths for scope descendants', validate);

  addTimeoutOption(subprogram).action(async (remId: string, opts) => {
    const globalOpts = program.opts();
    const format: OutputFormat = globalOpts.text ? 'text' : 'json';
    const client = createCommandClient(program);

    try {
      const payload: Record<string, unknown> = { remId };
      if (opts.scope) payload.scope = opts.scope;
      if (opts.field) payload.field = opts.field;
      if (opts.width !== undefined) payload.width = parsePositiveNumber(opts.width, '--width');
      if (opts.height !== undefined) payload.height = parsePositiveNumber(opts.height, '--height');
      if (opts.widths !== undefined) {
        const widths = String(opts.widths)
          .split(',')
          .map((entry) => entry.trim())
          .filter(Boolean)
          .map((entry, index) => parsePositiveNumber(entry, `--widths[${index}]`));
        if (widths.length === 0)
          throw new Error('--widths must contain at least one positive number.');
        payload.widths = widths;
      }
      if (opts.timeoutMs !== undefined) payload.timeoutMs = opts.timeoutMs;

      const result = await client.execute('set_image_size', payload);
      console.log(
        formatResult(result, format, (data) => {
          const r = data as { remId?: string; scope?: string; imagesResized?: number };
          return `Resized ${r.imagesResized ?? 0} image(s) (${r.scope ?? 'rem'}) on ${r.remId ?? remId}`;
        })
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(formatError(message, format));
      process.exit(EXIT.ERROR);
    } finally {
      await client.close();
    }
  });
}

export function registerSetFontSizeCommand(program: Command): void {
  const subprogram = program.command('set-font-size <rem-id>');

  subprogram
    .description('Set or clear a Rem heading font size (H1/H2/H3 or clear)')
    .requiredOption('--size <size>', 'Heading size: H1, H2, H3, or clear', (value: string) => {
      validateNotFlag(value, subprogram);
      const normalized = value.toLowerCase();
      if (!['h1', 'h2', 'h3', 'clear', 'null'].includes(normalized)) {
        throw new InvalidArgumentError('size must be one of: H1, H2, H3, clear');
      }
      return value;
    });

  addTimeoutOption(subprogram).action(async (remId: string, opts) => {
    const globalOpts = program.opts();
    const format: OutputFormat = globalOpts.text ? 'text' : 'json';
    const client = createCommandClient(program);

    try {
      const normalized = String(opts.size).toUpperCase();
      const size =
        normalized === 'H1' || normalized === 'H2' || normalized === 'H3' ? normalized : null;
      const payload: Record<string, unknown> = { remId, size };
      if (opts.timeoutMs !== undefined) payload.timeoutMs = opts.timeoutMs;
      const result = await client.execute('set_font_size', payload);
      console.log(
        formatResult(result, format, (data) => {
          const r = data as { remId?: string; title?: string; fontSize?: string | null };
          return `Font size on ${r.remId ?? remId} (${r.title ?? ''}): ${r.fontSize ?? 'cleared'}`;
        })
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(formatError(message, format));
      process.exit(EXIT.ERROR);
    } finally {
      await client.close();
    }
  });
}

export function registerAddSourceCommand(program: Command): void {
  const subprogram = program.command('add-source <rem-id> <source-rem-id>');

  subprogram.description('Add an existing Rem (e.g. a PDF) as a source of another Rem');

  addTimeoutOption(subprogram).action(async (remId: string, sourceRemId: string, opts) => {
    const globalOpts = program.opts();
    const format: OutputFormat = globalOpts.text ? 'text' : 'json';
    const client = createCommandClient(program);

    try {
      const payload: Record<string, unknown> = { remId, sourceRemId };
      if (opts.timeoutMs !== undefined) payload.timeoutMs = opts.timeoutMs;
      const result = await client.execute('add_source', payload);
      console.log(
        formatResult(result, format, (data) => {
          const r = data as {
            remId?: string;
            sourceRemId?: string;
            sources?: Array<{ remId: string; title: string }>;
          };
          const total = r.sources?.length ?? 0;
          return `Added source ${r.sourceRemId ?? sourceRemId} to ${r.remId ?? remId}; sources=${total}`;
        })
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(formatError(message, format));
      process.exit(EXIT.ERROR);
    } finally {
      await client.close();
    }
  });
}
