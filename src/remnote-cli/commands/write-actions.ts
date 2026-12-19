import { Command, InvalidArgumentError } from 'commander';
import { createCommandClient } from '../client/command-client.js';
import { formatResult, formatError, type OutputFormat } from '../output/formatter.js';
import { EXIT } from '../config.js';
import { resolveOptionalInlineOrFileContent } from './content-input.js';
import { validateNotFlag } from './arg-utils.js';

type InsertPosition = 'first' | 'last' | 'before' | 'after';
const REM_CLASSIFICATIONS = [
  'document',
  'dailyDocument',
  'concept',
  'descriptor',
  'portal',
  'text',
] as const;

function validateExpectedOldRemType(value: string, command: Command): string {
  validateNotFlag(value, command);
  if (!REM_CLASSIFICATIONS.includes(value as (typeof REM_CLASSIFICATIONS)[number])) {
    throw new InvalidArgumentError(
      `expectedOldRemType must be one of: ${REM_CLASSIFICATIONS.join(', ')}`
    );
  }
  return value;
}

function formatRemResult(data: unknown, emptyMessage: string): string {
  const r = data as { remIds?: string[]; titles?: string[] };
  const ids = r.remIds || [];
  const titles = r.titles || [];
  if (ids.length === 0) return emptyMessage;
  return ids.map((id, i) => `Updated/Created: ${titles[i] || '(untitled)'} (ID: ${id})`).join('\n');
}

async function resolveRequiredContent(options: {
  content: string | undefined;
  contentFile: string | undefined;
}): Promise<string> {
  const content = await resolveOptionalInlineOrFileContent({
    inlineText: options.content,
    filePath: options.contentFile,
    inlineFlag: '--content',
    fileFlag: '--content-file',
  });

  if (content === undefined) {
    throw new Error(
      'Provide exactly one content source: --content <text> or --content-file <path|->'
    );
  }

  return content;
}

