import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPlanService, type PlanBridgeCall } from '../../src/plans.js';

interface FakeBridge {
  call: PlanBridgeCall;
  parents: Map<string, string[]>;
  titles: Map<string, string>;
  content: Map<string, string>;
  moveCalls: Array<Record<string, unknown>>;
  extraCardDetail: Set<string>;
  propertyValues: Map<string, string>;
  propertyType: string;
}

function createFakeBridge(): FakeBridge {
  const parents = new Map<string, string[]>([
    ['parentA', ['r1', 'r2', 'r3']],
    ['parentB', ['x1', 'x2']],
  ]);
  const titles = new Map<string, string>([
    ['r1', 'R1'],
    ['r2', 'R2'],
    ['r3', 'R3'],
    ['x1', 'X1'],
    ['x2', 'X2'],
    ['orphan', 'Orphan'],
  ]);
  const content = new Map<string, string>();
  const moveCalls: Array<Record<string, unknown>> = [];
  const extraCardDetail = new Set<string>();
  const propertyValues = new Map<string, string>();
  let propertyType = 'text';

  const call: PlanBridgeCall = async (action, payload) => {
    if (action === 'list_children') {
      const parent = payload.parentRemId as string;
      const order = parents.get(parent);
      if (!order) throw new Error(`Parent not found: ${parent}`);
      const rows = order.map((id, index) => ({
        remId: id,
        title: titles.get(id) ?? id,
        headline: titles.get(id) ?? id,
        remType: 'text',
        tags: [],
        marker: content.get(id) ?? 'v1',
        // list_children rows carry volatile position/hierarchy fields (the
        // child list index and parent context); plan stamps must ignore them so
        // sibling reordering and cross-parent moves do not look like content
        // changes.
        _sourceIndex: index,
        parentRemId: parent,
        parentTitle: parent,
      }));
      return { children: rows, hasMore: false, totalChildren: rows.length };
    }
    if (action === 'query_cards') {
      const root = payload.rootRemId as string;
      const order = parents.get(root) ?? [];
      const results = order.map((id) => ({
        remId: id,
        cards: [{ cardId: `card_${id}`, type: 'forward' }],
        history: [{ cardId: `card_${id}`, repetitionHistory: [] }],
        marks: {
          extraCardDetail: extraCardDetail.has(id),
          legacyExtraCardDetail: false,
          isCardItem: false,
        },
        tags: [],
      }));
      return { results, hasMore: false, scanned: results.length, totalResults: results.length };
    }
    if (action === 'get_property_values') {
      const remIds = payload.remIds as string[];
      const propertyRemId = payload.propertyRemId as string;
      return {
        propertyRemId,
        propertyTitle: 'Property',
        propertyType,
        values: remIds.map((remId) => ({
          remId,
          value: propertyValues.get(remId) ?? '',
        })),
      };
    }
    if (action === 'move_note') {
      moveCalls.push(payload);
      const remId = payload.remId as string;
      const newParent = payload.newParentRemId as string;
      const dryRun = payload.dryRun !== false;
      let oldParent: string | undefined;
      for (const [parentId, order] of parents) {
        if (order.includes(remId)) {
          oldParent = parentId;
          break;
        }
      }
      if (!titles.has(remId)) throw new Error(`Note not found: ${remId}`);
      if (
        payload.expectedOldParentRemId !== undefined &&
        payload.expectedOldParentRemId !== oldParent
      ) {
        throw new Error('Current parent does not match expectedOldParentRemId');
      }
      if (!parents.has(newParent)) throw new Error(`Parent not found: ${newParent}`);
      if (dryRun) {
        return {
          dryRun: true,
          title: titles.get(remId),
          ...(oldParent ? { oldParentRemId: oldParent } : {}),
          newParentRemId: newParent,
          position: payload.position ?? 'last',
        };
      }
      if (!oldParent) throw new Error('Top-level moves are not supported');
      const dest = parents.get(newParent)!;
      const sameParent = oldParent === newParent;
      const base = sameParent ? dest.filter((id) => id !== remId) : [...dest];
      let index = 0;
      if (payload.position === 'last') index = base.length;
      else if (payload.position === 'before') {
        index = base.indexOf(payload.siblingRemId as string);
        if (index < 0) throw new Error('Sibling note not found');
      } else if (payload.position === 'after') {
        const siblingIndex = base.indexOf(payload.siblingRemId as string);
        if (siblingIndex < 0) throw new Error('Sibling note not found');
        index = siblingIndex + 1;
      }
      parents.set(
        oldParent,
        parents.get(oldParent)!.filter((id) => id !== remId)
      );
      const nextDest = sameParent ? [...parents.get(newParent)!] : [...parents.get(newParent)!];
      nextDest.splice(index, 0, remId);
      parents.set(newParent, nextDest);
      return { dryRun: false, remId, title: titles.get(remId), newParentRemId: newParent };
    }
    throw new Error(`Unexpected bridge action: ${action}`);
  };

  return {
    call,
    parents,
    titles,
    content,
    moveCalls,
    extraCardDetail,
    propertyValues,
    get propertyType() {
      return propertyType;
    },
    set propertyType(value: string) {
      propertyType = value;
    },
  };
}

