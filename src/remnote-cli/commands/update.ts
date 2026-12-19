import { Command } from 'commander';
import { createCommandClient } from '../client/command-client.js';
import { formatResult, formatError, type OutputFormat } from '../output/formatter.js';
import { EXIT } from '../config.js';
import { validateNotFlag } from './arg-utils.js';
import { resolveOptionalInlineOrFileContent } from './content-input.js';

async function resolveRichTextTokens(
  inline: string | undefined,
  file: string | undefined,
  inlineFlag: string,
  fileFlag: string,
  label: string
): Promise<unknown[] | undefined> {
  const raw = await resolveOptionalInlineOrFileContent({
    inlineText: inline,
    filePath: file,
    inlineFlag,
    fileFlag,
    preserveEscapes: true,
  });
  if (raw === undefined) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch (error) {
    throw new Error(
      `${label} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error }
    );
  }
  if (!Array.isArray(parsed)) {
    throw new Error(`${label} must be a JSON array of rich text tokens.`);
  }
  return parsed;
}

export function registerUpdateCommand(program: Command): void {
  const subprogram = program.command('update <rem-id>');
  const validate = (val: string) => validateNotFlag(val, subprogram);

  subprogram
    .description('Update note metadata, rich text, or merge another Rem')
    .option('--title <text>', 'New title (supports [[id:<remId>]] references)', validate)
    .option('--add-aliases <aliases...>', 'Real aliases to add')
    .option('--remove-aliases <aliases...>', 'Real aliases to remove by normalized match')
    .option(
      '--highlight <color>',
      'Highlight color palette ID applied to the Rem text (e.g. 3)',
      validate
    )
    .option('--clear-highlight', 'Remove highlighting from the Rem text')
    .option('--merge-from-rem-id <id>', 'Merge this source Rem into the target Rem', validate)
    .option('--rich-text-json <json>', 'Front rich text tokens as JSON array', validate)
    .option(
      '--rich-text-file <path>',
      'Read front rich text tokens JSON from a file ("-" stdin)',
      validate
    )
    .option('--rich-text-back-json <json>', 'Back rich text tokens as JSON array', validate)
    .option(
      '--rich-text-back-file <path>',
      'Read back rich text tokens JSON from a file ("-" stdin)',
      validate
    )
    .option(
      '--front-card-hint <text>',
      'Set the hint shown when practicing the front card',
      validate
    )
    .option('--clear-front-card-hint', 'Clear the front card hint')
    .option('--back-card-hint <text>', 'Set the hint shown when practicing the back card', validate)
    .option('--clear-back-card-hint', 'Clear the back card hint')
    .action(async (remId: string, opts) => {
      const globalOpts = program.opts();
      const format: OutputFormat = globalOpts.text ? 'text' : 'json';
      const client = createCommandClient(program);

      try {
        if (opts.highlight !== undefined && opts.clearHighlight) {
          throw new Error('Provide only one of --highlight or --clear-highlight for update.');
        }
        if (opts.frontCardHint !== undefined && opts.clearFrontCardHint) {
          throw new Error(
            'Provide only one of --front-card-hint or --clear-front-card-hint for update.'
          );
        }
        if (opts.backCardHint !== undefined && opts.clearBackCardHint) {
          throw new Error(
            'Provide only one of --back-card-hint or --clear-back-card-hint for update.'
          );
        }

        const richText = await resolveRichTextTokens(
          opts.richTextJson,
          opts.richTextFile,
          '--rich-text-json',
          '--rich-text-file',
          'Front rich text tokens'
        );
        const richTextBack = await resolveRichTextTokens(
          opts.richTextBackJson,
          opts.richTextBackFile,
          '--rich-text-back-json',
          '--rich-text-back-file',
          'Back rich text tokens'
        );

        if (
          opts.title === undefined &&
          (!opts.addAliases || opts.addAliases.length === 0) &&
          (!opts.removeAliases || opts.removeAliases.length === 0) &&
          opts.highlight === undefined &&
          !opts.clearHighlight &&
          opts.mergeFromRemId === undefined &&
          richText === undefined &&
          richTextBack === undefined &&
          opts.frontCardHint === undefined &&
          !opts.clearFrontCardHint &&
          opts.backCardHint === undefined &&
          !opts.clearBackCardHint
        ) {
          throw new Error(
            'Provide --title, --add-aliases, --remove-aliases, --highlight/--clear-highlight, --merge-from-rem-id, rich text options, or card-hint options for update. Use insert-children, replace-children, or update-tags for other writes.'
          );
        }

        const payload: Record<string, unknown> = { remId };
        if (opts.title !== undefined) payload.title = opts.title;
        if (opts.addAliases?.length > 0) payload.addAliases = opts.addAliases;
        if (opts.removeAliases?.length > 0) payload.removeAliases = opts.removeAliases;
        if (opts.mergeFromRemId !== undefined) payload.mergeFromRemId = opts.mergeFromRemId;
        if (richText !== undefined) payload.richText = richText;
        if (richTextBack !== undefined) payload.richTextBack = richTextBack;
        if (opts.highlight !== undefined || opts.clearHighlight) {
          if (opts.clearHighlight) {
            payload.highlight = null;
          } else {
            payload.highlight = /^\d+$/.test(opts.highlight)
              ? Number(opts.highlight)
              : opts.highlight;
          }
        }
        if (opts.clearFrontCardHint) {
          payload.frontCardHint = null;
        } else if (opts.frontCardHint !== undefined) {
          payload.frontCardHint = opts.frontCardHint;
        }
        if (opts.clearBackCardHint) {
          payload.backCardHint = null;
        } else if (opts.backCardHint !== undefined) {
          payload.backCardHint = opts.backCardHint;
        }

        const result = await client.execute('update_note', payload);
        console.log(
          formatResult(result, format, (data) => {
            const r = data as {
              remIds?: string[];
              titles?: string[];
              frontCardHint?: string | null;
              backCardHint?: string | null;
            };
            const ids = r.remIds || [];
            const titles = r.titles || [];
            const lines =
              ids.length === 0
                ? [`Updated note ${remId} (no Rems created)`]
                : titles.map(
                    (t, i) => `Updated/Created: ${t || '(untitled)'} (ID: ${ids[i] || 'unknown'})`
                  );
            if (r.frontCardHint !== undefined) {
              lines.push(`Front hint: ${r.frontCardHint === null ? '(cleared)' : r.frontCardHint}`);
            }
            if (r.backCardHint !== undefined) {
              lines.push(`Back hint: ${r.backCardHint === null ? '(cleared)' : r.backCardHint}`);
            }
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