export function registerInsertChildrenCommand(program: Command): void {
  const subprogram = program.command('insert-children <parent-rem-id>');
  const validate = (val: string) => validateNotFlag(val, subprogram);

  subprogram
    .description('Insert child Rems under a parent at a deterministic position')
    .option(
      '--content <text>',
      'Content to insert (use [[id:<remId>]] for exact references)',
      validate
    )
    .option(
      '--content-file <path>',
      'Read inserted content from UTF-8 file ("-" for stdin)',
      validate
    )
    .requiredOption(
      '--position <position>',
      'Insert position: first, last, before, or after',
      validate
    )
    .option('--sibling-rem-id <id>', 'Sibling Rem ID for before/after positions', validate)
    .action(async (parentRemId: string, opts) => {
      const globalOpts = program.opts();
      const format: OutputFormat = globalOpts.text ? 'text' : 'json';
      const client = createCommandClient(program);

      try {
        const content = await resolveRequiredContent({
          content: opts.content as string | undefined,
          contentFile: opts.contentFile as string | undefined,
        });
        const position = opts.position as InsertPosition;

        const payload: Record<string, unknown> = {
          parentRemId,
          content,
          position,
        };
        if (opts.siblingRemId) payload.siblingRemId = opts.siblingRemId;

        const result = await client.execute('insert_children', payload);
        console.log(
          formatResult(result, format, (data) =>
            formatRemResult(data, `Inserted children under ${parentRemId}`)
          )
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

export function registerReplaceChildrenCommand(program: Command): void {
  const subprogram = program.command('replace-children <parent-rem-id>');
  const validate = (val: string) => validateNotFlag(val, subprogram);

  subprogram
    .description('Replace all direct child Rems under a parent')
    .option(
      '--content <text>',
      'Replacement content (use [[id:<remId>]] for exact references)',
      validate
    )
    .option(
      '--content-file <path>',
      'Read replacement content from UTF-8 file ("-" for stdin; empty file clears children)',
      validate
    )
    .action(async (parentRemId: string, opts) => {
      const globalOpts = program.opts();
      const format: OutputFormat = globalOpts.text ? 'text' : 'json';
      const client = createCommandClient(program);

      try {
        const content = await resolveRequiredContent({
          content: opts.content as string | undefined,
          contentFile: opts.contentFile as string | undefined,
        });

        const result = await client.execute('replace_children', { parentRemId, content });
        console.log(
          formatResult(result, format, (data) =>
            formatRemResult(data, `Replaced children under ${parentRemId}`)
          )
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

export function registerUpdateTagsCommand(program: Command): void {
  const subprogram = program.command('update-tags <rem-id>');

  subprogram
    .description('Add or remove tags by exact tag Rem ID')
    .option('--add-tag-ids <tag-rem-ids...>', 'Exact tag Rem IDs to add')
    .option('--remove-tag-ids <tag-rem-ids...>', 'Exact tag Rem IDs to remove')
    .action(async (remId: string, opts) => {
      const globalOpts = program.opts();
      const format: OutputFormat = globalOpts.text ? 'text' : 'json';
      const client = createCommandClient(program);

      try {
        const payload: Record<string, unknown> = { remId };
        if (opts.addTagIds?.length) payload.addTagRemIds = opts.addTagIds;
        if (opts.removeTagIds?.length) payload.removeTagRemIds = opts.removeTagIds;

        const result = await client.execute('update_tags', payload);
        console.log(
          formatResult(result, format, (data) => formatRemResult(data, `Updated tags on ${remId}`))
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

export function registerSetPropertyCommand(program: Command): void {
  const subprogram = program.command('set-property <rem-id>');
  const validate = (val: string) => validateNotFlag(val, subprogram);

  subprogram
    .description('Set or clear a tag/table property value by exact IDs')
    .requiredOption('--tag-id <id>', 'Exact tag/table Rem ID that owns the property', validate)
    .requiredOption('--property-id <id>', 'Exact property Rem ID under the tag/table Rem', validate)
    .option(
      '--value <text>',
      'Set a plain text or markdown property value; use [[id:<remId>]] for exact references',
      validate
    )
    .option(
      '--rem-reference-id <id>',
      'Set a Rem reference value; use select-option Rem IDs here too',
      validate
    )
    .option(
      '--rem-reference-alias-id <id>',
      'Reference this alias of --rem-reference-id instead of its primary name (requires --rem-reference-id)',
      validate
    )
    .option('--clear', 'Clear the property value')
    .action(async (remId: string, opts) => {
      const globalOpts = program.opts();
      const format: OutputFormat = globalOpts.text ? 'text' : 'json';
      const client = createCommandClient(program);

      try {
        const selectedValueOptions = [
          opts.value !== undefined,
          opts.remReferenceId !== undefined,
          Boolean(opts.clear),
        ].filter(Boolean).length;

        if (selectedValueOptions !== 1) {
          throw new Error('Provide exactly one of --value, --rem-reference-id, or --clear.');
        }

        if (opts.remReferenceAliasId !== undefined && opts.remReferenceId === undefined) {
          throw new Error('--rem-reference-alias-id requires --rem-reference-id.');
        }

        const value =
          opts.value !== undefined
            ? { kind: 'text', text: opts.value }
            : opts.remReferenceId !== undefined
              ? {
                  kind: 'rem_reference',
                  remId: opts.remReferenceId,
                  ...(opts.remReferenceAliasId !== undefined
                    ? { aliasId: opts.remReferenceAliasId }
                    : {}),
                }
              : { kind: 'clear' };

        const payload: Record<string, unknown> = {
          remId,
          tagRemId: opts.tagId,
          propertyRemId: opts.propertyId,
          value,
        };

        const result = await client.execute('set_property', payload);
        console.log(
          formatResult(result, format, (data) => {
            const r = data as Record<string, unknown>;
            return `Set property: ${r.propertyRemId ?? opts.propertyId} on ${r.remId ?? remId} (${r.valueKind ?? 'unknown'})`;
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

export function registerMoveNoteCommand(program: Command): void {
  const subprogram = program.command('move-note <rem-id>');
  const validate = (val: string) => validateNotFlag(val, subprogram);

  subprogram
    .description('Move a Rem and its subtree under a new parent')
    .requiredOption('--new-parent-rem-id <id>', 'New parent Rem ID', validate)
    .option('--position <position>', 'Move position: first, last, before, or after', validate)
    .option('--sibling-rem-id <id>', 'Sibling Rem ID for before/after positions', validate)
    .option('--apply', 'Perform the move. Without this flag, the command runs as dry-run.')
    .option(
      '--expected-old-parent-rem-id <id>',
      'Reject if current parent differs from this Rem ID',
      validate
    )
    .option(
      '--ancestor-depth <n>',
      'Number of parent Rems to include before/after the move',
      validate
    )
    .action(async (remId: string, opts) => {
      const globalOpts = program.opts();
      const format: OutputFormat = globalOpts.text ? 'text' : 'json';
      const client = createCommandClient(program);

      try {
        const payload: Record<string, unknown> = {
          remId,
          newParentRemId: opts.newParentRemId,
          dryRun: !opts.apply,
        };
        if (opts.position) payload.position = opts.position;
        if (opts.siblingRemId) payload.siblingRemId = opts.siblingRemId;
        if (opts.expectedOldParentRemId)
          payload.expectedOldParentRemId = opts.expectedOldParentRemId;
        if (opts.ancestorDepth) payload.ancestorDepth = parseInt(opts.ancestorDepth, 10);

        const result = await client.execute('move_note', payload);
        console.log(
          formatResult(result, format, (data) => {
            const r = data as Record<string, unknown>;
            return `${r.dryRun ? 'Dry-run move' : 'Moved'}: ${r.title ?? remId} (${r.remId ?? remId}) -> ${r.newParentTitle ?? r.newParentRemId}`;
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

export function registerDeleteNoteCommand(program: Command): void {
  const subprogram = program.command('delete-note <rem-id>');
  const validate = (val: string) => validateNotFlag(val, subprogram);

  subprogram
    .description(
      'Permanently delete a Rem and all descendants (dry-run by default; requires the bridge delete setting)'
    )
    .option('--apply', 'Perform the deletion. Without this flag, the command runs as dry-run.')
    .option(
      '--expected-title <text>',
      'Reject if the current title differs from this text',
      validate
    )
    .option(
      '--expected-descendant-count <n>',
      'Descendant count from the dry-run preview; required to delete a Rem with descendants',
      validate
    )
    .action(async (remId: string, opts) => {
      const globalOpts = program.opts();
      const format: OutputFormat = globalOpts.text ? 'text' : 'json';
      const client = createCommandClient(program);

      try {
        const payload: Record<string, unknown> = {
          remId,
          dryRun: !opts.apply,
        };
        if (opts.expectedTitle !== undefined) payload.expectedTitle = opts.expectedTitle;
        if (opts.expectedDescendantCount !== undefined) {
          if (!/^\d+$/.test(String(opts.expectedDescendantCount))) {
            throw new Error('--expected-descendant-count must be a non-negative integer.');
          }
          const count = Number.parseInt(opts.expectedDescendantCount, 10);
          if (!Number.isInteger(count) || count < 0) {
            throw new Error('--expected-descendant-count must be a non-negative integer.');
          }
          payload.expectedDescendantCount = count;
        }

        const result = await client.execute('delete_note', payload);
        console.log(
          formatResult(result, format, (data) => {
            const r = data as Record<string, unknown>;
            const label = r.deleted
              ? 'Deleted'
              : r.dryRun
                ? 'Dry-run delete (nothing deleted)'
                : 'Delete preview';
            return `${label}: ${r.title ?? remId} (${r.remId ?? remId}); descendants=${String(r.descendantCount ?? '?')}`;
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

export function registerSetRemFeaturesCommand(program: Command): void {
  const subprogram = program.command('set-rem-features <rem-id>');
  const validate = (val: string) => validateNotFlag(val, subprogram);

  subprogram
    .description('Set controlled powerup/quote/list features on a Rem')
    .option('--extra-card-detail', 'Apply the Extra Card Detail powerup')
    .option('--no-extra-card-detail', 'Remove the Extra Card Detail powerup')
    .option('--todo-status <status>', 'Todo powerup status: todo, finished, or clear', validate)
    .option('--code-language <language>', 'Set the Code powerup language', validate)
    .option('--clear-code', 'Remove the Code powerup')
    .option('--quote', 'Mark the Rem as a quote')
    .option('--no-quote', 'Unmark the Rem as a quote')
    .option('--list-item', 'Mark the Rem as a list item')
    .option('--no-list-item', 'Unmark the Rem as a list item')
    .option('--template-rem-id <id>', 'Apply this template Rem', validate)
    .option('--clear-template', 'Remove the applied template')
    .option('--multiple-choice', 'Apply the Multiple Choice powerup (question Rem)')
    .option('--no-multiple-choice', 'Remove the Multiple Choice powerup')
    .option('--card-item', 'Mark the Rem as a card item (e.g. a multiple-choice option)')
    .option('--no-card-item', 'Unmark the Rem as a card item')
    .option('--multiple-choice-correct', 'Mark this option as the correct multiple-choice answer')
    .option(
      '--no-multiple-choice-correct',
      'Unmark this option as the correct multiple-choice answer'
    )
    .action(async (remId: string, opts) => {
      const globalOpts = program.opts();
      const format: OutputFormat = globalOpts.text ? 'text' : 'json';
      const client = createCommandClient(program);

      try {
        if (opts.codeLanguage !== undefined && opts.clearCode) {
          throw new Error('Provide only one of --code-language or --clear-code.');
        }
        if (opts.templateRemId !== undefined && opts.clearTemplate) {
          throw new Error('Provide only one of --template-rem-id or --clear-template.');
        }

        const payload: Record<string, unknown> = { remId };
        if (opts.extraCardDetail !== undefined) payload.isExtraCardDetail = opts.extraCardDetail;
        if (opts.todoStatus !== undefined) payload.todoStatus = opts.todoStatus;
        if (opts.clearCode) payload.codeLanguage = null;
        else if (opts.codeLanguage !== undefined) payload.codeLanguage = opts.codeLanguage;
        if (opts.quote !== undefined) payload.isQuote = opts.quote;
        if (opts.listItem !== undefined) payload.isListItem = opts.listItem;
        if (opts.clearTemplate) payload.templateRemId = null;
        else if (opts.templateRemId !== undefined) payload.templateRemId = opts.templateRemId;
        if (opts.multipleChoice !== undefined) payload.multipleChoice = opts.multipleChoice;
        if (opts.cardItem !== undefined) payload.isCardItem = opts.cardItem;
        if (opts.multipleChoiceCorrect !== undefined) {
          payload.multipleChoiceCorrectAnswer = opts.multipleChoiceCorrect;
        }

        if (Object.keys(payload).length === 1) {
          throw new Error(
            'Provide at least one feature option (for example --extra-card-detail, --todo-status, --quote, --multiple-choice).'
          );
        }

        const result = await client.execute('set_rem_features', payload);
        console.log(
          formatResult(result, format, (data) => {
            const r = data as Record<string, unknown>;
            const parts = [
              `extraCardDetail=${String(r.isExtraCardDetail ?? '?')}`,
              ...(r.todoStatus ? [`todo=${String(r.todoStatus)}`] : []),
              ...(r.codeLanguage !== undefined ? [`code=${String(r.codeLanguage)}`] : []),
              `quote=${String(r.isQuote ?? '?')}`,
              `listItem=${String(r.isListItem ?? '?')}`,
              ...(r.templateRemId ? [`template=${String(r.templateRemId)}`] : []),
              ...(r.multipleChoice !== undefined
                ? [`multipleChoice=${String(r.multipleChoice)}`]
                : []),
              ...(r.isCardItem !== undefined ? [`cardItem=${String(r.isCardItem)}`] : []),
              ...(r.multipleChoiceCorrectNote
                ? [`note=${String(r.multipleChoiceCorrectNote)}`]
                : []),
            ];
            return `Updated features on ${r.remId ?? remId}: ${parts.join(', ')}`;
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

export function registerSetDocumentStatusCommand(program: Command): void {
  const subprogram = program.command('set-document-status <rem-id>');
  const validateExpectedType = (val: string) => validateExpectedOldRemType(val, subprogram);

  subprogram
    .description('Preview or set document status on an existing Rem')
    .option('--document', 'Mark the Rem as a document')
    .option('--no-document', 'Unmark the Rem as a document')
    .option('--apply', 'Apply the change. Without this flag, the command runs as dry-run.')
    .option(
      '--expected-old-rem-type <type>',
      `Reject if current remType differs from this value (${REM_CLASSIFICATIONS.join(', ')})`,
      validateExpectedType
    )
    .action(async (remId: string, opts) => {
      const globalOpts = program.opts();
      const format: OutputFormat = globalOpts.text ? 'text' : 'json';
      const client = createCommandClient(program);

      try {
        if (typeof opts.document !== 'boolean') {
          throw new Error('Provide --document or --no-document.');
        }

        const payload: Record<string, unknown> = {
          remId,
          isDocument: opts.document,
          dryRun: !opts.apply,
        };
        if (opts.expectedOldRemType) payload.expectedOldRemType = opts.expectedOldRemType;

        const result = await client.execute('set_document_status', payload);
        console.log(
          formatResult(result, format, (data) => {
            const r = data as Record<string, unknown>;
            const label = r.dryRun
              ? 'Dry-run document status'
              : r.changed
                ? 'Updated document status'
                : 'Document status unchanged';
            return `${label}: ${r.title ?? remId} (${r.remId ?? remId}) ${r.oldRemType ?? '?'} -> ${r.newRemType ?? '?'}; isDocument=${String(r.newIsDocument ?? r.requestedIsDocument)}`;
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
