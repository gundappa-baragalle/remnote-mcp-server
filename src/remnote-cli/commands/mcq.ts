import { Command, InvalidArgumentError } from 'commander';
import { readFile } from 'node:fs/promises';
import { createCommandClient } from '../client/command-client.js';
import { formatResult, formatError, type OutputFormat } from '../output/formatter.js';
import { EXIT } from '../config.js';
import { validateNotFlag } from './arg-utils.js';
import { CreateMultipleChoiceSchema } from '../../schemas/remnote-schemas.js';

interface McqResult {
  questionRemId: string;
  title: string;
  optionRemIds: string[];
  correctOptionId: string;
  correctOptionText: string;
  frontCardHint?: string;
}

interface BulkMcqResult {
  total: number;
  succeeded: number;
  failed: number;
  created: Array<McqResult & { index: number }>;
  failures: Array<{ index: number; question?: string; error: string }>;
}

interface BulkMcqDryRunResult {
  dryRun: true;
  total: number;
  valid: number;
  invalid: number;
  items: Array<{ index: number; question?: string; valid: boolean; error?: string }>;
}

function parseNonNegativeInt(value: string, label: string): number {
  if (!/^\d+$/.test(value)) {
    throw new InvalidArgumentError(`${label} must be a non-negative integer.`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new InvalidArgumentError(`${label} must be a safe integer.`);
  }
  return parsed;
}

function parsePositiveInt(value: string, label: string): number {
  const parsed = parseNonNegativeInt(value, label);
  if (parsed < 1) {
    throw new InvalidArgumentError(`${label} must be a positive integer.`);
  }
  return parsed;
}

function parseIndexedRationale(spec: string): { index: number; text: string } {
  const separator = spec.indexOf(':');
  if (separator < 1) {
    throw new Error(
      `Invalid --rationale "${spec}": expected "<index>:<text>" (0-based index into --option order).`
    );
  }
  const rawIndex = spec.slice(0, separator);
  if (!/^\d+$/.test(rawIndex)) {
    throw new Error(
      `Invalid --rationale "${spec}": index "${rawIndex}" must be a non-negative integer.`
    );
  }
  const text = spec.slice(separator + 1).trim();
  if (!text) {
    throw new Error(`Invalid --rationale "${spec}": rationale text must not be empty.`);
  }
  return { index: Number(rawIndex), text };
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function loadBulkItems(filePath: string): Promise<unknown[]> {
  const raw = filePath === '-' ? await readStdin() : await readFile(filePath, 'utf8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch (error) {
    throw new Error(
      `--file JSON is invalid: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error }
    );
  }
  if (!Array.isArray(parsed)) {
    throw new Error('--file JSON must be an array of multiple-choice question objects.');
  }
  return parsed;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function registerCreateMcqCommand(program: Command): void {
  const subprogram = program.command('create-mcq');
  const validate = (val: string) => validateNotFlag(val, subprogram);

  subprogram
    .description(
      'Create a native multiple-choice card atomically (or bulk-create from a --file JSON array)'
    )
    .option(
      '--question <text>',
      'Question text (supports markdown and [[id:<remId>]] references)',
      validate
    )
    .option(
      '--option <text>',
      'Option label (repeatable; at least 2 required in single mode)',
      (value: string, previous: string[]) => {
        validate(value);
        return [...previous, value];
      },
      []
    )
    .option(
      '--rationale <index:text>',
      'Extra Card Detail rationale for an option as "<0-based-index>:<text>" (repeatable)',
      (value: string, previous: string[]) => {
        validate(value);
        return [...previous, value];
      },
      []
    )
    .option('--correct-index <n>', '0-based index of the correct --option', (value: string) => {
      validate(value);
      return parseNonNegativeInt(value, '--correct-index');
    })
    .option('--correct-text <text>', 'Exact text of the correct --option', validate)
    .option('--parent-id <id>', 'Parent Rem ID (default parent for items in --file mode)', validate)
    .option(
      '--tag-ids <tagRemIds...>',
      'Exact tag Rem IDs to apply to the question Rem (slotted powerups t/cd/at attach without setting their slot value; use set-rem-features for those)'
    )
    .option('--explanation <text>', 'Extra Card Detail explanation under the question', validate)
    .option(
      '--front-card-hint <text>',
      'Hint shown as a lightbulb pill on the MC card during practice (backCardHint is unsupported)',
      validate
    )
    .option(
      '--file <path>',
      'Bulk-create sequentially from a JSON array file ("-" for stdin)',
      validate
    )
    .option(
      '--dry-run',
      'With --file, validate every item locally against the MCQ schema without creating any Rems'
    )
    .option(
      '--timeout-ms <ms>',
      'Per-call bridge wait timeout in milliseconds',
      (value: string) => {
        validate(value);
        return parsePositiveInt(value, '--timeout-ms');
      }
    )
    .action(async (opts) => {
      const globalOpts = program.opts();
      const format: OutputFormat = globalOpts.text ? 'text' : 'json';
      const client = createCommandClient(program);

      try {
        if (opts.dryRun && opts.file === undefined) {
          throw new Error('--dry-run is only supported with --file.');
        }

        if (opts.file !== undefined) {
          if (
            opts.question !== undefined ||
            (opts.option as string[]).length > 0 ||
            (opts.rationale as string[]).length > 0 ||
            opts.correctIndex !== undefined ||
            opts.correctText !== undefined ||
            (Array.isArray(opts.tagIds) && opts.tagIds.length > 0) ||
            opts.explanation !== undefined ||
            opts.frontCardHint !== undefined
          ) {
            throw new Error(
              'Do not mix --file with --question, --option, --rationale, --correct-index, --correct-text, --tag-ids, --explanation, or --front-card-hint.'
            );
          }

          const items = await loadBulkItems(opts.file as string);
          if (opts.dryRun) {
            const reportItems: BulkMcqDryRunResult['items'] = [];
            let validCount = 0;
            for (let index = 0; index < items.length; index += 1) {
              const rawItem = items[index];
              if (!isPlainObject(rawItem)) {
                reportItems.push({
                  index,
                  valid: false,
                  error: 'Item must be a JSON object with question, options, and correctOption.',
                });
                continue;
              }
              const candidate: Record<string, unknown> = { ...rawItem };
              if (candidate.parentRemId === undefined && opts.parentId !== undefined) {
                candidate.parentRemId = opts.parentId;
              }
              if (candidate.timeoutMs === undefined && opts.timeoutMs !== undefined) {
                candidate.timeoutMs = opts.timeoutMs;
              }
              const parsed = CreateMultipleChoiceSchema.safeParse(candidate);
              if (parsed.success) {
                validCount += 1;
                reportItems.push({
                  index,
                  question: parsed.data.question,
                  valid: true,
                });
              } else {
                const detail = parsed.error.issues
                  .map((issue) =>
                    issue.path.length > 0
                      ? `${issue.path.join('.')}: ${issue.message}`
                      : issue.message
                  )
                  .join('; ');
                reportItems.push({
                  index,
                  ...(typeof rawItem.question === 'string' ? { question: rawItem.question } : {}),
                  valid: false,
                  error: detail,
                });
              }
            }
            const dryRunResult: BulkMcqDryRunResult = {
              dryRun: true,
              total: items.length,
              valid: validCount,
              invalid: items.length - validCount,
              items: reportItems,
            };
            console.log(
              formatResult(dryRunResult, format, (data) => {
                const r = data as BulkMcqDryRunResult;
                const lines = [
                  `Dry run MCQ: ${r.valid}/${r.total} valid, ${r.invalid} invalid (no Rems created)`,
                ];
                for (const item of r.items) {
                  lines.push(
                    item.valid
                      ? `  [${item.index}] VALID${item.question ? ` (${item.question})` : ''}`
                      : `  [${item.index}] INVALID${item.question ? ` (${item.question})` : ''}: ${item.error}`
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
          const created: BulkMcqResult['created'] = [];
          const failures: BulkMcqResult['failures'] = [];

          for (let index = 0; index < items.length; index += 1) {
            const rawItem = items[index];
            if (!isPlainObject(rawItem)) {
              failures.push({
                index,
                error: 'Item must be a JSON object with question, options, and correctOption.',
              });
              continue;
            }
            const payload: Record<string, unknown> = { ...rawItem };
            if (payload.parentRemId === undefined && opts.parentId !== undefined) {
              payload.parentRemId = opts.parentId;
            }
            if (payload.timeoutMs === undefined && opts.timeoutMs !== undefined) {
              payload.timeoutMs = opts.timeoutMs;
            }
            try {
              const res = (await client.execute('create_multiple_choice', payload)) as McqResult;
              created.push({ index, ...res });
            } catch (error) {
              failures.push({
                index,
                ...(typeof rawItem.question === 'string' ? { question: rawItem.question } : {}),
                error: error instanceof Error ? error.message : String(error),
              });
            }
          }

          const bulkResult: BulkMcqResult = {
            total: items.length,
            succeeded: created.length,
            failed: failures.length,
            created,
            failures,
          };

          console.log(
            formatResult(bulkResult, format, (data) => {
              const r = data as BulkMcqResult;
              const lines = [`Bulk MCQ: ${r.succeeded}/${r.total} created, ${r.failed} failed`];
              for (const item of r.created) {
                lines.push(
                  `  [${item.index}] CREATED ${item.questionRemId} (${item.title}) correct=${item.correctOptionId}`
                );
              }
              for (const fail of r.failures) {
                lines.push(
                  `  [${fail.index}] FAILED${fail.question ? ` (${fail.question})` : ''}: ${fail.error}`
                );
              }
              return lines.join('\n');
            })
          );

          if (failures.length > 0) {
            process.exitCode = EXIT.ERROR;
          }
          return;
        }

        if (opts.question === undefined) {
          throw new Error('Provide --question (or use --file <path> for bulk creation).');
        }
        const rawOptions = (opts.option as string[] | undefined) ?? [];
        if (rawOptions.length < 2) {
          throw new Error('Provide at least 2 --option flags.');
        }
        if ((opts.correctIndex === undefined) === (opts.correctText === undefined)) {
          throw new Error('Provide exactly one of --correct-index or --correct-text.');
        }

        const options: Array<{ text: string; rationale?: string }> = rawOptions.map((text) => ({
          text,
        }));
        const seenRationales = new Set<number>();
        for (const spec of (opts.rationale as string[] | undefined) ?? []) {
          const { index, text } = parseIndexedRationale(spec);
          if (index >= options.length) {
            throw new Error(
              `--rationale index ${index} is out of range (expected 0..${options.length - 1}).`
            );
          }
          if (seenRationales.has(index)) {
            throw new Error(`Duplicate --rationale for option index ${index}.`);
          }
          seenRationales.add(index);
          options[index].rationale = text;
        }

        const payload: Record<string, unknown> = {
          question: opts.question,
          options,
          correctOption: opts.correctIndex !== undefined ? opts.correctIndex : opts.correctText,
        };
        if (opts.parentId !== undefined) payload.parentRemId = opts.parentId;
        if (Array.isArray(opts.tagIds) && opts.tagIds.length > 0) payload.tagRemIds = opts.tagIds;
        if (opts.explanation !== undefined) payload.explanation = opts.explanation;
        if (opts.frontCardHint !== undefined) payload.frontCardHint = opts.frontCardHint;
        if (opts.timeoutMs !== undefined) payload.timeoutMs = opts.timeoutMs;

        const result = await client.execute('create_multiple_choice', payload);
        console.log(
          formatResult(result, format, (data) => {
            const r = data as McqResult;
            return `Created MCQ: ${r.title} (${r.questionRemId}); correct=${r.correctOptionText} (${r.correctOptionId}); options=${r.optionRemIds.join(', ')}`;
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
