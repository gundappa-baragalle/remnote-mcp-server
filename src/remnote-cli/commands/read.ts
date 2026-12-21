import { Command } from 'commander';
import { createCommandClient } from '../client/command-client.js';
import { formatResult, formatError, type OutputFormat } from '../output/formatter.js';
import { EXIT } from '../config.js';
import { addTimeoutOption } from './arg-utils.js';

function formatTags(tags: unknown): string {
  if (!Array.isArray(tags)) return '';
  return tags
    .map((tag) => {
      if (
        tag &&
        typeof tag === 'object' &&
        typeof (tag as Record<string, unknown>).name === 'string' &&
        typeof (tag as Record<string, unknown>).tagRemId === 'string'
      ) {
        const { name, tagRemId } = tag as { name: string; tagRemId: string };
        return `${name} [${tagRemId}]`;
      }
      return typeof tag === 'string' ? tag : '';
    })
    .filter(Boolean)
    .join(', ');
}

function formatReadResultText(data: unknown): string {
  const r = data as Record<string, unknown>;
  const lines: string[] = [];
  if (typeof r.date === 'string' && r.date.length > 0) lines.push(`Date: ${r.date}`);
  if (r.headline) {
    lines.push(`Title: ${r.headline}`);
  } else if (r.title) {
    lines.push(`Title: ${r.title}`);
  }
  if (r.remId) lines.push(`ID: ${r.remId}`);
  if (r.remType) lines.push(`Type: ${r.remType}`);
  if (r.isTable === true) lines.push('Table: true');
  if (typeof r.parentTitle === 'string' && r.parentTitle.length > 0) {
    const parentIdSuffix = typeof r.parentRemId === 'string' ? ` [${r.parentRemId}]` : '';
    lines.push(`Parent: ${r.parentTitle}${parentIdSuffix}`);
  }
  if (Array.isArray(r.ancestors) && r.ancestors.length > 0) {
    lines.push(
      `Ancestors: ${r.ancestors
        .map((ancestor) =>
          ancestor && typeof ancestor === 'object'
            ? (ancestor as Record<string, unknown>).title
            : ''
        )
        .filter(Boolean)
        .join(' <- ')}`
    );
  }
  if (Array.isArray(r.aliasDetails) && r.aliasDetails.length > 0) {
    lines.push(
      `Aliases: ${(r.aliasDetails as Array<{ aliasRemId?: string; text?: string }>)
        .map((a) => `${a.text ?? ''} [${a.aliasRemId ?? '?'}]`)
        .join(', ')}`
    );
  } else if (r.aliases && Array.isArray(r.aliases) && r.aliases.length > 0) {
    lines.push(`Aliases: ${(r.aliases as string[]).join(', ')}`);
  }
  const formattedTags = formatTags(r.tags);
  if (formattedTags) {
    lines.push(`Tags: ${formattedTags}`);
  }
  if (r.cardDirection) lines.push(`Card: ${r.cardDirection}`);
  if (typeof r.frontCardHint === 'string' && r.frontCardHint.length > 0) {
    lines.push(`Front hint: ${r.frontCardHint}`);
  }
  if (typeof r.backCardHint === 'string' && r.backCardHint.length > 0) {
    lines.push(`Back hint: ${r.backCardHint}`);
  }
  if (r.features && typeof r.features === 'object' && !Array.isArray(r.features)) {
    const f = r.features as Record<string, unknown>;
    const activeFeatures: string[] = [];
    if (f.isExtraCardDetail) activeFeatures.push('extraCardDetail');
    if (typeof f.todoStatus === 'string') activeFeatures.push(`todo=${f.todoStatus}`);
    if (typeof f.codeLanguage === 'string') activeFeatures.push(`code=${f.codeLanguage}`);
    if (f.isQuote) activeFeatures.push('quote');
    if (f.isListItem) activeFeatures.push('listItem');
    if (typeof f.templateRemId === 'string') activeFeatures.push(`template=${f.templateRemId}`);
    if (f.multipleChoice) activeFeatures.push('multipleChoice');
    if (f.isCardItem) activeFeatures.push('cardItem');
    if (activeFeatures.length > 0) {
      lines.push(`Features: ${activeFeatures.join(', ')}`);
    }
  }
  if (Array.isArray(r.media) && r.media.length > 0) {
    lines.push(`Media: ${r.media.length}`);
    for (const item of r.media) {
      if (!item || typeof item !== 'object') continue;
      const media = item as Record<string, unknown>;
      lines.push(
        `  - ${String(media.kind)} ${String(media.field)} ${String(media.mediaId)}${
          typeof media.mimeType === 'string' ? ` (${media.mimeType})` : ''
        }`
      );
    }
  }
  if (r.contentProperties) {
    const cp = r.contentProperties as Record<string, unknown>;
    lines.push(
      `Children: ${cp.childrenRendered}/${cp.childrenTotal}${cp.contentTruncated ? ' (truncated)' : ''}`
    );
  }
  if (r.content && typeof r.content === 'string' && r.content.length > 0) {
    lines.push('');
    lines.push(r.content as string);
  }
  return lines.join('\n');
}

