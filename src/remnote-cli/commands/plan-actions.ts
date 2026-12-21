import { Command } from 'commander';
import { createCommandClient } from '../client/command-client.js';
import { formatResult, formatError, type OutputFormat } from '../output/formatter.js';
import { EXIT } from '../config.js';
import { addTimeoutOption, validateNotFlag } from './arg-utils.js';

function formatPlanState(data: unknown): string {
  const r = data as {
    planId?: string;
    phase?: string;
    state?: string;
    intact?: boolean;
    problems?: Array<{ id: string; issue: string }>;
    alreadyApplied?: boolean;
    alreadyRestored?: boolean;
    completed?: number;
    total?: number;
  };
  const problems = (r.problems ?? []).map((p) => `${p.id}:${p.issue}`).join(', ');
  const flags = [
    r.alreadyApplied ? 'alreadyApplied' : undefined,
    r.alreadyRestored ? 'alreadyRestored' : undefined,
  ].filter(Boolean);
  const progress =
    typeof r.completed === 'number' && typeof r.total === 'number'
      ? ` steps=${r.completed}/${r.total}`
      : '';
  return `Plan ${r.planId ?? '?'}: phase=${r.phase ?? '?'} state=${r.state ?? '?'} intact=${String(r.intact ?? '?')}${progress} problems=${(r.problems ?? []).length}${problems ? ` [${problems}]` : ''}${flags.length ? ` (${flags.join(', ')})` : ''}`;
}

async function runPlanAction(
  program: Command,
  action: string,
  payload: Record<string, unknown>,
  textFormatter: (data: unknown) => string
): Promise<void> {
  const globalOpts = program.opts();
  const format: OutputFormat = globalOpts.text ? 'text' : 'json';
  const client = createCommandClient(program);
  try {
    const result = await client.execute(action, payload);
    console.log(formatResult(result, format, textFormatter));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(formatError(message, format));
    process.exit(EXIT.ERROR);
  } finally {
    await client.close();
  }
}

export function registerPlanPreviewCommand(program: Command): void {
  const subprogram = program.command('plan-preview <rem-id>');
  const validate = (val: string) => validateNotFlag(val, subprogram);

  subprogram
    .description('Preview a reversible move plan and save a local plan receipt (no RemNote writes)')
    .requiredOption('--new-parent-id <id>', 'Destination parent Rem ID', validate)
    .option('--position <position>', 'Placement: first, last, before, or after', validate)
    .option('--sibling-rem-id <id>', 'Sibling Rem ID required for before/after', validate);

  addTimeoutOption(subprogram).action(async (remId: string, opts) => {
    const payload: Record<string, unknown> = {
      remId,
      newParentRemId: opts.newParentId,
    };
    if (opts.position) payload.position = opts.position;
    if (opts.siblingRemId) payload.siblingRemId = opts.siblingRemId;
    if (opts.timeoutMs !== undefined) payload.timeoutMs = opts.timeoutMs;
    await runPlanAction(program, 'plan_preview', payload, (data) => {
      const r = data as {
        planId?: string;
        title?: string;
        remId?: string;
        oldParentRemId?: string;
        newParentRemId?: string;
        beforeOrders?: Array<{ parentRemId: string; order: string[] }>;
        afterOrders?: Array<{ parentRemId: string; order: string[] }>;
      };
      const order = (groups?: Array<{ parentRemId: string; order: string[] }>) =>
        (groups ?? []).map((g) => `${g.parentRemId}=[${g.order.join(', ')}]`).join(' ');
      return `Plan ${r.planId ?? '?'}: move ${r.title ?? r.remId ?? remId} (${r.remId ?? remId}) ${r.oldParentRemId ?? '?'} -> ${r.newParentRemId ?? opts.newParentId}\nbefore: ${order(r.beforeOrders)}\nafter: ${order(r.afterOrders)}`;
    });
  });
}

function parseIdListOption(value: string, flag: string): string[] {
  const ids = value
    .split(/[\s,]+/)
    .map((id) => id.trim())
    .filter(Boolean);
  if (ids.length === 0) {
    throw new Error(`${flag} must contain at least one Rem ID.`);
  }
  return ids;
}

