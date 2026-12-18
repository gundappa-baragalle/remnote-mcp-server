import { Command } from 'commander';
import { createCommandClient } from '../client/command-client.js';
import { formatResult, formatError, type OutputFormat } from '../output/formatter.js';
import { EXIT } from '../config.js';
import { validateNotFlag } from './arg-utils.js';

function formatPlanState(data: unknown): string {
  const r = data as {
    planId?: string;
    phase?: string;
    state?: string;
    intact?: boolean;
    problems?: Array<{ id: string; issue: string }>;
    alreadyApplied?: boolean;
    alreadyRestored?: boolean;
  };
  const problems = (r.problems ?? []).map((p) => `${p.id}:${p.issue}`).join(', ');
  const flags = [
    r.alreadyApplied ? 'alreadyApplied' : undefined,
    r.alreadyRestored ? 'alreadyRestored' : undefined,
  ].filter(Boolean);
  return `Plan ${r.planId ?? '?'}: phase=${r.phase ?? '?'} state=${r.state ?? '?'} intact=${String(r.intact ?? '?')} problems=${(r.problems ?? []).length}${problems ? ` [${problems}]` : ''}${flags.length ? ` (${flags.join(', ')})` : ''}`;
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
    .option('--sibling-rem-id <id>', 'Sibling Rem ID required for before/after', validate)
    .action(async (remId: string, opts) => {
      const payload: Record<string, unknown> = {
        remId,
        newParentRemId: opts.newParentId,
      };
      if (opts.position) payload.position = opts.position;
      if (opts.siblingRemId) payload.siblingRemId = opts.siblingRemId;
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

export function registerPlanApplyCommand(program: Command): void {
  const subprogram = program.command('plan-apply <plan-id>');

  subprogram
    .description('Apply a saved plan by ID (rejects stale plans; verifies after)')
    .action(async (planId: string) => {
      await runPlanAction(program, 'plan_apply', { planId }, formatPlanState);
    });
}

export function registerPlanVerifyCommand(program: Command): void {
  const subprogram = program.command('plan-verify <plan-id>');

  subprogram.description('Verify a saved plan state (read-only)').action(async (planId: string) => {
    await runPlanAction(program, 'plan_verify', { planId }, formatPlanState);
  });
}

export function registerPlanUndoCommand(program: Command): void {
  const subprogram = program.command('plan-undo <plan-id>');

  subprogram
    .description('Undo an applied plan by ID (restores original order; refuses diverged states)')
    .action(async (planId: string) => {
      await runPlanAction(program, 'plan_undo', { planId }, formatPlanState);
    });
}
