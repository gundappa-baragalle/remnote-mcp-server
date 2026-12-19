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
  action?: 'move';
  remId: string;
  newParentRemId: string;
  position?: 'first' | 'last' | 'before' | 'after';
  siblingRemId?: string;
  timeoutMs?: number;
}

export type PlanSortBy = 'title' | 'extraCardDetail' | 'property';
export type PlanSortDirection = 'asc' | 'desc';

export interface PlanSortSpec {
  by: PlanSortBy;
  direction?: PlanSortDirection;
  propertyRemId?: string;
}

export interface ReorderPlanPreviewInput {
  action: 'reorder';
  parentRemId: string;
  order?: string[];
  sort?: PlanSortSpec;
  subsetRemIds?: string[];
  timeoutMs?: number;
}

export type PlanPreviewInput = MovePlanPreviewInput | ReorderPlanPreviewInput;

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

export interface PlanOrderSnapshot {
  parentRemId: string;
  order: string[];
}

export interface PlanMoveStep {
  remId: string;
  newParentRemId: string;
  position: MovePosition;
  siblingRemId?: string;
}

export interface MovePlanPreviewResult {
  planId: string;
  action: 'move';
  remId: string;
  title: string;
  oldParentRemId: string;
  newParentRemId: string;
  position: MovePosition;
  siblingRemId?: string;
  beforeOrders: PlanOrderSnapshot[];
  afterOrders: PlanOrderSnapshot[];
  moves: PlanMoveStep[];
}

export interface ReorderPlanPreviewResult {
  planId: string;
  action: 'reorder';
  parentRemId: string;
  subsetRemIds?: string[];
  sort?: PlanSortSpec;
  beforeOrders: PlanOrderSnapshot[];
  afterOrders: PlanOrderSnapshot[];
  moves: PlanMoveStep[];
}

export type PlanPreviewResult = MovePlanPreviewResult | ReorderPlanPreviewResult;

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

interface ReorderPlanParams {
  parentRemId: string;
  subsetRemIds?: string[];
  order?: string[];
  sort?: PlanSortSpec;
}

interface PlanHistoryEntry {
  at: string;
  phase: PlanPhase;
  note?: string;
}

interface PlanJournalBase {
  version: 1;
  planId: string;
  createdAt: string;
  phase: PlanPhase;
  before: ParentSnapshot[];
  after: ParentSnapshot[];
  history: PlanHistoryEntry[];
}

interface MovePlanJournal extends PlanJournalBase {
  action: 'move';
  params: MovePlanParams;
  remTitle: string;
  oldParentRemId: string;
  newParentRemId: string;
}

interface ReorderPlanJournal extends PlanJournalBase {
  action: 'reorder';
  params: ReorderPlanParams;
  parentRemId: string;
}

type PlanJournal = MovePlanJournal | ReorderPlanJournal;

interface ListChildrenRow {
  remId: string;
  title?: unknown;
  [key: string]: unknown;
}

interface CapturedParent {
  snapshot: ParentSnapshot;
  rowsById: Map<string, ListChildrenRow>;
  queryById: Map<string, unknown>;
}

interface NormalizedSortSpec {
  by: PlanSortBy;
  direction: PlanSortDirection;
  propertyRemId?: string;
}

const PLAN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE_LIMIT = 150;
const STAMP_QUERY_FIELDS = ['remId', 'cards', 'history', 'marks', 'tags'];
const SORT_BY_VALUES: readonly PlanSortBy[] = ['title', 'extraCardDetail', 'property'];
const SORT_DIRECTION_VALUES: readonly PlanSortDirection[] = ['asc', 'desc'];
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

/**
 * Compute a sequence of single-Rem same-parent moves that transforms
 * currentOrder into targetOrder. Each step places the next wanted target
 * element before the element currently occupying that slot, which keeps the
 * sequence deterministic and works with the bridge's same-parent move
 * placement semantics.
 */
