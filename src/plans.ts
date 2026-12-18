import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export type PlanBridgeCall = (
  action: string,
  payload: Record<string, unknown>,
  timeoutMs?: number
) => Promise<unknown>;

export interface PlanServiceOptions {
  plansDir?: string;
}

export interface MovePlanPreviewInput {
  remId: string;
  newParentRemId: string;
  position?: 'first' | 'last' | 'before' | 'after';
  siblingRemId?: string;
  timeoutMs?: number;
}

export type MovePosition = 'first' | 'last' | 'before' | 'after';

export type PlanPhase = 'preview' | 'applying' | 'applied' | 'restoring' | 'restored';

export type PlanState = 'original' | 'partial' | 'applied' | 'diverged';

export interface PlanProblem {
  id: string;
  issue: string;
}

export interface PlanVerifyResult {
  planId: string;
  phase: PlanPhase;
  state: PlanState;
  intact: boolean;
  problems: PlanProblem[];
  completed: number;
  total: number;
  tracked: number;
}

export interface PlanPreviewResult {
  planId: string;
  action: 'move';
  remId: string;
  title: string;
  oldParentRemId: string;
  newParentRemId: string;
  position: MovePosition;
  siblingRemId?: string;
  beforeOrders: Array<{ parentRemId: string; order: string[] }>;
  afterOrders: Array<{ parentRemId: string; order: string[] }>;
}

export interface PlanApplyResult extends PlanVerifyResult {
  alreadyApplied?: boolean;
}

export interface PlanUndoResult extends PlanVerifyResult {
  alreadyRestored?: boolean;
}

interface ParentSnapshot {
  parentRemId: string;
  order: string[];
  stamps: Record<string, string>;
}

interface MovePlanParams {
  remId: string;
  newParentRemId: string;
  position: MovePosition;
  siblingRemId?: string;
}

interface PlanHistoryEntry {
  at: string;
  phase: PlanPhase;
  note?: string;
}

interface PlanJournal {
  version: 1;
  planId: string;
  createdAt: string;
  phase: PlanPhase;
  action: 'move';
  params: MovePlanParams;
  remTitle: string;
  oldParentRemId: string;
  newParentRemId: string;
  before: ParentSnapshot[];
  after: ParentSnapshot[];
  history: PlanHistoryEntry[];
}

interface ListChildrenRow {
  remId: string;
  [key: string]: unknown;
}

const PLAN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE_LIMIT = 150;
const STAMP_QUERY_FIELDS = ['remId', 'cards', 'history', 'marks', 'tags'];
/**
 * Fields in list_children rows that describe position/hierarchy instead of
 * the Rem's own content/marks/learning data. A move changes them legitimately
 * (parent context for cross-parent moves, `_sourceIndex` for sibling order).
 */
const VOLATILE_LIST_ROW_FIELDS = [
  '_sourceIndex',
  'parentRemId',
  'parentTitle',
  'ancestors',
  'ancestorsTruncated',
];