export function registerReadCommand(program: Command): void {
  const subprogram = program
    .command('read <rem-id>')
    .description('Read a note by its Rem ID')
    .option('-d, --depth <n>', 'Depth of child hierarchy to render (default: 5)', '5')
    .option(
      '--content-mode <mode>',
      'Content rendering mode: "markdown" (default), "none", or "structured"'
    )
    .option('--view <view>', 'Output detail level: compact, standard, or full')
    .option('--ancestor-depth <n>', 'Number of parent Rems to include, direct parent first')
    .option('--child-limit <n>', 'Maximum children per level (default: 100)')
    .option('--max-content-length <n>', 'Maximum content character length (default: 100000)')
    .option('--include-media-metadata', 'Include ordered root image metadata for get-media');

  addTimeoutOption(subprogram).action(async (remId: string, opts) => {
    const globalOpts = program.opts();
    const format: OutputFormat = globalOpts.text ? 'text' : 'json';
    const client = createCommandClient(program);

    try {
      const payload: Record<string, unknown> = {
        remId,
        depth: parseInt(opts.depth, 10),
      };
      if (opts.contentMode) payload.contentMode = opts.contentMode;
      if (opts.view) payload.view = opts.view;
      if (opts.ancestorDepth) payload.ancestorDepth = parseInt(opts.ancestorDepth, 10);
      if (opts.childLimit) payload.childLimit = parseInt(opts.childLimit, 10);
      if (opts.maxContentLength) payload.maxContentLength = parseInt(opts.maxContentLength, 10);
      if (opts.includeMediaMetadata) payload.includeMediaMetadata = true;
      if (opts.timeoutMs !== undefined) payload.timeoutMs = opts.timeoutMs;

      const result = await client.execute('read_note', payload);
      console.log(formatResult(result, format, formatReadResultText));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(formatError(message, format));
      process.exit(EXIT.ERROR);
    } finally {
      await client.close();
    }
  });
}

export function registerGetDailyDocCommand(program: Command): void {
  program
    .command('get-daily-doc')
    .description(
      "Read today's daily document or a specific YYYY-MM-DD date (creates the daily doc if missing when --date is supplied)"
    )
    .option('--date <YYYY-MM-DD>', 'Calendar date to read (omit for today)')
    .option('-d, --depth <n>', 'Depth of child hierarchy to render (default: 5)', '5')
    .option(
      '--content-mode <mode>',
      'Content rendering mode: "markdown" (default), "none", or "structured"'
    )
    .option('--view <view>', 'Output detail level: compact, standard, or full')
    .option('--ancestor-depth <n>', 'Number of parent Rems to include, direct parent first')
    .option('--child-limit <n>', 'Maximum children per level (default: 100)')
    .option('--max-content-length <n>', 'Maximum content character length (default: 100000)')
    .option('--include-media-metadata', 'Include ordered root image metadata for get-media')
    .option('--timeout-ms <ms>', 'Per-call bridge wait timeout in milliseconds')
    .action(async (opts) => {
      const globalOpts = program.opts();
      const format: OutputFormat = globalOpts.text ? 'text' : 'json';
      const client = createCommandClient(program);

      try {
        const payload: Record<string, unknown> = {
          depth: parseInt(opts.depth, 10),
        };
        if (opts.date !== undefined) payload.date = opts.date;
        if (opts.contentMode) payload.contentMode = opts.contentMode;
        if (opts.view) payload.view = opts.view;
        if (opts.ancestorDepth) payload.ancestorDepth = parseInt(opts.ancestorDepth, 10);
        if (opts.childLimit) payload.childLimit = parseInt(opts.childLimit, 10);
        if (opts.maxContentLength) payload.maxContentLength = parseInt(opts.maxContentLength, 10);
        if (opts.includeMediaMetadata) payload.includeMediaMetadata = true;
        if (opts.timeoutMs !== undefined) payload.timeoutMs = parseInt(opts.timeoutMs, 10);

        const result = await client.execute('get_daily_doc', payload);
        console.log(formatResult(result, format, formatReadResultText));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(formatError(message, format));
        process.exit(EXIT.ERROR);
      } finally {
        await client.close();
      }
    });
}