function computeMoveSteps(
  currentOrder: string[],
  targetOrder: string[],
  parentRemId: string
): { steps: PlanMoveStep[]; orders: string[][] } {
  if (currentOrder.length !== targetOrder.length) {
    throw new Error('Target order must contain the same children as the current order.');
  }
  const currentSet = new Set(currentOrder);
  if (currentSet.size !== currentOrder.length || targetOrder.some((id) => !currentSet.has(id))) {
    throw new Error('Target order must contain the same children as the current order.');
  }
  if (new Set(targetOrder).size !== targetOrder.length) {
    throw new Error('Target order must not contain duplicate Rem IDs.');
  }
  const working = [...currentOrder];
  const steps: PlanMoveStep[] = [];
  const orders: string[][] = [[...working]];
  for (let index = 0; index < targetOrder.length; index++) {
    if (working[index] === targetOrder[index]) continue;
    const wanted = targetOrder[index];
    const fromIndex = working.indexOf(wanted);
    const sibling = working[index];
    if (fromIndex < 0 || sibling === undefined || sibling === wanted) {
      throw new Error('Cannot compute move sequence for reorder plan.');
    }
    working.splice(fromIndex, 1);
    const siblingIndex = working.indexOf(sibling);
    working.splice(siblingIndex, 0, wanted);
    if (working[index] !== wanted) {
      throw new Error('Cannot compute move sequence for reorder plan.');
    }
    steps.push({
      remId: wanted,
      newParentRemId: parentRemId,
      position: 'before',
      siblingRemId: sibling,
    });
    orders.push([...working]);
  }
  if (!sameOrder(working, targetOrder)) {
    throw new Error('Cannot compute move sequence for reorder plan.');
  }
  return { steps, orders };
}

function reorderSteps(plan: ReorderPlanJournal): { steps: PlanMoveStep[]; orders: string[][] } {
  const before = plan.before[0];
  const after = plan.after[0];
  if (!before || !after) {
    throw new Error('Plan receipt is incomplete (missing parent snapshot).');
  }
  return computeMoveSteps(before.order, after.order, plan.parentRemId);
}

function normalizeTextForSort(value: string): string {
  return value.trim();
}

function compareSortText(a: string, b: string): number {
  return normalizeTextForSort(a).localeCompare(normalizeTextForSort(b), undefined, {
    sensitivity: 'base',
    numeric: true,
  });
}

function isExtraCardDetailRow(row: unknown): boolean {
  if (!row || typeof row !== 'object') return false;
  const marks = (row as { marks?: unknown }).marks;
  if (!marks || typeof marks !== 'object') return false;
  const record = marks as Record<string, unknown>;
  return record.extraCardDetail === true || record.legacyExtraCardDetail === true;
}

function validateIdList(value: unknown, fieldName: string, minLength: number): string[] {
  if (!Array.isArray(value) || value.length < minLength) {
    throw new Error(`${fieldName} must list at least ${minLength} child Rem IDs.`);
  }
  const list = value.map((item, index) => {
    if (typeof item !== 'string' || !item.trim()) {
      throw new Error(`${fieldName}[${index}] must be a non-empty Rem ID.`);
    }
    return item.trim();
  });
  if (new Set(list).size !== list.length) {
    throw new Error(`${fieldName} must not contain duplicates.`);
  }
  return list;
}