function sha256(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function defaultPlansDir(): string {
  return process.env.REMNOTE_PLANS_DIR?.trim() || join(homedir(), '.remnote-mcp-server', 'plans');
}

function writePlanFile(plansDir: string, plan: PlanJournal): void {
  mkdirSync(plansDir, { recursive: true, mode: 0o700 });
  const filePath = join(plansDir, `${plan.planId}.json`);
  const tempPath = `${filePath}.${randomUUID()}.tmp`;
  writeFileSync(tempPath, JSON.stringify(plan, null, 2), { mode: 0o600, flag: 'wx' });
  renameSync(tempPath, filePath);
}

function readPlanFile(plansDir: string, planId: string): PlanJournal {
  if (!PLAN_ID_PATTERN.test(planId)) {
    throw new Error('Invalid plan ID. Use the planId returned by remnote_plan_preview.');
  }
  const filePath = join(plansDir, `${planId}.json`);
  if (!existsSync(filePath)) {
    throw new Error('Plan receipt is missing or unreadable. Check the plan ID.');
  }
  let parsed: PlanJournal;
  try {
    parsed = JSON.parse(readFileSync(filePath, 'utf8')) as PlanJournal;
  } catch {
    throw new Error('Plan receipt is missing or unreadable. Check the plan ID.');
  }
  if (parsed.planId !== planId) {
    throw new Error('Plan receipt does not match the requested plan ID.');
  }
  return parsed;
}

function sameOrder(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function sameSnapshots(current: Map<string, ParentSnapshot>, expected: ParentSnapshot[]): boolean {
  for (const expectedParent of expected) {
    const actual = current.get(expectedParent.parentRemId);
    if (!actual || !sameOrder(actual.order, expectedParent.order)) {
      return false;
    }
  }
  return true;
}

function expectedStampMap(plan: PlanJournal): Map<string, string> {
  const stamps = new Map<string, string>();
  for (const snapshot of [...plan.before, ...plan.after]) {
    for (const [id, stamp] of Object.entries(snapshot.stamps)) {
      if (!stamps.has(id)) {
        stamps.set(id, stamp);
      }
    }
  }
  return stamps;
}

function computeAfterSnapshots(
  before: ParentSnapshot[],
  oldParentRemId: string,
  params: MovePlanParams
): ParentSnapshot[] {
  const source = before.find((snapshot) => snapshot.parentRemId === oldParentRemId);
  const dest = before.find((snapshot) => snapshot.parentRemId === params.newParentRemId);
  if (!source || !dest) {
    throw new Error('Cannot compute target order: parent snapshot is missing.');
  }
  const sourceIndex = source.order.indexOf(params.remId);
  if (sourceIndex < 0) {
    throw new Error(
      `Cannot compute target order: ${params.remId} is not a child of ${oldParentRemId}.`
    );
  }
  const sameParent = oldParentRemId === params.newParentRemId;
  const baseDestOrder = sameParent
    ? source.order.filter((id) => id !== params.remId)
    : [...dest.order];

  let targetIndex: number;
  if (params.position === 'first') {
    targetIndex = 0;
  } else if (params.position === 'last') {
    targetIndex = baseDestOrder.length;
  } else {
    if (!params.siblingRemId) {
      throw new Error(`siblingRemId is required when position is ${params.position}`);
    }
    const siblingIndex = baseDestOrder.indexOf(params.siblingRemId);
    if (siblingIndex < 0) {
      throw new Error(
        `Sibling note not found under parent ${params.newParentRemId}: ${params.siblingRemId}`
      );
    }
    targetIndex = params.position === 'before' ? siblingIndex : siblingIndex + 1;
  }

  if (sameParent) {
    const newOrder = [...baseDestOrder];
    newOrder.splice(targetIndex, 0, params.remId);
    return before.map((snapshot) =>
      snapshot.parentRemId === oldParentRemId ? { ...snapshot, order: newOrder } : snapshot
    );
  }

  const destOrder = [...baseDestOrder];
  destOrder.splice(targetIndex, 0, params.remId);
  const movedStamp = source.stamps[params.remId];
  if (movedStamp === undefined) {
    throw new Error(`Cannot compute target order: no snapshot stamp for ${params.remId}.`);
  }
  return before.map((snapshot) => {
    if (snapshot.parentRemId === oldParentRemId) {
      const stamps = { ...snapshot.stamps };
      delete stamps[params.remId];
      return {
        parentRemId: snapshot.parentRemId,
        order: snapshot.order.filter((id) => id !== params.remId),
        stamps,
      };
    }
    if (snapshot.parentRemId === params.newParentRemId) {
      return {
        parentRemId: snapshot.parentRemId,
        order: destOrder,
        stamps: { ...snapshot.stamps, [params.remId]: movedStamp },
      };
    }
    return snapshot;
  });
}

export function createPlanService(
  call: PlanBridgeCall,
  options: PlanServiceOptions = {}
): {
  preview: (input: MovePlanPreviewInput) => Promise<PlanPreviewResult>;
  apply: (planId: string, timeoutMs?: number) => Promise<PlanApplyResult>;
  verify: (planId: string, timeoutMs?: number) => Promise<PlanVerifyResult>;
  undo: (planId: string, timeoutMs?: number) => Promise<PlanUndoResult>;
} {
  const plansDir = options.plansDir ?? defaultPlansDir();

  async function captureParentSnapshot(
    parentRemId: string,
    timeoutMs?: number
  ): Promise<ParentSnapshot> {
    const rows: ListChildrenRow[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 50; page++) {
      const response = (await call(
        'list_children',
        { parentRemId, limit: PAGE_LIMIT, view: 'full', ...(cursor ? { cursor } : {}) },
        timeoutMs
      )) as { children?: ListChildrenRow[]; hasMore?: boolean; nextCursor?: string };
      rows.push(...(Array.isArray(response.children) ? response.children : []));
      if (!response.hasMore || !response.nextCursor) break;
      cursor = response.nextCursor;
    }

    const queryRows = new Map<string, unknown>();
    let queryCursor: string | undefined;
    for (let page = 0; page < 50; page++) {
      const response = (await call(
        'query_cards',
        {
          rootRemId: parentRemId,
          scope: 'children',
          fields: STAMP_QUERY_FIELDS,
          limit: PAGE_LIMIT,
          ...(queryCursor ? { cursor: queryCursor } : {}),
        },
        timeoutMs
      )) as { results?: Array<{ remId: string }>; hasMore?: boolean; nextCursor?: string };
      for (const row of response.results ?? []) {
        queryRows.set(row.remId, row);
      }
      if (!response.hasMore || !response.nextCursor) break;
      queryCursor = response.nextCursor;
    }

    const order: string[] = [];
    const stamps: Record<string, string> = {};
    for (const row of rows) {
      if (!row || typeof row.remId !== 'string') continue;
      order.push(row.remId);
      // Stamps must only cover content/marks/learning data, never list
      // position or parent-hierarchy context (which a move changes).
      const stableRow: Record<string, unknown> = { ...row };
      for (const field of VOLATILE_LIST_ROW_FIELDS) {
        delete stableRow[field];
      }
      stamps[row.remId] = sha256({ list: stableRow, query: queryRows.get(row.remId) ?? null });
    }
    return { parentRemId, order, stamps };
  }

  async function captureCurrent(
    plan: PlanJournal,
    timeoutMs?: number
  ): Promise<Map<string, ParentSnapshot>> {
    const current = new Map<string, ParentSnapshot>();
    for (const snapshot of plan.before) {
      current.set(
        snapshot.parentRemId,
        await captureParentSnapshot(snapshot.parentRemId, timeoutMs)
      );
    }
    return current;
  }

  function verifyCurrent(
    plan: PlanJournal,
    current: Map<string, ParentSnapshot>
  ): PlanVerifyResult {
    const problems: PlanProblem[] = [];
    const expectedStamps = expectedStampMap(plan);
    const seenIds = new Set<string>();
    for (const snapshot of current.values()) {
      for (const id of snapshot.order) {
        seenIds.add(id);
        const expected = expectedStamps.get(id);
        if (expected === undefined) {
          problems.push({ id, issue: 'unexpected' });
        } else if (snapshot.stamps[id] !== expected) {
          problems.push({ id, issue: 'content/marks/learning changed' });
        }
      }
    }
    for (const id of expectedStamps.keys()) {
      if (!seenIds.has(id)) {
        problems.push({ id, issue: 'missing' });
      }
    }
    const intact = problems.length === 0;

    let state: PlanState;
    if (sameSnapshots(current, plan.before)) {
      state = 'original';
    } else if (sameSnapshots(current, plan.after)) {
      state = 'applied';
    } else {
      const newParent = current.get(plan.newParentRemId);
      const oldParent = current.get(plan.oldParentRemId);
      if (
        newParent?.order.includes(plan.params.remId) &&
        (plan.oldParentRemId === plan.newParentRemId ||
          !oldParent?.order.includes(plan.params.remId))
      ) {
        state = 'partial';
      } else {
        state = 'diverged';
      }
    }

    const completed = state === 'applied' ? 1 : 0;
    return {
      planId: plan.planId,
      phase: plan.phase,
      state,
      intact,
      problems,
      completed,
      total: 1,
      tracked: expectedStamps.size,
    };
  }

  async function preview(input: MovePlanPreviewInput): Promise<PlanPreviewResult> {
    const position = input.position ?? 'last';
    if (!['first', 'last', 'before', 'after'].includes(position)) {
      throw new Error('position must be one of first, last, before, after');
    }
    if ((position === 'before' || position === 'after') && !input.siblingRemId) {
      throw new Error(`siblingRemId is required when position is ${position}`);
    }
    if ((position === 'first' || position === 'last') && input.siblingRemId) {
      throw new Error(`siblingRemId must not be provided when position is ${position}`);
    }
    const dryRunResult = (await call(
      'move_note',
      {
        remId: input.remId,
        newParentRemId: input.newParentRemId,
        position,
        ...(input.siblingRemId ? { siblingRemId: input.siblingRemId } : {}),
        dryRun: true,
      },
      input.timeoutMs
    )) as {
      title?: string;
      oldParentRemId?: string;
      newParentRemId?: string;
      position?: MovePosition;
    };
    const oldParentRemId = dryRunResult.oldParentRemId;
    const newParentRemId = dryRunResult.newParentRemId ?? input.newParentRemId;
    if (!oldParentRemId) {
      throw new Error(
        'Plan preview requires the Rem to have a parent Rem (top-level moves are not supported by the plan journal).'
      );
    }

    const parentIds = [...new Set([oldParentRemId, newParentRemId])];
    const before: ParentSnapshot[] = [];
    for (const parentId of parentIds) {
      before.push(await captureParentSnapshot(parentId, input.timeoutMs));
    }
    const params: MovePlanParams = {
      remId: input.remId,
      newParentRemId,
      position,
      ...(input.siblingRemId ? { siblingRemId: input.siblingRemId } : {}),
    };
    const after = computeAfterSnapshots(before, oldParentRemId, params);
    const plan: PlanJournal = {
      version: 1,
      planId: randomUUID(),
      createdAt: new Date().toISOString(),
      phase: 'preview',
      action: 'move',
      params,
      remTitle: dryRunResult.title ?? '',
      oldParentRemId,
      newParentRemId,
      before,
      after,
      history: [{ at: new Date().toISOString(), phase: 'preview' }],
    };
    writePlanFile(plansDir, plan);
    return {
      planId: plan.planId,
      action: 'move',
      remId: input.remId,
      title: plan.remTitle,
      oldParentRemId,
      newParentRemId,
      position,
      ...(params.siblingRemId ? { siblingRemId: params.siblingRemId } : {}),
      beforeOrders: before.map((snapshot) => ({
        parentRemId: snapshot.parentRemId,
        order: snapshot.order,
      })),
      afterOrders: after.map((snapshot) => ({
        parentRemId: snapshot.parentRemId,
        order: snapshot.order,
      })),
    };
  }

  async function apply(planId: string, timeoutMs?: number): Promise<PlanApplyResult> {
    const plan = readPlanFile(plansDir, planId);
    if (plan.phase === 'applied') {
      const result = verifyCurrent(plan, await captureCurrent(plan, timeoutMs));
      if (result.state !== 'applied' || !result.intact) {
        throw new Error(
          'An applied plan has since changed. Run verify before any further changes.'
        );
      }
      return { ...result, alreadyApplied: true };
    }
    if (plan.phase !== 'preview') {
      throw new Error('Consumed plan. Verify or undo it; do not retry the change.');
    }
    const current = verifyCurrent(plan, await captureCurrent(plan, timeoutMs));
    if (current.state !== 'original' || !current.intact) {
      throw new Error('Stale preview: RemNote state changed since preview. Preview again.');
    }
    plan.phase = 'applying';
    plan.history.push({ at: new Date().toISOString(), phase: 'applying' });
    writePlanFile(plansDir, plan);
    try {
      await call(
        'move_note',
        {
          remId: plan.params.remId,
          newParentRemId: plan.params.newParentRemId,
          position: plan.params.position,
          ...(plan.params.siblingRemId ? { siblingRemId: plan.params.siblingRemId } : {}),
          dryRun: false,
          expectedOldParentRemId: plan.oldParentRemId,
        },
        timeoutMs
      );
      const verified = verifyCurrent(plan, await captureCurrent(plan, timeoutMs));
      if (verified.state !== 'applied' || !verified.intact) {
        throw new Error(
          `Post-write verification failed (state=${verified.state}, intact=${verified.intact}).`
        );
      }
      plan.phase = 'applied';
      plan.history.push({ at: new Date().toISOString(), phase: 'applied' });
      writePlanFile(plansDir, plan);
      return { ...verified, phase: plan.phase };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      plan.history.push({ at: new Date().toISOString(), phase: 'applying', note: message });
      writePlanFile(plansDir, plan);
      throw new Error(`Stopped. Verify plan ${planId} before any further changes. ${message}`, {
        cause: error,
      });
    }
  }

  async function verify(planId: string, timeoutMs?: number): Promise<PlanVerifyResult> {
    const plan = readPlanFile(plansDir, planId);
    const result = verifyCurrent(plan, await captureCurrent(plan, timeoutMs));
    return { ...result, phase: plan.phase };
  }

  async function undo(planId: string, timeoutMs?: number): Promise<PlanUndoResult> {
    const plan = readPlanFile(plansDir, planId);
    if (plan.phase === 'preview') {
      throw new Error('Nothing has been applied.');
    }
    const current = verifyCurrent(plan, await captureCurrent(plan, timeoutMs));
    if (current.state === 'original') {
      if (plan.phase !== 'restored') {
        plan.phase = 'restored';
        plan.history.push({
          at: new Date().toISOString(),
          phase: 'restored',
          note: 'already original',
        });
        writePlanFile(plansDir, plan);
      }
      return { ...current, phase: plan.phase, alreadyRestored: true };
    }
    if (current.state !== 'applied' || !current.intact) {
      throw new Error(
        'Unexpected changes. No automatic restore. Inspect with remnote_plan_verify.'
      );
    }

    const source = plan.before.find((snapshot) => snapshot.parentRemId === plan.oldParentRemId);
    if (!source) {
      throw new Error('Plan receipt is incomplete (missing source parent snapshot).');
    }
    const originalIndex = source.order.indexOf(plan.params.remId);
    if (originalIndex < 0) {
      throw new Error('Plan receipt is incomplete (moving Rem missing from source order).');
    }
    const position: MovePosition = originalIndex === 0 ? 'first' : 'after';
    const siblingRemId = originalIndex === 0 ? undefined : source.order[originalIndex - 1];

    plan.phase = 'restoring';
    plan.history.push({ at: new Date().toISOString(), phase: 'restoring' });
    writePlanFile(plansDir, plan);
    try {
      await call(
        'move_note',
        {
          remId: plan.params.remId,
          newParentRemId: plan.oldParentRemId,
          position,
          ...(siblingRemId ? { siblingRemId } : {}),
          dryRun: false,
          expectedOldParentRemId: plan.newParentRemId,
        },
        timeoutMs
      );
      const restored = verifyCurrent(plan, await captureCurrent(plan, timeoutMs));
      if (restored.state !== 'original' || !restored.intact) {
        throw new Error(
          `Restore verification failed (state=${restored.state}, intact=${restored.intact}).`
        );
      }
      plan.phase = 'restored';
      plan.history.push({ at: new Date().toISOString(), phase: 'restored' });
      writePlanFile(plansDir, plan);
      return { ...restored, phase: plan.phase, alreadyRestored: false };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      plan.history.push({ at: new Date().toISOString(), phase: 'restoring', note: message });
      writePlanFile(plansDir, plan);
      throw new Error(`Stopped. Verify plan ${planId} before any further changes. ${message}`, {
        cause: error,
      });
    }
  }

  return { preview, apply, verify, undo };
}
