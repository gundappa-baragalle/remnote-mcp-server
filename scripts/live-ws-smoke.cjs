#!/usr/bin/env node
/*
 * Companion-impersonating live WebSocket smoke test.
 *
 * Runs a temporary WebSocket "companion" on the bridge port (default 3002),
 * waits for the real RemNote bridge plugin to connect, and exercises the
 * bridge action surface end-to-end in a throwaway document, then deletes it.
 *
 * Requirements:
 *   1. Stop the regular remnote-mcp-server first so port 3002 is free
 *      (e.g. `launchctl stop com.remnote.mcp-server`; start it again after).
 *   2. Run this script, then reconnect the plugin in RemNote (toggle the
 *      plugin off/on, or click Reconnect Now in the Automation Bridge panel).
 *   3. Optional env: BRIDGE_LIVE_PORT (default 3002), BRIDGE_LIVE_TOKEN
 *      (expected plugin hello authToken), BRIDGE_LIVE_TIMEOUT_MS (default 60000).
 *
 * Exit code 0 when every check passes; 1 otherwise.
 */
'use strict';

const { randomUUID } = require('node:crypto');
const { WebSocketServer } = require('ws');
const pkg = require('../package.json');

const PORT = Number(process.env.BRIDGE_LIVE_PORT || 3002);
const TOKEN = process.env.BRIDGE_LIVE_TOKEN || undefined;
const DEFAULT_TIMEOUT_MS = Number(process.env.BRIDGE_LIVE_TIMEOUT_MS || 60000);
const CONNECT_WAIT_MS = Number(process.env.BRIDGE_LIVE_CONNECT_WAIT_MS || 180000);

let plugin = null;
const pending = new Map();
let resolveHello;
const helloPromise = new Promise((resolve) => {
  resolveHello = resolve;
});

function log(line) {
  process.stdout.write(`${line}\n`);
}

function startServer() {
  const wss = new WebSocketServer({ port: PORT, host: '127.0.0.1' });
  wss.on('error', (error) => {
    if (error && error.code === 'EADDRINUSE') {
      console.error(
        `Port ${PORT} is already in use. Stop remnote-mcp-server first (e.g. "launchctl stop com.remnote.mcp-server"), run this script, then start it again.`
      );
    } else {
      console.error(`WebSocket server error: ${error && error.message ? error.message : error}`);
    }
    process.exit(1);
  });
  wss.on('connection', (ws) => {
    if (plugin) {
      ws.close(1008, 'Only one bridge connection allowed');
      return;
    }
    plugin = ws;
    log('Plugin connected; waiting for hello...');
    ws.on('message', (raw) => {
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (message.type === 'hello') {
        if (TOKEN !== undefined && message.authToken !== TOKEN) {
          log('Hello rejected: invalid or missing auth token');
          ws.close(1008, 'Authentication failed: invalid or missing bridge auth token');
          return;
        }
        const serverMinor = String(pkg.version).split('.').slice(0, 2).join('.');
        const pluginMinor = String(message.version || '')
          .split('.')
          .slice(0, 2)
          .join('.');
        if (serverMinor !== pluginMinor) {
          log(
            `WARNING: version drift (server ${pkg.version} vs plugin ${message.version}); expecting matching 0.x minor.`
          );
        }
        log(`Bridge hello received (plugin v${message.version})`);
        resolveHello(message);
        return;
      }
      if (message.type === 'pong') return;
      if (message.id && pending.has(message.id)) {
        const entry = pending.get(message.id);
        pending.delete(message.id);
        clearTimeout(entry.timer);
        if (message.error !== undefined) {
          entry.reject(new Error(String(message.error)));
        } else {
          entry.resolve(message.result);
        }
      }
    });
    ws.on('close', () => {
      if (plugin === ws) plugin = null;
      for (const entry of pending.values()) {
        clearTimeout(entry.timer);
        entry.reject(new Error('Plugin disconnected'));
      }
      pending.clear();
    });
    ws.on('error', () => {});
  });
  return wss;
}