export function createPlanService(
  call: PlanBridgeCall,
  options: PlanServiceOptions = {}
): {
  preview: (input: PlanPreviewInput) => Promise<PlanPreviewResult>;
  apply: (planId: string, timeoutMs?: number) => Promise<PlanApplyResult>;
  verify: (planId: string, timeoutMs?: number) => Promise<PlanVerifyResult>;
  undo: (planId: string, timeoutMs?: number) => Promise<PlanUndoResult>;
} {
  const plansDir = options.plansDir ?? defaultPlansDir();

  async function captureParentState(
    parentRemId: string,
    timeoutMs?: number
  ): Promise<CapturedParent> {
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
        queryCursor
          ? { cursor: queryCursor, limit: PAGE_LIMIT }
          : {
              rootRemId: parentRemId,
              scope: 'children',
              fields: STAMP_QUERY_FIELDS,
              limit: PAGE_LIMIT,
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
    const rowsById = new Map<string, ListChildrenRow>();
    for (const row of rows) {
      if (!row || typeof row.remId !== 'string') continue;
      order.push(row.remId);
      rowsById.set(row.remId, row);
      // Stamps must only cover content/marks/learning data, never list
      // position or parent-hierarchy context (which a move changes).
      const stableRow: Record<string, unknown> = { ...row };
      for (const field of VOLATILE_LIST_ROW_FIELDS) {
        delete stableRow[field];
      }
      stamps[row.remId] = sha256({ list: stableRow, query: queryRows.get(row.remId) ?? null });
    }
    return {
      snapshot: { parentRemId, order, stamps },
      rowsById,
      queryById: queryRows,
    };
  }

  async function captureParentSnapshot(
    parentRemId: string,
    timeoutMs?: number
  ): Promise<ParentSnapshot> {
    return (await captureParentState(parentRemId, timeoutMs)).snapshot;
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

    if (plan.action === 'reorder') {
      const { steps, orders } = reorderSteps(plan);
      const total = steps.length;
      const beforeOrder = plan.before[0]?.order ?? [];
      const afterOrder = plan.after[0]?.order ?? [];
      const snapshot = current.get(plan.parentRemId);
      const order = snapshot?.order ?? [];
      let state: PlanState;
      let completed = 0;
      if (sameOrder(order, beforeOrder)) {
        state = 'original';
      } else if (sameOrder(order, afterOrder)) {
        state = 'applied';
        completed = total;
      } else {
        let intermediate = -1;
        for (let index = 1; index < total; index++) {
          if (sameOrder(order, orders[index])) {
            intermediate = index;
            break;
          }
        }
        if (intermediate > 0) {
          state = 'partial';
          completed = intermediate;
        } else {
          state = 'diverged';
        }
      }
      return {
        planId: plan.planId,
        phase: plan.phase,
        state,
        intact,
        problems,
        completed,
        total,
        tracked: expectedStamps.size,
      };
    }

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

  async function previewMove(input: MovePlanPreviewInput): Promise<MovePlanPreviewResult> {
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
    const now = new Date().toISOString();
    const plan: MovePlanJournal = {
      version: 1,
      planId: randomUUID(),
      createdAt: now,
      phase: 'preview',
      action: 'move',
      params,
      remTitle: dryRunResult.title ?? '',
      oldParentRemId,
      newParentRemId,
      before,
      after,
      history: [{ at: now, phase: 'preview' }],
    };
    writePlanFile(plansDir, plan);
    const moveStep: PlanMoveStep = {
      remId: input.remId,
      newParentRemId,
      position,
      ...(params.siblingRemId ? { siblingRemId: params.siblingRemId } : {}),
    };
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
      moves: [moveStep],
    };
  }

  async function previewReorder(input: ReorderPlanPreviewInput): Promise<ReorderPlanPreviewResult> {
    if (typeof input.parentRemId !== 'string' || !input.parentRemId.trim()) {
      throw new Error('parentRemId is required for reorder plans.');
    }
    const parentRemId = input.parentRemId.trim();
    const hasOrder = input.order !== undefined;
    const hasSort = input.sort !== undefined;
    if (hasOrder === hasSort) {
      throw new Error('Reorder preview requires exactly one of order or sort.');
    }

    const subsetRemIds =
      input.subsetRemIds !== undefined
        ? validateIdList(input.subsetRemIds, 'subsetRemIds', 2)
        : undefined;
    const requestedOrder = hasOrder ? validateIdList(input.order, 'order', 2) : undefined;

    let sortSpec: NormalizedSortSpec | undefined;
    if (hasSort) {
      if (!input.sort || typeof input.sort !== 'object') {
        throw new Error('sort must be an object with by.');
      }
      if (!SORT_BY_VALUES.includes(input.sort.by)) {
        throw new Error('sort.by must be one of title, extraCardDetail, property.');
      }
      const direction = input.sort.direction ?? 'asc';
      if (!SORT_DIRECTION_VALUES.includes(direction)) {
        throw new Error('sort.direction must be asc or desc.');
      }
      if (input.sort.by === 'property') {
        if (typeof input.sort.propertyRemId !== 'string' || !input.sort.propertyRemId.trim()) {
          throw new Error('sort.propertyRemId is required when sort.by is property.');
        }
      } else if (input.sort.propertyRemId !== undefined) {
        throw new Error('sort.propertyRemId is only valid when sort.by is property.');
      }
      sortSpec = {
        by: input.sort.by,
        direction,
        ...(input.sort.by === 'property'
          ? { propertyRemId: input.sort.propertyRemId!.trim() }
          : {}),
      };
    }

    const captured = await captureParentState(parentRemId, input.timeoutMs);
    const before = captured.snapshot;
    const beforeOrder = before.order;
    if (beforeOrder.length < 2) {
      throw new Error('Reorder requires a parent with at least two children.');
    }
    const childSet = new Set(beforeOrder);
    const selected = subsetRemIds ?? [...beforeOrder];
    for (const id of selected) {
      if (!childSet.has(id)) {
        throw new Error(`Cannot reorder: ${id} is not a child of ${parentRemId}.`);
      }
    }
    if (selected.length < 2) {
      throw new Error('Reorder requires at least two selected children.');
    }

    let targetSelected: string[];
    if (requestedOrder !== undefined) {
      if (requestedOrder.length !== selected.length) {
        throw new Error(
          `order must list every selected child exactly once: expected ${selected.length}, got ${requestedOrder.length}.`
        );
      }
      const selectedSet = new Set(selected);
      for (const id of requestedOrder) {
        if (!selectedSet.has(id)) {
          throw new Error(`order contains a Rem that is not in the selected set: ${id}.`);
        }
      }
      targetSelected = [...requestedOrder];
    } else {
      const sort = sortSpec!;
      let propertyValues: Map<string, string> | undefined;
      let propertyType = '';
      if (sort.by === 'property') {
        const response = (await call(
          'get_property_values',
          { remIds: selected, propertyRemId: sort.propertyRemId },
          input.timeoutMs
        )) as {
          propertyType?: unknown;
          values?: Array<{ remId?: unknown; value?: unknown }>;
        };
        propertyType = typeof response.propertyType === 'string' ? response.propertyType : '';
        propertyValues = new Map<string, string>();
        for (const row of response.values ?? []) {
          if (row && typeof row.remId === 'string') {
            propertyValues.set(row.remId, typeof row.value === 'string' ? row.value : '');
          }
        }
      }

      const selectedIndex = new Map<string, number>();
      selected.forEach((id, index) => selectedIndex.set(id, index));
      const direction = sort.direction === 'desc' ? -1 : 1;
      targetSelected = [...selected].sort((a, b) => {
        let comparison: number;
        if (sort.by === 'title') {
          const aTitle = String(captured.rowsById.get(a)?.title ?? '');
          const bTitle = String(captured.rowsById.get(b)?.title ?? '');
          comparison = compareSortText(aTitle, bTitle) * direction;
        } else if (sort.by === 'extraCardDetail') {
          const aExtra = isExtraCardDetailRow(captured.queryById.get(a)) ? 1 : 0;
          const bExtra = isExtraCardDetailRow(captured.queryById.get(b)) ? 1 : 0;
          comparison = (aExtra - bExtra) * direction;
        } else {
          const aValue = propertyValues?.get(a) ?? '';
          const bValue = propertyValues?.get(b) ?? '';
          const aMissing = normalizeTextForSort(aValue) === '';
          const bMissing = normalizeTextForSort(bValue) === '';
          if (aMissing || bMissing) {
            comparison = aMissing === bMissing ? 0 : aMissing ? 1 : -1;
          } else if (propertyType === 'number') {
            const aNumber = Number(normalizeTextForSort(aValue));
            const bNumber = Number(normalizeTextForSort(bValue));
            comparison =
              (Number.isFinite(aNumber) && Number.isFinite(bNumber)
                ? aNumber - bNumber
                : compareSortText(aValue, bValue)) * direction;
          } else {
            comparison = compareSortText(aValue, bValue) * direction;
          }
        }
        if (comparison !== 0) return comparison;
        return (selectedIndex.get(a) ?? 0) - (selectedIndex.get(b) ?? 0);
      });
    }

    if (sameOrder(targetSelected, selected)) {
      throw new Error('Reorder would not change the order.');
    }

    const slots: number[] = [];
    const selectedSet = new Set(selected);
    beforeOrder.forEach((id, index) => {
      if (selectedSet.has(id)) slots.push(index);
    });
    const afterOrder = [...beforeOrder];
    slots.forEach((slot, index) => {
      afterOrder[slot] = targetSelected[index];
    });
    if (sameOrder(afterOrder, beforeOrder)) {
      throw new Error('Reorder would not change the order.');
    }

    const after: ParentSnapshot = {
      parentRemId,
      order: afterOrder,
      stamps: { ...before.stamps },
    };
    const { steps } = computeMoveSteps(beforeOrder, afterOrder, parentRemId);
    const params: ReorderPlanParams = {
      parentRemId,
      ...(subsetRemIds ? { subsetRemIds } : {}),
      ...(requestedOrder ? { order: [...requestedOrder] } : {}),
      ...(sortSpec ? { sort: sortSpec } : {}),
    };
    const now = new Date().toISOString();
    const plan: ReorderPlanJournal = {
      version: 1,
      planId: randomUUID(),
      createdAt: now,
      phase: 'preview',
      action: 'reorder',
      params,
      parentRemId,
      before: [before],
      after: [after],
      history: [{ at: now, phase: 'preview' }],
    };
    writePlanFile(plansDir, plan);
    return {
      planId: plan.planId,
      action: 'reorder',
      parentRemId,
      ...(subsetRemIds ? { subsetRemIds } : {}),
      ...(sortSpec ? { sort: sortSpec } : {}),
      beforeOrders: [{ parentRemId, order: beforeOrder }],
      afterOrders: [{ parentRemId, order: afterOrder }],
      moves: steps,
    };
  }

  async function preview(input: PlanPreviewInput): Promise<PlanPreviewResult> {
    if (input.action === 'reorder') {
      return previewReorder(input);
    }
    return previewMove(input as MovePlanPreviewInput);
  }

  async function applyMove(plan: MovePlanJournal, timeoutMs?: number): Promise<PlanApplyResult> {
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
      throw new Error(
        `Stopped. Verify plan ${plan.planId} before any further changes. ${message}`,
        {
          cause: error,
        }
      );
    }
  }

  async function applyReorder(
    plan: ReorderPlanJournal,
    timeoutMs?: number
  ): Promise<PlanApplyResult> {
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
    const { steps } = reorderSteps(plan);
    if (steps.length === 0) {
      throw new Error('Plan has no reorder steps to apply.');
    }
    plan.phase = 'applying';
    plan.history.push({ at: new Date().toISOString(), phase: 'applying' });
    writePlanFile(plansDir, plan);
    try {
      for (const step of steps) {
        await call(
          'move_note',
          {
            remId: step.remId,
            newParentRemId: step.newParentRemId,
            position: step.position,
            ...(step.siblingRemId ? { siblingRemId: step.siblingRemId } : {}),
            dryRun: false,
            expectedOldParentRemId: plan.parentRemId,
          },
          timeoutMs
        );
      }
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
      throw new Error(
        `Stopped. Verify plan ${plan.planId} before any further changes. ${message}`,
        {
          cause: error,
        }
      );
    }
  }

  async function apply(planId: string, timeoutMs?: number): Promise<PlanApplyResult> {
    const plan = readPlanFile(plansDir, planId);
    if (plan.action === 'reorder') {
      return applyReorder(plan, timeoutMs);
    }
    return applyMove(plan, timeoutMs);
  }

  async function verify(planId: string, timeoutMs?: number): Promise<PlanVerifyResult> {
    const plan = readPlanFile(plansDir, planId);
    const result = verifyCurrent(plan, await captureCurrent(plan, timeoutMs));
    return { ...result, phase: plan.phase };
  }

  async function undoMove(plan: MovePlanJournal, timeoutMs?: number): Promise<PlanUndoResult> {
    if (plan.phase === 'preview') {
      throw new Error('Nothing has been applied.');
    }
    const current = verifyCurrent(plan, await captureCurrent(plan, timeoutMs));
    if (current.state === 'original' && current.intact) {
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
      throw new Error(
        `Stopped. Verify plan ${plan.planId} before any further changes. ${message}`,
        {
          cause: error,
        }
      );
    }
  }

  async function undoReorder(
    plan: ReorderPlanJournal,
    timeoutMs?: number
  ): Promise<PlanUndoResult> {
    if (plan.phase === 'preview') {
      throw new Error('Nothing has been applied.');
    }
    const current = verifyCurrent(plan, await captureCurrent(plan, timeoutMs));
    if (current.state === 'original' && current.intact) {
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

    const before = plan.before[0];
    const after = plan.after[0];
    if (!before || !after) {
      throw new Error('Plan receipt is incomplete (missing parent snapshot).');
    }
    const { steps } = computeMoveSteps(after.order, before.order, plan.parentRemId);
    if (steps.length === 0) {
      throw new Error('Plan has no restore steps.');
    }

    plan.phase = 'restoring';
    plan.history.push({ at: new Date().toISOString(), phase: 'restoring' });
    writePlanFile(plansDir, plan);
    try {
      for (const step of steps) {
        await call(
          'move_note',
          {
            remId: step.remId,
            newParentRemId: step.newParentRemId,
            position: step.position,
            ...(step.siblingRemId ? { siblingRemId: step.siblingRemId } : {}),
            dryRun: false,
            expectedOldParentRemId: plan.parentRemId,
          },
          timeoutMs
        );
      }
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
      throw new Error(
        `Stopped. Verify plan ${plan.planId} before any further changes. ${message}`,
        {
          cause: error,
        }
      );
    }
  }

  async function undo(planId: string, timeoutMs?: number): Promise<PlanUndoResult> {
    const plan = readPlanFile(plansDir, planId);
    if (plan.action === 'reorder') {
      return undoReorder(plan, timeoutMs);
    }
    return undoMove(plan, timeoutMs);
  }

  return { preview, apply, verify, undo };
}