export function registerPlanReorderCommand(program: Command): void {
  const subprogram = program.command('plan-reorder <parent-id>');
  const validate = (val: string) => validateNotFlag(val, subprogram);

  subprogram
    .description(
      'Preview a reversible sibling reorder/sort and save a local plan receipt (no RemNote writes)'
    )
    .option(
      '--order <ids>',
      'Explicit target order for selected children (comma-separated)',
      validate
    )
    .option('--sort-by <key>', 'Sort key: title, extraCardDetail, or property', validate)
    .option('--direction <direction>', 'Sort direction: asc or desc (default: asc)', validate)
    .option('--property-rem-id <id>', 'Property Rem ID required for --sort-by property', validate)
    .option(
      '--subset-ids <ids>',
      'Subset of direct children to reorder/sort in their existing slots (comma-separated)',
      validate
    );

  addTimeoutOption(subprogram).action(async (parentId: string, opts) => {
    try {
      const hasOrder = opts.order !== undefined;
      const hasSort = opts.sortBy !== undefined;
      if (hasOrder === hasSort) {
        throw new Error('Provide exactly one of --order or --sort-by for plan-reorder.');
      }
      if (hasOrder && (opts.direction !== undefined || opts.propertyRemId !== undefined)) {
        throw new Error(
          '--direction and --property-rem-id are only valid with --sort-by for plan-reorder.'
        );
      }
      if (hasSort && opts.sortBy === 'property' && !opts.propertyRemId) {
        throw new Error('--property-rem-id is required when --sort-by is property.');
      }
      if (hasSort && opts.sortBy !== 'property' && opts.propertyRemId !== undefined) {
        throw new Error('--property-rem-id is only valid when --sort-by is property.');
      }
      const payload: Record<string, unknown> = {
        action: 'reorder',
        parentRemId: parentId,
      };
      if (opts.order !== undefined) {
        payload.order = parseIdListOption(opts.order, '--order');
      } else {
        const sort: Record<string, unknown> = { by: opts.sortBy };
        if (opts.direction !== undefined) sort.direction = opts.direction;
        if (opts.propertyRemId !== undefined) sort.propertyRemId = opts.propertyRemId;
        payload.sort = sort;
      }
      if (opts.subsetIds !== undefined) {
        payload.subsetRemIds = parseIdListOption(opts.subsetIds, '--subset-ids');
      }
      if (opts.timeoutMs !== undefined) payload.timeoutMs = opts.timeoutMs;
      await runPlanAction(program, 'plan_preview', payload, (data) => {
        const r = data as {
          planId?: string;
          parentRemId?: string;
          beforeOrders?: Array<{ parentRemId: string; order: string[] }>;
          afterOrders?: Array<{ parentRemId: string; order: string[] }>;
          moves?: Array<{ remId: string; position: string; siblingRemId?: string }>;
        };
        const order = (groups?: Array<{ parentRemId: string; order: string[] }>) =>
          (groups ?? []).map((g) => `${g.parentRemId}=[${g.order.join(', ')}]`).join(' ');
        return `Plan ${r.planId ?? '?'}: reorder ${r.parentRemId ?? parentId}\nbefore: ${order(r.beforeOrders)}\nafter: ${order(r.afterOrders)}\nmoves: ${(r.moves ?? []).length}`;
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const globalOpts = program.opts();
      const format: OutputFormat = globalOpts.text ? 'text' : 'json';
      console.error(formatError(message, format));
      process.exit(EXIT.ERROR);
    }
  });
}

export function registerPlanApplyCommand(program: Command): void {
  const subprogram = program
    .command('plan-apply <plan-id>')
    .description('Apply a saved plan by ID (rejects stale plans; verifies after)');

  addTimeoutOption(subprogram).action(async (planId: string, opts) => {
    const payload: Record<string, unknown> = { planId };
    if (opts.timeoutMs !== undefined) payload.timeoutMs = opts.timeoutMs;
    await runPlanAction(program, 'plan_apply', payload, formatPlanState);
  });
}

export function registerPlanVerifyCommand(program: Command): void {
  const subprogram = program
    .command('plan-verify <plan-id>')
    .description('Verify a saved plan state (read-only)');

  addTimeoutOption(subprogram).action(async (planId: string, opts) => {
    const payload: Record<string, unknown> = { planId };
    if (opts.timeoutMs !== undefined) payload.timeoutMs = opts.timeoutMs;
    await runPlanAction(program, 'plan_verify', payload, formatPlanState);
  });
}

export function registerPlanUndoCommand(program: Command): void {
  const subprogram = program
    .command('plan-undo <plan-id>')
    .description('Undo an applied plan by ID (restores original order; refuses diverged states)');

  addTimeoutOption(subprogram).action(async (planId: string, opts) => {
    const payload: Record<string, unknown> = { planId };
    if (opts.timeoutMs !== undefined) payload.timeoutMs = opts.timeoutMs;
    await runPlanAction(program, 'plan_undo', payload, formatPlanState);
  });
}