describe('Plan service', () => {
  let plansDir: string;
  let bridge: FakeBridge;

  beforeEach(async () => {
    plansDir = await mkdtemp(join(tmpdir(), 'remnote-plans-test-'));
    bridge = createFakeBridge();
  });

  afterEach(async () => {
    await rm(plansDir, { recursive: true, force: true });
  });

  it('previews, applies, verifies, and undoes a cross-parent move with a persisted receipt', async () => {
    const service = createPlanService(bridge.call, { plansDir });
    const preview = await service.preview({
      remId: 'r1',
      newParentRemId: 'parentB',
      position: 'after',
      siblingRemId: 'x1',
    });

    expect(preview.oldParentRemId).toBe('parentA');
    expect(preview.newParentRemId).toBe('parentB');
    expect(preview.beforeOrders).toEqual([
      { parentRemId: 'parentA', order: ['r1', 'r2', 'r3'] },
      { parentRemId: 'parentB', order: ['x1', 'x2'] },
    ]);
    expect(preview.afterOrders).toEqual([
      { parentRemId: 'parentA', order: ['r2', 'r3'] },
      { parentRemId: 'parentB', order: ['x1', 'r1', 'x2'] },
    ]);
    expect(preview.planId).toMatch(/^[0-9a-f-]{36}$/);

    const receiptPath = join(plansDir, `${preview.planId}.json`);
    const receipt = JSON.parse(await readFile(receiptPath, 'utf8'));
    expect(receipt.phase).toBe('preview');
    expect((await stat(receiptPath)).mode & 0o777).toBe(0o600);

    const initialVerify = await service.verify(preview.planId);
    expect(initialVerify).toMatchObject({ state: 'original', intact: true, total: 1 });

    const applied = await service.apply(preview.planId);
    expect(applied).toMatchObject({ phase: 'applied', state: 'applied', intact: true });
    expect(bridge.parents.get('parentA')).toEqual(['r2', 'r3']);
    expect(bridge.parents.get('parentB')).toEqual(['x1', 'r1', 'x2']);
    expect(bridge.moveCalls.at(-1)).toMatchObject({
      remId: 'r1',
      newParentRemId: 'parentB',
      position: 'after',
      siblingRemId: 'x1',
      dryRun: false,
      expectedOldParentRemId: 'parentA',
    });

    const reapply = await service.apply(preview.planId);
    expect(reapply.alreadyApplied).toBe(true);
    expect(reapply.state).toBe('applied');

    const undone = await service.undo(preview.planId);
    expect(undone).toMatchObject({ phase: 'restored', state: 'original', intact: true });
    expect(undone.alreadyRestored).toBe(false);
    expect(bridge.parents.get('parentA')).toEqual(['r1', 'r2', 'r3']);
    expect(bridge.parents.get('parentB')).toEqual(['x1', 'x2']);
    expect(bridge.moveCalls.at(-1)).toMatchObject({
      remId: 'r1',
      newParentRemId: 'parentA',
      position: 'first',
      dryRun: false,
      expectedOldParentRemId: 'parentB',
    });

    const undoAgain = await service.undo(preview.planId);
    expect(undoAgain.alreadyRestored).toBe(true);
  });

  it('handles a same-parent downward move and restores the original index on undo', async () => {
    const service = createPlanService(bridge.call, { plansDir });
    const preview = await service.preview({
      remId: 'r1',
      newParentRemId: 'parentA',
      position: 'after',
      siblingRemId: 'r2',
    });
    expect(preview.beforeOrders).toEqual([{ parentRemId: 'parentA', order: ['r1', 'r2', 'r3'] }]);
    expect(preview.afterOrders).toEqual([{ parentRemId: 'parentA', order: ['r2', 'r1', 'r3'] }]);

    await service.apply(preview.planId);
    expect(bridge.parents.get('parentA')).toEqual(['r2', 'r1', 'r3']);

    const undone = await service.undo(preview.planId);
    expect(undone.state).toBe('original');
    expect(bridge.parents.get('parentA')).toEqual(['r1', 'r2', 'r3']);
  });

  it('rejects stale previews without writing when the order changed', async () => {
    const service = createPlanService(bridge.call, { plansDir });
    const preview = await service.preview({
      remId: 'r1',
      newParentRemId: 'parentB',
      position: 'first',
    });
    bridge.parents.set('parentA', ['r2', 'r1', 'r3']);
    const callsBefore = bridge.moveCalls.length;

    await expect(service.apply(preview.planId)).rejects.toThrow(
      'Stale preview: RemNote state changed since preview. Preview again.'
    );
    expect(bridge.moveCalls).toHaveLength(callsBefore);
    expect(bridge.parents.get('parentB')).toEqual(['x1', 'x2']);
  });

  it('reports diverged/partial states and refuses undo after manual changes', async () => {
    const service = createPlanService(bridge.call, { plansDir });
    const preview = await service.preview({
      remId: 'r1',
      newParentRemId: 'parentB',
      position: 'first',
    });
    await service.apply(preview.planId);
    bridge.parents.set('parentB', ['x2', 'x1', 'r1']);

    const verified = await service.verify(preview.planId);
    expect(verified.state).toBe('partial');
    expect(verified.intact).toBe(true);
    await expect(service.undo(preview.planId)).rejects.toThrow(
      'Unexpected changes. No automatic restore. Inspect with remnote_plan_verify.'
    );
  });

  it('detects content/marks/learning stamp changes and refuses undo', async () => {
    const service = createPlanService(bridge.call, { plansDir });
    const preview = await service.preview({
      remId: 'r1',
      newParentRemId: 'parentB',
      position: 'last',
    });
    await service.apply(preview.planId);
    bridge.content.set('x1', 'v2');

    const verified = await service.verify(preview.planId);
    expect(verified.state).toBe('applied');
    expect(verified.intact).toBe(false);
    expect(verified.problems).toEqual([{ id: 'x1', issue: 'content/marks/learning changed' }]);
    await expect(service.undo(preview.planId)).rejects.toThrow(
      'Unexpected changes. No automatic restore. Inspect with remnote_plan_verify.'
    );
  });

  it('validates plan IDs, missing receipts, preview-only undo, top-level sources, and siblings', async () => {
    const service = createPlanService(bridge.call, { plansDir });
    await expect(service.verify('../evil')).rejects.toThrow('Invalid plan ID');
    await expect(service.apply('00000000-0000-4000-8000-000000000000')).rejects.toThrow(
      'Plan receipt is missing or unreadable'
    );
    await expect(service.preview({ remId: 'orphan', newParentRemId: 'parentB' })).rejects.toThrow(
      'top-level moves are not supported'
    );

    const preview = await service.preview({ remId: 'r1', newParentRemId: 'parentB' });
    await expect(service.undo(preview.planId)).rejects.toThrow('Nothing has been applied.');

    await expect(
      service.preview({
        remId: 'r1',
        newParentRemId: 'parentB',
        position: 'after',
        siblingRemId: 'missing_sibling',
      })
    ).rejects.toThrow('Sibling note not found under parent parentB: missing_sibling');
  });

  describe('Reorder plans', () => {
    function configureFourChildren(): void {
      bridge.parents.set('parentA', ['r1', 'r2', 'r3', 'r4']);
      bridge.titles.set('r4', 'R4');
    }

    it('previews, applies, verifies, and undoes an explicit sibling reorder', async () => {
      configureFourChildren();
      const service = createPlanService(bridge.call, { plansDir });
      const preview = await service.preview({
        action: 'reorder',
        parentRemId: 'parentA',
        order: ['r4', 'r2', 'r1', 'r3'],
      });

      expect(preview).toMatchObject({
        action: 'reorder',
        parentRemId: 'parentA',
        beforeOrders: [{ parentRemId: 'parentA', order: ['r1', 'r2', 'r3', 'r4'] }],
        afterOrders: [{ parentRemId: 'parentA', order: ['r4', 'r2', 'r1', 'r3'] }],
      });
      expect(preview.moves.length).toBeGreaterThan(0);
      expect(preview.moves.every((step) => step.newParentRemId === 'parentA')).toBe(true);
      expect(bridge.moveCalls).toHaveLength(0);
      expect(bridge.parents.get('parentA')).toEqual(['r1', 'r2', 'r3', 'r4']);

      const receiptPath = join(plansDir, `${preview.planId}.json`);
      const receipt = JSON.parse(await readFile(receiptPath, 'utf8'));
      expect(receipt.action).toBe('reorder');
      expect(receipt.phase).toBe('preview');
      expect((await stat(receiptPath)).mode & 0o777).toBe(0o600);

      const total = preview.moves.length;
      expect(await service.verify(preview.planId)).toMatchObject({
        phase: 'preview',
        state: 'original',
        intact: true,
        completed: 0,
        total,
        tracked: 4,
      });

      const applied = await service.apply(preview.planId);
      expect(applied).toMatchObject({
        phase: 'applied',
        state: 'applied',
        intact: true,
        completed: total,
        total,
      });
      expect(bridge.parents.get('parentA')).toEqual(['r4', 'r2', 'r1', 'r3']);
      expect(bridge.moveCalls.length).toBe(total);
      expect(
        bridge.moveCalls.every(
          (call) =>
            call.dryRun === false &&
            call.newParentRemId === 'parentA' &&
            call.expectedOldParentRemId === 'parentA'
        )
      ).toBe(true);

      const reapply = await service.apply(preview.planId);
      expect(reapply).toMatchObject({ alreadyApplied: true, state: 'applied' });
      expect(bridge.moveCalls.length).toBe(total);

      const undone = await service.undo(preview.planId);
      expect(undone).toMatchObject({
        phase: 'restored',
        state: 'original',
        intact: true,
        completed: 0,
        total,
        alreadyRestored: false,
      });
      expect(bridge.parents.get('parentA')).toEqual(['r1', 'r2', 'r3', 'r4']);
      expect((await service.undo(preview.planId)).alreadyRestored).toBe(true);
    });

    it('reorders or sorts a subset in its existing sibling slots', async () => {
      configureFourChildren();
      const service = createPlanService(bridge.call, { plansDir });
      const preview = await service.preview({
        action: 'reorder',
        parentRemId: 'parentA',
        subsetRemIds: ['r1', 'r3'],
        order: ['r3', 'r1'],
      });
      expect(preview.subsetRemIds).toEqual(['r1', 'r3']);
      expect(preview.afterOrders).toEqual([
        { parentRemId: 'parentA', order: ['r3', 'r2', 'r1', 'r4'] },
      ]);

      await service.apply(preview.planId);
      expect(bridge.parents.get('parentA')).toEqual(['r3', 'r2', 'r1', 'r4']);
      await service.undo(preview.planId);
      expect(bridge.parents.get('parentA')).toEqual(['r1', 'r2', 'r3', 'r4']);
    });

    it('sorts siblings by title stably and case-insensitively with asc/desc direction', async () => {
      configureFourChildren();
      bridge.titles.set('r1', 'beta');
      bridge.titles.set('r2', 'Alpha');
      bridge.titles.set('r3', 'alpha');
      bridge.titles.set('r4', 'Gamma');
      const service = createPlanService(bridge.call, { plansDir });

      const ascending = await service.preview({
        action: 'reorder',
        parentRemId: 'parentA',
        sort: { by: 'title' },
      });
      expect(ascending.sort).toEqual({ by: 'title', direction: 'asc' });
      expect(ascending.afterOrders).toEqual([
        { parentRemId: 'parentA', order: ['r2', 'r3', 'r1', 'r4'] },
      ]);

      const descending = await service.preview({
        action: 'reorder',
        parentRemId: 'parentA',
        sort: { by: 'title', direction: 'desc' },
      });
      expect(descending.afterOrders).toEqual([
        { parentRemId: 'parentA', order: ['r4', 'r1', 'r2', 'r3'] },
      ]);
      expect(bridge.moveCalls).toHaveLength(0);
    });

    it('sorts Extra Card Detail Rems last (asc) or first (desc)', async () => {
      configureFourChildren();
      bridge.extraCardDetail.add('r2');
      bridge.extraCardDetail.add('r4');
      const service = createPlanService(bridge.call, { plansDir });

      const last = await service.preview({
        action: 'reorder',
        parentRemId: 'parentA',
        sort: { by: 'extraCardDetail', direction: 'asc' },
      });
      expect(last.afterOrders).toEqual([
        { parentRemId: 'parentA', order: ['r1', 'r3', 'r2', 'r4'] },
      ]);

      const first = await service.preview({
        action: 'reorder',
        parentRemId: 'parentA',
        sort: { by: 'extraCardDetail', direction: 'desc' },
      });
      expect(first.afterOrders).toEqual([
        { parentRemId: 'parentA', order: ['r2', 'r4', 'r1', 'r3'] },
      ]);

      await service.apply(last.planId);
      expect(bridge.parents.get('parentA')).toEqual(['r1', 'r3', 'r2', 'r4']);
      await service.undo(last.planId);
      expect(bridge.parents.get('parentA')).toEqual(['r1', 'r2', 'r3', 'r4']);
    });

    it('sorts siblings by a numeric or text property with missing values last and stable ties', async () => {
      configureFourChildren();
      bridge.propertyType = 'number';
      bridge.propertyValues.set('r1', '10');
      bridge.propertyValues.set('r2', '2');
      bridge.propertyValues.set('r3', '30');
      const service = createPlanService(bridge.call, { plansDir });

      const numericAsc = await service.preview({
        action: 'reorder',
        parentRemId: 'parentA',
        sort: { by: 'property', propertyRemId: 'property_rem_id' },
      });
      expect(numericAsc.afterOrders).toEqual([
        { parentRemId: 'parentA', order: ['r2', 'r1', 'r3', 'r4'] },
      ]);

      const numericDesc = await service.preview({
        action: 'reorder',
        parentRemId: 'parentA',
        sort: { by: 'property', propertyRemId: 'property_rem_id', direction: 'desc' },
      });
      expect(numericDesc.afterOrders).toEqual([
        { parentRemId: 'parentA', order: ['r3', 'r1', 'r2', 'r4'] },
      ]);

      bridge.propertyType = 'text';
      bridge.propertyValues.set('r1', 'beta');
      bridge.propertyValues.set('r2', 'Alpha');
      bridge.propertyValues.set('r3', 'alpha');
      const textAsc = await service.preview({
        action: 'reorder',
        parentRemId: 'parentA',
        sort: { by: 'property', propertyRemId: 'property_rem_id' },
      });
      expect(textAsc.afterOrders).toEqual([
        { parentRemId: 'parentA', order: ['r2', 'r3', 'r1', 'r4'] },
      ]);
    });

    it('reports partial move progress and refuses stale, diverged, or content-changed actions', async () => {
      configureFourChildren();
      const service = createPlanService(bridge.call, { plansDir });

      const stalePreview = await service.preview({
        action: 'reorder',
        parentRemId: 'parentA',
        order: ['r3', 'r2', 'r1', 'r4'],
      });
      bridge.parents.set('parentA', ['r1', 'r3', 'r2', 'r4']);
      const callsBeforeStale = bridge.moveCalls.length;
      await expect(service.apply(stalePreview.planId)).rejects.toThrow(
        'Stale preview: RemNote state changed since preview. Preview again.'
      );
      expect(bridge.moveCalls).toHaveLength(callsBeforeStale);
      bridge.parents.set('parentA', ['r1', 'r2', 'r3', 'r4']);

      const progressPreview = await service.preview({
        action: 'reorder',
        parentRemId: 'parentA',
        order: ['r4', 'r2', 'r1', 'r3'],
      });
      expect(progressPreview.moves.length).toBeGreaterThan(1);
      const firstStep = progressPreview.moves[0];
      await bridge.call('move_note', {
        ...firstStep,
        dryRun: false,
        expectedOldParentRemId: 'parentA',
      });
      const progress = await service.verify(progressPreview.planId);
      expect(progress).toMatchObject({
        state: 'partial',
        intact: true,
        completed: 1,
        total: progressPreview.moves.length,
      });
      await expect(service.apply(progressPreview.planId)).rejects.toThrow(
        'Stale preview: RemNote state changed since preview. Preview again.'
      );
      await expect(service.undo(progressPreview.planId)).rejects.toThrow(
        'Nothing has been applied.'
      );

      bridge.parents.set('parentA', ['r1', 'r2', 'r3', 'r4']);
      const contentPreview = await service.preview({
        action: 'reorder',
        parentRemId: 'parentA',
        order: ['r2', 'r1', 'r3', 'r4'],
      });
      await service.apply(contentPreview.planId);
      bridge.content.set('r1', 'v2');
      expect(await service.verify(contentPreview.planId)).toMatchObject({
        state: 'applied',
        intact: false,
        problems: [{ id: 'r1', issue: 'content/marks/learning changed' }],
      });
      await expect(service.undo(contentPreview.planId)).rejects.toThrow(
        'Unexpected changes. No automatic restore. Inspect with remnote_plan_verify.'
      );
    });

    it('rejects invalid reorder options and no-op operations without writing', async () => {
      configureFourChildren();
      const service = createPlanService(bridge.call, { plansDir });

      await expect(service.preview({ action: 'reorder', parentRemId: 'parentA' })).rejects.toThrow(
        'Reorder preview requires exactly one of order or sort.'
      );
      await expect(
        service.preview({
          action: 'reorder',
          parentRemId: 'parentA',
          order: ['r2', 'r1', 'r3', 'r4'],
          sort: { by: 'title' },
        })
      ).rejects.toThrow('Reorder preview requires exactly one of order or sort.');
      await expect(
        service.preview({ action: 'reorder', parentRemId: 'parentA', order: ['r1'] })
      ).rejects.toThrow('order must list at least 2 child Rem IDs.');
      await expect(
        service.preview({
          action: 'reorder',
          parentRemId: 'parentA',
          order: ['r1', 'r1', 'r2'],
        })
      ).rejects.toThrow('order must not contain duplicates.');
      await expect(
        service.preview({
          action: 'reorder',
          parentRemId: 'parentA',
          order: ['r1', 'r2'],
        })
      ).rejects.toThrow('order must list every selected child exactly once: expected 4, got 2.');
      await expect(
        service.preview({
          action: 'reorder',
          parentRemId: 'parentA',
          order: ['r1', 'r2', 'r3', 'x1'],
        })
      ).rejects.toThrow('order contains a Rem that is not in the selected set: x1.');
      await expect(
        service.preview({
          action: 'reorder',
          parentRemId: 'parentA',
          subsetRemIds: ['r1', 'x1'],
          order: ['x1', 'r1'],
        })
      ).rejects.toThrow('Cannot reorder: x1 is not a child of parentA.');
      await expect(
        service.preview({
          action: 'reorder',
          parentRemId: 'parentA',
          subsetRemIds: ['r1', 'r1'],
          order: ['r1', 'r2'],
        })
      ).rejects.toThrow('subsetRemIds must not contain duplicates.');
      await expect(
        service.preview({
          action: 'reorder',
          parentRemId: 'parentA',
          sort: { by: 'property' },
        })
      ).rejects.toThrow('sort.propertyRemId is required when sort.by is property.');
      await expect(
        service.preview({
          action: 'reorder',
          parentRemId: 'parentA',
          sort: { by: 'title', propertyRemId: 'property_rem_id' },
        })
      ).rejects.toThrow('sort.propertyRemId is only valid when sort.by is property.');
      await expect(
        service.preview({
          action: 'reorder',
          parentRemId: 'parentA',
          sort: { by: 'title', direction: 'sideways' as never },
        })
      ).rejects.toThrow('sort.direction must be asc or desc.');
      await expect(
        service.preview({
          action: 'reorder',
          parentRemId: 'parentA',
          order: ['r1', 'r2', 'r3', 'r4'],
        })
      ).rejects.toThrow('Reorder would not change the order.');
      await expect(
        service.preview({
          action: 'reorder',
          parentRemId: 'parentA',
          sort: { by: 'extraCardDetail' },
        })
      ).rejects.toThrow('Reorder would not change the order.');
      expect(bridge.moveCalls).toHaveLength(0);
    });

    it('passes only cursor and limit on follow-up query_cards pages when capturing parent state', async () => {
      const seenQueryPayloads: Array<Record<string, unknown>> = [];
      const pagedCall: PlanBridgeCall = async (action, payload) => {
        if (action === 'query_cards') {
          seenQueryPayloads.push(payload);
          if (!payload.cursor) {
            return {
              results: [{ remId: 'r1', cards: [], history: [], marks: {}, tags: [] }],
              hasMore: true,
              nextCursor: 'query_cards:v1:snap:1',
              scanned: 3,
              totalResults: 3,
            };
          }
          if (Object.keys(payload).some((key) => key !== 'cursor' && key !== 'limit')) {
            throw new Error('When cursor is provided, pass only cursor and optional limit');
          }
          return {
            results: [
              { remId: 'r2', cards: [], history: [], marks: {}, tags: [] },
              { remId: 'r3', cards: [], history: [], marks: {}, tags: [] },
            ],
            hasMore: false,
            scanned: 3,
            totalResults: 3,
          };
        }
        return bridge.call(action, payload);
      };

      const service = createPlanService(pagedCall, { plansDir });
      const preview = await service.preview({
        action: 'reorder',
        parentRemId: 'parentA',
        order: ['r3', 'r2', 'r1'],
      });
      expect(preview.action).toBe('reorder');
      expect(seenQueryPayloads).toHaveLength(2);
      expect(seenQueryPayloads[1]).toEqual({
        cursor: 'query_cards:v1:snap:1',
        limit: 150,
      });
    });

    it('refuses undo when state is original in order but content/marks/learning changed', async () => {
      const service = createPlanService(bridge.call, { plansDir });
      const movePreview = await service.preview({
        remId: 'r1',
        newParentRemId: 'parentB',
        position: 'last',
      });
      await service.apply(movePreview.planId);
      // Manually put r1 back in original order AND mutate content.
      bridge.parents.set('parentA', ['r1', 'r2', 'r3']);
      bridge.parents.set('parentB', ['x1', 'x2']);
      bridge.content.set('r1', 'mutated');

      await expect(service.undo(movePreview.planId)).rejects.toThrow(
        'Unexpected changes. No automatic restore. Inspect with remnote_plan_verify.'
      );
      const receipt = JSON.parse(
        await readFile(join(plansDir, `${movePreview.planId}.json`), 'utf8')
      );
      expect(receipt.phase).toBe('applied');
    });
  });
});
