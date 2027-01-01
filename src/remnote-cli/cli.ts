import { Command } from 'commander';
import { createRequire } from 'node:module';
import { DEFAULT_MCP_URL } from './config.js';
import { registerCreateCommand } from './commands/create.js';
import {
  registerListChildrenCommand,
  registerReferencingRemsCommand,
  registerSearchByTagCommand,
  registerSearchCommand,
} from './commands/search.js';
import { registerGetDailyDocCommand, registerReadCommand } from './commands/read.js';
import { registerUpdateCommand } from './commands/update.js';
import {
  registerDeleteNoteCommand,
  registerInsertChildrenCommand,
  registerMoveNoteCommand,
  registerReplaceChildrenCommand,
  registerSetDocumentStatusCommand,
  registerSetPropertiesCommand,
  registerSetPropertyCommand,
  registerSetRemFeaturesCommand,
  registerUpdateTagsCommand,
} from './commands/write-actions.js';
import { registerJournalCommand } from './commands/journal.js';
import { registerStatusCommand } from './commands/status.js';
import { registerReadTableCommand } from './commands/table.js';
import { registerCreateMcqCommand } from './commands/mcq.js';
import { registerGetMediaCommand } from './commands/media.js';
import {
  registerAddSourceCommand,
  registerCreateLinkRemCommand,
  registerCreateTableCommand,
  registerCreateTableRowCommand,
  registerCreateTableRowsCommand,
  registerManagePortalCommand,
  registerQueryCardsCommand,
  registerSetFontSizeCommand,
  registerSetImageSizeCommand,
  registerSetRichTextCommand,
} from './commands/p1-actions.js';
import {
  registerPlanApplyCommand,
  registerPlanPreviewCommand,
  registerPlanReorderCommand,
  registerPlanUndoCommand,
  registerPlanVerifyCommand,
} from './commands/plan-actions.js';

const require = createRequire(import.meta.url);
const packageJson = require('../../package.json') as { version: string };

export function createProgram(version: string): Command {
  const program = new Command();

  program
    .name('remnote-cli')
    .description('CLI client for RemNote MCP Server')
    .version(version)
    .option('--json', 'JSON output (default)')
    .option('--text', 'Human-readable output')
    .option(
      '--mcp-url <url>',
      'RemNote MCP server URL',
      process.env.REMNOTE_MCP_URL || DEFAULT_MCP_URL
    )
    .option('--verbose', 'Enable verbose stderr logging');

  registerCreateCommand(program);
  registerSearchCommand(program);
  registerSearchByTagCommand(program);
  registerReferencingRemsCommand(program);
  registerListChildrenCommand(program);
  registerReadCommand(program);
  registerGetDailyDocCommand(program);
  registerGetMediaCommand(program);
  registerUpdateCommand(program);
  registerInsertChildrenCommand(program);
  registerMoveNoteCommand(program);
  registerDeleteNoteCommand(program);
  registerSetRemFeaturesCommand(program);
  registerSetDocumentStatusCommand(program);
  registerReplaceChildrenCommand(program);
  registerUpdateTagsCommand(program);
  registerSetPropertyCommand(program);
  registerSetPropertiesCommand(program);
  registerCreateTableCommand(program);
  registerCreateTableRowCommand(program);
  registerCreateTableRowsCommand(program);
  registerCreateMcqCommand(program);
  registerManagePortalCommand(program);
  registerCreateLinkRemCommand(program);
  registerQueryCardsCommand(program);
  registerSetRichTextCommand(program);
  registerSetImageSizeCommand(program);
  registerSetFontSizeCommand(program);
  registerAddSourceCommand(program);
  registerPlanPreviewCommand(program);
  registerPlanReorderCommand(program);
  registerPlanApplyCommand(program);
  registerPlanVerifyCommand(program);
  registerPlanUndoCommand(program);
  registerJournalCommand(program);
  registerStatusCommand(program);
  registerReadTableCommand(program);

  return program;
}

export function runCli(argv = process.argv): void {
  const program = createProgram(packageJson.version);
  program.parse(argv);
}