function request(action, payload = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    if (!plugin || plugin.readyState !== 1) {
      reject(new Error('Plugin not connected'));
      return;
    }
    const id = randomUUID();
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Timeout waiting for ${action}`));
    }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    plugin.send(JSON.stringify({ id, action, payload }));
  });
}

const results = [];
function check(name, condition, detail) {
  const ok = Boolean(condition);
  results.push({ name, ok });
  log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail && !ok ? ` :: ${detail}` : ''}`);
}

async function runChecks() {
  const status = await request('get_status', {}, 15000);
  check('status connected', status && status.connected === true, status);
  check('status write gate enabled', status && status.acceptWriteOperations === true, status);
  const powerupX = status && status.powerupRemIds && status.powerupRemIds.x;
  check('status exposes powerupRemIds.x', Boolean(powerupX), status && status.powerupRemIds);

  const title = `[BRIDGE-LIVE-SMOKE] ${new Date().toISOString()}`;
  const created = await request('create_note', { title, asDocument: true });
  const docId = created.remIds[0];
  check('create_note document', Boolean(docId), created);

  let cleaned = false;
  try {
    const inserted = await request('insert_children', {
      parentRemId: docId,
      content:
        '- Water cycle: evaporation → condensation → precipitation\n- The capital of France is {{Paris}}{({city name})}\n- Live concept :: Live definition',
      position: 'last',
    });
    const [arrowId, clozeId, conceptId] = inserted.remIds;
    check('insert_children created three Rems', inserted.remIds.length === 3, inserted);

    const arrowRead = await request('read_note', {
      remId: arrowId,
      view: 'full',
      contentMode: 'none',
    });
    check(
      'literal arrow preserved',
      typeof arrowRead.title === 'string' &&
        arrowRead.title.includes('evaporation → condensation → precipitation') &&
        Array.isArray(arrowRead.rawBackText) &&
        arrowRead.rawBackText.length === 0,
      arrowRead
    );
    const clozeRead = await request('read_note', {
      remId: clozeId,
      view: 'full',
      contentMode: 'none',
    });
    check(
      'cloze hint does not leak into title',
      clozeRead.title === 'The capital of France is Paris',
      clozeRead.title
    );

    const tokens = [
      { type: 'text', value: 'See ' },
      { type: 'rem', remId: arrowId },
      { type: 'image', url: 'https://example.com/pic.png', width: 100, height: 50 },
      { type: 'link', value: 'Docs', url: 'https://example.com/docs' },
      { type: 'code', value: 'print(1)', language: 'python' },
    ];
    await request('update_note', {
      remId: conceptId,
      richText: tokens,
      richTextBack: [{ type: 'text', value: 'Answer side' }],
    });
    const tokenRead = await request('read_note', {
      remId: conceptId,
      view: 'full',
      contentMode: 'none',
    });
    const raw = tokenRead.rawText || [];
    check(
      'update_note richText tokens',
      raw.some((el) => el && typeof el === 'object' && el.i === 'q' && el._id === arrowId) &&
        raw.some((el) => el && typeof el === 'object' && el.i === 'i' && el.width === 100) &&
        raw.some(
          (el) => el && typeof el === 'object' && el.qId === 'https://example.com/docs'
        ) &&
        raw.some((el) => el && typeof el === 'object' && el.language === 'python') &&
        tokenRead.rawBackText &&
        tokenRead.rawBackText[0] === 'Answer side',
      tokenRead
    );

    const imageSize = await request('set_image_size', { remId: conceptId, width: 300 });
    check(
      'set_image_size rem scope proportional height',
      imageSize.imagesResized === 1 && imageSize.items[0].height === 150,
      imageSize
    );

    const sourceInsert = await request('insert_children', {
      parentRemId: docId,
      content: 'Merge target\nMerge source\nRich target\nSource PDF\nImage parent\nChild A\nChild B',
      position: 'last',
    });
    const [mergeTargetId, mergeSourceId, richId, sourcePdfId, imageParentId, childAId, childBId] =
      sourceInsert.remIds;

    const merged = await request('update_note', {
      remId: mergeTargetId,
      mergeFromRemId: mergeSourceId,
    });
    const mergedRead = await request('read_note', {
      remId: mergeTargetId,
      view: 'full',
      contentMode: 'none',
    });
    check(
      'mergeFromRemId keeps source name as alias',
      merged.remIds.includes(mergeTargetId) &&
        Array.isArray(mergedRead.aliases) &&
        mergedRead.aliases.includes('Merge source'),
      mergedRead.aliases
    );

    const rich = await request('set_rich_text', {
      remId: richId,
      richText: [
        'Line 1\nLine 2 ',
        { i: 'm', text: 'bold', b: true, tc: 1 },
        { i: 'm', text: ' link', url: 'https://example.com' },
      ],
    });
    const richRead = await request('read_note', {
      remId: richId,
      view: 'full',
      contentMode: 'none',
    });
    check(
      'set_rich_text raw elements preserved',
      rich.elementCount === 3 &&
        richRead.rawText[1].b === true &&
        richRead.rawText[1].tc === 1 &&
        richRead.rawText[2].url === 'https://example.com',
      richRead.rawText
    );
    let guardRejected = false;
    try {
      await request('set_rich_text', { remId: clozeId, richText: ['x'] });
    } catch (error) {
      guardRejected = String(error.message).includes('Refuses') || String(error.message).includes('Refused');
    }
    check('set_rich_text refuses flashcard data', guardRejected);

    const font = await request('set_font_size', { remId: richId, size: 'H2' });
    check('set_font_size set H2', font.fontSize === 'H2', font);
    const fontCleared = await request('set_font_size', { remId: richId, size: null });
    check('set_font_size clear', fontCleared.fontSize === null, fontCleared);

    const sourceAdded = await request('add_source', {
      remId: richId,
      sourceRemId: sourcePdfId,
    });
    check(
      'add_source returns source list',
      sourceAdded.sources.some((s) => s.remId === sourcePdfId && s.title === 'Source PDF'),
      sourceAdded
    );

    await request('set_rich_text', {
      remId: childAId,
      richText: [{ i: 'm', text: 'img' }],
    });
    await request('update_note', {
      remId: childAId,
      richText: [{ type: 'image', url: 'https://example.com/a.png' }],
    });
    await request('update_note', {
      remId: childBId,
      richText: [{ type: 'image', url: 'https://example.com/b.png', width: 80, height: 40 }],
    });
    const descendants = await request('set_image_size', {
      remId: imageParentId,
      scope: 'descendants',
      widths: [150, 250],
    });
    check(
      'set_image_size descendants skips pre-sized image',
      descendants.imagesResized === 1 &&
        descendants.items[0].remId === childAId &&
        descendants.items[0].width === 150,
      descendants
    );

    const table = await request('create_table', {
      title: 'Smoke Table',
      parentRemId: docId,
      columns: [{ name: 'Status', type: 'text' }, { name: 'Score', type: 'number' }],
    });
    check(
      'create_table canonical tableRemId and portal view',
      Boolean(table.tableRemId) &&
        Boolean(table.tablePortalRemId) &&
        table.tableRemId !== table.tablePortalRemId,
      table
    );
    const statusProp = table.columns[0].propertyId;
    const row = await request('create_table_row', {
      tableRemId: table.tableRemId,
      title: 'Row A',
      parentRemId: docId,
      values: { [statusProp]: { kind: 'text', text: 'Active' } },
    });
    const tableRead = await request('read_table', { tableRemId: table.tableRemId, limit: 10 });
    check(
      'create_table_row and read_table see the row',
      tableRead.rows.some(
        (r) => r.remId === row.remId && r.values[statusProp] === 'Active'
      ),
      tableRead
    );

    const link = await request('create_link_rem', {
      url: 'https://example.com/docs',
      title: 'Example Docs',
      parentRemId: docId,
    });
    check('create_link_rem response title', link.title === 'Example Docs', link);

    const portal = await request('manage_portal', {
      operation: 'create',
      title: 'Smoke Portal',
      parentRemId: docId,
    });
    await request('manage_portal', {
      operation: 'add',
      portalRemId: portal.portalRemId,
      remId: arrowId,
    });
    const portalRead = await request('manage_portal', {
      operation: 'read',
      portalRemId: portal.portalRemId,
    });
    await request('manage_portal', {
      operation: 'remove',
      portalRemId: portal.portalRemId,
      remId: arrowId,
    });
    const portalAfter = await request('manage_portal', {
      operation: 'read',
      portalRemId: portal.portalRemId,
    });
    check(
      'manage_portal add/read/remove',
      portalRead.includedRems.some((r) => r.remId === arrowId) &&
        portalAfter.includedRems.length === 0,
      { portalRead, portalAfter }
    );

    if (powerupX) {
      await request('update_tags', { remId: arrowId, addTagRemIds: [powerupX] });
      const powered = await request('read_note', {
        remId: arrowId,
        view: 'full',
        contentMode: 'none',
      });
      check(
        'update_tags powerup routing adds Extra Card Detail',
        powered.features && powered.features.isExtraCardDetail === true,
        powered.features
      );
      const extraQuery = await request('query_cards', {
        rootRemId: docId,
        mark: 'extra',
        fields: ['remId', 'title'],
      });
      check(
        'query_cards mark=extra finds the powered Rem',
        extraQuery.results.some((r) => r.remId === arrowId),
        extraQuery.results
      );
      await request('update_tags', { remId: arrowId, removeTagRemIds: [powerupX] });
    }

    const cards = await request('query_cards', {
      rootRemId: docId,
      fields: ['remId', 'title', 'study', 'cards'],
    });
    const conceptRow = (cards.results || []).find((r) => r.remId === conceptId);
    const clozeRow = (cards.results || []).find((r) => r.remId === clozeId);
    check(
      'query_cards reports concept directions and cloze card',
      conceptRow &&
        conceptRow.cards.some((c) => c.type === 'forward') &&
        conceptRow.cards.some((c) => c.type === 'backward') &&
        clozeRow &&
        clozeRow.cards.some((c) => String(c.type).startsWith('cloze:')),
      { conceptRow, clozeRow }
    );

    const plan = await request('plan_preview', {
      remId: richId,
      newParentRemId: docId,
      position: 'first',
    });
    const applied = await request('plan_apply', { planId: plan.planId });
    const verified = await request('plan_verify', { planId: plan.planId });
    const undone = await request('plan_undo', { planId: plan.planId });
    check(
      'plan preview/apply/verify/undo restores original order',
      plan.planId &&
        applied.state === 'applied' &&
        applied.intact === true &&
        verified.state === 'applied' &&
        undone.state === 'original' &&
        undone.intact === true,
      { plan, applied, verified, undone }
    );
  } finally {
    if (status && status.acceptDeleteOperation === true) {
      try {
        const dry = await request('delete_note', { remId: docId });
        if (dry && dry.deleted !== true) {
          await request('delete_note', {
            remId: docId,
            dryRun: false,
            expectedTitle: title,
            expectedDescendantCount: dry.descendantCount,
          });
        }
        cleaned = true;
      } catch (error) {
        log(`Cleanup failed: ${error && error.message ? error.message : error}`);
      }
    } else {
      log(
        `Cleanup skipped: acceptDeleteOperation is not enabled. Delete document "${title}" (${docId}) manually in RemNote.`
      );
    }
  }

  if (cleaned) {
    let gone = false;
    try {
      await request('read_note', { remId: docId, contentMode: 'none' });
    } catch (error) {
      gone = /not found/i.test(String(error.message));
    }
    check('cleanup deleted throwaway document', gone);
  }
}

async function main() {
  const wss = startServer();
  log(`Live bridge smoke listening on ws://127.0.0.1:${PORT}`);
  if (TOKEN !== undefined) log('Auth token required (BRIDGE_LIVE_TOKEN set).');
  log('Reconnect the RemNote bridge plugin now (toggle off/on or Reconnect Now)...');
  const timeout = new Promise((_, reject) =>
    setTimeout(
      () => reject(new Error(`No bridge hello received within ${CONNECT_WAIT_MS}ms`)),
      CONNECT_WAIT_MS
    )
  );
  try {
    await Promise.race([helloPromise, timeout]);
    await runChecks();
  } catch (error) {
    check('smoke run completed without fatal errors', false, error && error.message);
    log(`FATAL: ${error && error.stack ? error.stack : error}`);
  } finally {
    for (const client of wss.clients) client.terminate();
    wss.close();
    const failed = results.filter((entry) => !entry.ok);
    log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed${failed.length ? `; FAILED: ${failed.map((f) => f.name).join('; ')}` : ''}`);
    process.exitCode = failed.length > 0 ? 1 : 0;
  }
}

main();
