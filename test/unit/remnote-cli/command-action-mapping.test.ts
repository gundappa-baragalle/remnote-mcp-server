import { afterEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { McpServerClient } from '../../../src/remnote-cli/client/mcp-server-client.js';
import { createProgram } from '../../../src/remnote-cli/cli.js';
import { ListChildrenSchema } from '../../../src/schemas/remnote-schemas.js';

const tempDirs: string[] = [];

async function createTempContentFile(content: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'remnote-cli-command-map-'));
  tempDirs.push(dir);
  const path = join(dir, 'content.md');
  await writeFile(path, content, 'utf8');
  return path;
}

async function runCommand(args: string[], result: unknown = { ok: true }): Promise<MockInstance> {
  const executeSpy = vi.spyOn(McpServerClient.prototype, 'execute').mockResolvedValue(result);
  const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
  const program = createProgram('0.1.0-test');

  await program.parseAsync(['node', 'remnote-cli', ...args], { from: 'node' });

  logSpy.mockRestore();
  return executeSpy;
}

describe('command bridge action mapping', () => {
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  it('maps create command to create_note', async () => {
    const executeSpy = await runCommand([
      'create',
      'Test Title',
      '--content',
      'Body',
      '--tag-ids',
      'tag-rem-id-a',
      'tag-rem-id-b',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('create_note', {
      title: 'Test Title',
      content: 'Body',
      tagRemIds: ['tag-rem-id-a', 'tag-rem-id-b'],
    });
    executeSpy.mockRestore();
  });

  it('maps create --content-file to create_note content payload', async () => {
    const filePath = await createTempContentFile('Body from file');
    const executeSpy = await runCommand(['create', 'Title', '--content-file', filePath]);
    expect(executeSpy).toHaveBeenCalledWith('create_note', {
      title: 'Title',
      content: 'Body from file',
    });
    executeSpy.mockRestore();
  });

  it('maps create command with title positional and --content opt', async () => {
    const executeSpy = await runCommand(['create', 'Title', '--content', 'Body']);
    expect(executeSpy).toHaveBeenCalledWith('create_note', {
      title: 'Title',
      content: 'Body',
    });
    executeSpy.mockRestore();
  });

  it('maps create command with title positional and --content opt', async () => {
    const executeSpy = await runCommand(['create', 'Title', '--content', 'Body']);
    expect(executeSpy).toHaveBeenCalledWith('create_note', {
      title: 'Title',
      content: 'Body',
    });
    executeSpy.mockRestore();
  });

  it('maps create --as-document to create_note asDocument payload', async () => {
    const executeSpy = await runCommand(['create', 'Title', '--as-document']);
    expect(executeSpy).toHaveBeenCalledWith('create_note', {
      title: 'Title',
      asDocument: true,
    });
    executeSpy.mockRestore();
  });

  it('maps create --aliases to create_note aliases', async () => {
    const executeSpy = await runCommand([
      'create',
      'Original Title',
      '--aliases',
      'Pôvodný názov',
      '원래 제목',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('create_note', {
      title: 'Original Title',
      aliases: ['Pôvodný názov', '원래 제목'],
    });
    executeSpy.mockRestore();
  });

  it('maps create command with title-only positional args', async () => {
    const executeSpy = await runCommand(['create', 'Title']);
    expect(executeSpy).toHaveBeenCalledWith('create_note', {
      title: 'Title',
    });
    executeSpy.mockRestore();
  });

  it('maps create command with --title flag', async () => {
    const executeSpy = await runCommand(['create', '--title', 'Flag Title']);
    expect(executeSpy).toHaveBeenCalledWith('create_note', {
      title: 'Flag Title',
    });
    executeSpy.mockRestore();
  });

  it('maps create command with content-only (--content)', async () => {
    const executeSpy = await runCommand(['create', '--content', 'Body']);
    expect(executeSpy).toHaveBeenCalledWith('create_note', {
      content: 'Body',
    });
    executeSpy.mockRestore();
  });

  it('maps create command with no args (bridge-side error)', async () => {
    const executeSpy = await runCommand(['create']);
    expect(executeSpy).toHaveBeenCalledWith('create_note', {});
    executeSpy.mockRestore();
  });

  it('maps create command with no args (bridge-side error)', async () => {
    const executeSpy = await runCommand(['create']);
    expect(executeSpy).toHaveBeenCalledWith('create_note', {});
    executeSpy.mockRestore();
  });

  it('maps read command to read_note', async () => {
    const executeSpy = await runCommand(['read', 'abc123', '--depth', '2']);
    expect(executeSpy).toHaveBeenCalledWith('read_note', { remId: 'abc123', depth: 2 });
    executeSpy.mockRestore();
  });

  it('passes through structured read content mode', async () => {
    const executeSpy = await runCommand(['read', 'abc123', '--content-mode', 'structured']);
    expect(executeSpy).toHaveBeenCalledWith('read_note', {
      remId: 'abc123',
      depth: 5,
      contentMode: 'structured',
    });
    executeSpy.mockRestore();
  });

  it('requests media metadata from read', async () => {
    const executeSpy = await runCommand(['read', 'abc123', '--include-media-metadata']);
    expect(executeSpy).toHaveBeenCalledWith('read_note', {
      remId: 'abc123',
      depth: 5,
      includeMediaMetadata: true,
    });
    executeSpy.mockRestore();
  });

  it('maps get-media and writes image bytes to the requested path', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'remnote-cli-media-'));
    tempDirs.push(dir);
    const outputPath = join(dir, 'image.png');
    const data = Buffer.from('89504e470d0a1a0a', 'hex').toString('base64');
    const executeSpy = await runCommand(
      [
        'get-media',
        'abc123',
        '--field',
        'text',
        '--media-id',
        'media_1234',
        '--output',
        outputPath,
        '--max-inline-bytes',
        '1024',
        '--force',
      ],
      { data, mimeType: 'image/png', sizeBytes: 8, mediaId: 'media_1234' }
    );

    expect(executeSpy).toHaveBeenCalledWith('get_media', {
      remId: 'abc123',
      field: 'text',
      mediaId: 'media_1234',
      maxInlineBytes: 1024,
    });
    expect(await readFile(outputPath)).toEqual(Buffer.from(data, 'base64'));
    executeSpy.mockRestore();
  });

  it('maps search command to search with content rendering options', async () => {
    const executeSpy = await runCommand([
      'search',
      'ml',
      '--content-mode',
      'markdown',
      '--depth',
      '1',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('search', {
      query: 'ml',
      limit: 50,
      contentMode: 'markdown',
      depth: 1,
    });
    executeSpy.mockRestore();
  });

  it('passes through search parent-id option', async () => {
    const executeSpy = await runCommand(['search', 'ml', '--parent-id', 'parentRemId123']);
    expect(executeSpy).toHaveBeenCalledWith('search', {
      query: 'ml',
      limit: 50,
      parentRemId: 'parentRemId123',
    });
    executeSpy.mockRestore();
  });

  it('passes through structured search content mode', async () => {
    const executeSpy = await runCommand(['search', 'folders', '--content-mode', 'structured']);
    expect(executeSpy).toHaveBeenCalledWith('search', {
      query: 'folders',
      limit: 50,
      contentMode: 'structured',
    });
    executeSpy.mockRestore();
  });

  it('passes through search cursor', async () => {
    const executeSpy = await runCommand(['search', 'folders', '--cursor', 'search:v1:id:2:hash']);
    expect(executeSpy).toHaveBeenCalledWith('search', {
      query: 'folders',
      limit: 50,
      cursor: 'search:v1:id:2:hash',
    });
    executeSpy.mockRestore();
  });

  it('maps search-by-tag command to search_by_tag with content rendering options', async () => {
    const executeSpy = await runCommand([
      'search-by-tag',
      '--tag-id',
      'daily-tag-rem-id',
      '--content-mode',
      'markdown',
      '--depth',
      '2',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('search_by_tag', {
      tagRemId: 'daily-tag-rem-id',
      limit: 50,
      contentMode: 'markdown',
      depth: 2,
    });
    executeSpy.mockRestore();
  });

  it('passes through structured search-by-tag content mode', async () => {
    const executeSpy = await runCommand([
      'search-by-tag',
      '--tag-id',
      'project-tag-rem-id',
      '--content-mode',
      'structured',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('search_by_tag', {
      tagRemId: 'project-tag-rem-id',
      limit: 50,
      contentMode: 'structured',
    });
    executeSpy.mockRestore();
  });

  it('passes through tagged search-by-tag result mode', async () => {
    const executeSpy = await runCommand([
      'search-by-tag',
      '--tag-id',
      'project-tag-rem-id',
      '--result-mode',
      'tagged',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('search_by_tag', {
      tagRemId: 'project-tag-rem-id',
      limit: 50,
      resultMode: 'tagged',
    });
    executeSpy.mockRestore();
  });

  it('passes through search-by-tag cursor and timeout', async () => {
    const executeSpy = await runCommand([
      'search-by-tag',
      '--tag-id',
      'project-tag-rem-id',
      '--cursor',
      'search_by_tag:v1:id:2:hash',
      '--timeout-ms',
      '30000',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('search_by_tag', {
      tagRemId: 'project-tag-rem-id',
      limit: 50,
      cursor: 'search_by_tag:v1:id:2:hash',
      timeoutMs: 30000,
    });
    executeSpy.mockRestore();
  });

  it('maps list-children command to list_children with traversal options', async () => {
    const executeSpy = await runCommand([
      'list-children',
      'parent123',
      '--limit',
      '25',
      '--view',
      'compact',
      '--ancestor-depth',
      '3',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('list_children', {
      parentRemId: 'parent123',
      limit: 25,
      view: 'compact',
      ancestorDepth: 3,
    });
    executeSpy.mockRestore();
  });

  it('maps list-children cursor pagination', async () => {
    const executeSpy = await runCommand([
      'list-children',
      'parent123',
      '--cursor',
      'list_children:v1:parent123:50:hash',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('list_children', {
      parentRemId: 'parent123',
      limit: 50,
      cursor: 'list_children:v1:parent123:50:hash',
    });
    executeSpy.mockRestore();
  });

  it('maps update command with --title flag', async () => {
    const executeSpy = await runCommand(['update', 'abc123', '--title', 'New Title']);
    expect(executeSpy).toHaveBeenCalledWith('update_note', {
      remId: 'abc123',
      title: 'New Title',
    });
    executeSpy.mockRestore();
  });

  it('maps update alias flags without requiring a title', async () => {
    const executeSpy = await runCommand([
      'update',
      'abc123',
      '--add-aliases',
      'New Alias',
      '日本語',
      '--remove-aliases',
      'Old Alias',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('update_note', {
      remId: 'abc123',
      addAliases: ['New Alias', '日本語'],
      removeAliases: ['Old Alias'],
    });
    executeSpy.mockRestore();
  });

  it('maps update --highlight and --clear-highlight to update_note payload', async () => {
    const highlightSpy = await runCommand(['update', 'abc123', '--highlight', '3']);
    expect(highlightSpy).toHaveBeenCalledWith('update_note', {
      remId: 'abc123',
      highlight: 3,
    });
    highlightSpy.mockRestore();

    const clearSpy = await runCommand(['update', 'abc123', '--clear-highlight']);
    expect(clearSpy).toHaveBeenCalledWith('update_note', {
      remId: 'abc123',
      highlight: null,
    });
    clearSpy.mockRestore();
  });

  it('maps update card hint options to update_note payload', async () => {
    const setSpy = await runCommand([
      'update',
      'abc123',
      '--front-card-hint',
      'Front clue',
      '--back-card-hint',
      'Back clue',
    ]);
    expect(setSpy).toHaveBeenCalledWith('update_note', {
      remId: 'abc123',
      frontCardHint: 'Front clue',
      backCardHint: 'Back clue',
    });
    setSpy.mockRestore();

    const clearSpy = await runCommand([
      'update',
      'abc123',
      '--clear-front-card-hint',
      '--clear-back-card-hint',
    ]);
    expect(clearSpy).toHaveBeenCalledWith('update_note', {
      remId: 'abc123',
      frontCardHint: null,
      backCardHint: null,
    });
    clearSpy.mockRestore();
  });

  it('maps update merge and rich text token options to update_note payload', async () => {
    const mergeSpy = await runCommand(['update', 'abc123', '--merge-from-rem-id', 'source456']);
    expect(mergeSpy).toHaveBeenCalledWith('update_note', {
      remId: 'abc123',
      mergeFromRemId: 'source456',
    });
    mergeSpy.mockRestore();

    const richSpy = await runCommand([
      'update',
      'abc123',
      '--rich-text-json',
      '[{"type":"text","value":"See "},{"type":"rem","remId":"target1"}]',
      '--rich-text-back-json',
      '[{"type":"text","value":"Answer"}]',
    ]);
    expect(richSpy).toHaveBeenCalledWith('update_note', {
      remId: 'abc123',
      richText: [
        { type: 'text', value: 'See ' },
        { type: 'rem', remId: 'target1' },
      ],
      richTextBack: [{ type: 'text', value: 'Answer' }],
    });
    richSpy.mockRestore();
  });

  it('maps insert-children to insert_children payload', async () => {
    const executeSpy = await runCommand([
      'insert-children',
      'parent123',
      '--content',
      'Inserted content',
      '--position',
      'first',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('insert_children', {
      parentRemId: 'parent123',
      content: 'Inserted content',
      position: 'first',
    });
    executeSpy.mockRestore();
  });

  it('maps insert-children --content-file before sibling to insert_children payload', async () => {
    const filePath = await createTempContentFile('Insert from file');
    const executeSpy = await runCommand([
      'insert-children',
      'parent123',
      '--content-file',
      filePath,
      '--position',
      'before',
      '--sibling-rem-id',
      'sibling123',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('insert_children', {
      parentRemId: 'parent123',
      content: 'Insert from file',
      position: 'before',
      siblingRemId: 'sibling123',
    });
    executeSpy.mockRestore();
  });

  it('maps replace-children --content-file to replace_children payload', async () => {
    const filePath = await createTempContentFile('Replace from file');
    const executeSpy = await runCommand([
      'replace-children',
      'parent123',
      '--content-file',
      filePath,
    ]);
    expect(executeSpy).toHaveBeenCalledWith('replace_children', {
      parentRemId: 'parent123',
      content: 'Replace from file',
    });
    executeSpy.mockRestore();
  });

  it('maps update-tags to update_tags payload', async () => {
    const executeSpy = await runCommand([
      'update-tags',
      'abc123',
      '--add-tag-ids',
      'tag1',
      'tag2',
      '--remove-tag-ids',
      'tag3',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('update_tags', {
      remId: 'abc123',
      addTagRemIds: ['tag1', 'tag2'],
      removeTagRemIds: ['tag3'],
    });
    executeSpy.mockRestore();
  });

  it('maps set-property --value to set_property payload', async () => {
    const executeSpy = await runCommand([
      'set-property',
      'abc123',
      '--tag-id',
      'tag1',
      '--property-id',
      'prop1',
      '--value',
      'People',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('set_property', {
      remId: 'abc123',
      tagRemId: 'tag1',
      propertyRemId: 'prop1',
      value: { kind: 'text', text: 'People' },
    });
    executeSpy.mockRestore();
  });

  it('maps set-property --rem-reference-id to set_property payload', async () => {
    const executeSpy = await runCommand([
      'set-property',
      'abc123',
      '--tag-id',
      'tag1',
      '--property-id',
      'prop1',
      '--rem-reference-id',
      'option1',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('set_property', {
      remId: 'abc123',
      tagRemId: 'tag1',
      propertyRemId: 'prop1',
      value: { kind: 'rem_reference', remId: 'option1' },
    });
    executeSpy.mockRestore();
  });

  it('maps set-property --rem-reference-alias-id to set_property payload', async () => {
    const executeSpy = await runCommand([
      'set-property',
      'abc123',
      '--tag-id',
      'tag1',
      '--property-id',
      'prop1',
      '--rem-reference-id',
      'target1',
      '--rem-reference-alias-id',
      'alias1',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('set_property', {
      remId: 'abc123',
      tagRemId: 'tag1',
      propertyRemId: 'prop1',
      value: { kind: 'rem_reference', remId: 'target1', aliasId: 'alias1' },
    });
    executeSpy.mockRestore();
  });

  it('maps set-property --clear to set_property payload', async () => {
    const executeSpy = await runCommand([
      'set-property',
      'abc123',
      '--tag-id',
      'tag1',
      '--property-id',
      'prop1',
      '--clear',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('set_property', {
      remId: 'abc123',
      tagRemId: 'tag1',
      propertyRemId: 'prop1',
      value: { kind: 'clear' },
    });
    executeSpy.mockRestore();
  });

  it('formats set-property text output', async () => {
    const executeSpy = vi.spyOn(McpServerClient.prototype, 'execute').mockResolvedValue({
      remId: 'abc123',
      propertyRemId: 'prop1',
      valueKind: 'rem_reference',
    });
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const program = createProgram('0.1.0-test');

    try {
      await program.parseAsync(
        [
          'node',
          'remnote-cli',
          '--text',
          'set-property',
          'abc123',
          '--tag-id',
          'tag1',
          '--property-id',
          'prop1',
          '--rem-reference-id',
          'option1',
        ],
        { from: 'node' }
      );

      expect(logSpy).toHaveBeenCalledWith('Set property: prop1 on abc123 (rem_reference)');
    } finally {
      logSpy.mockRestore();
      executeSpy.mockRestore();
    }
  });

  it('rejects set-property without a value option', async () => {
    const executeSpy = vi
      .spyOn(McpServerClient.prototype, 'execute')
      .mockResolvedValue({ ok: true });
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const originalExit = process.exit;
    process.exit = vi.fn() as never;
    const program = createProgram('0.1.0-test');

    try {
      await program.parseAsync(
        [
          'node',
          'remnote-cli',
          'set-property',
          'abc123',
          '--tag-id',
          'tag1',
          '--property-id',
          'prop1',
        ],
        { from: 'node' }
      );

      expect(executeSpy).not.toHaveBeenCalled();
      expect(errSpy).toHaveBeenCalledWith(
        expect.stringContaining('Provide exactly one of --value, --rem-reference-id, or --clear')
      );
      expect(process.exit).toHaveBeenCalledWith(1);
    } finally {
      process.exit = originalExit;
      logSpy.mockRestore();
      errSpy.mockRestore();
      executeSpy.mockRestore();
    }
  });

  it('rejects set-property with multiple value options', async () => {
    const executeSpy = vi
      .spyOn(McpServerClient.prototype, 'execute')
      .mockResolvedValue({ ok: true });
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const originalExit = process.exit;
    process.exit = vi.fn() as never;
    const program = createProgram('0.1.0-test');

    try {
      await program.parseAsync(
        [
          'node',
          'remnote-cli',
          'set-property',
          'abc123',
          '--tag-id',
          'tag1',
          '--property-id',
          'prop1',
          '--value',
          'People',
          '--clear',
        ],
        { from: 'node' }
      );

      expect(executeSpy).not.toHaveBeenCalled();
      expect(errSpy).toHaveBeenCalledWith(
        expect.stringContaining('Provide exactly one of --value, --rem-reference-id, or --clear')
      );
      expect(process.exit).toHaveBeenCalledWith(1);
    } finally {
      process.exit = originalExit;
      logSpy.mockRestore();
      errSpy.mockRestore();
      executeSpy.mockRestore();
    }
  });

  it('maps move-note to dry-run move_note by default', async () => {
    const executeSpy = await runCommand([
      'move-note',
      'rem123',
      '--new-parent-rem-id',
      'parent456',
      '--expected-old-parent-rem-id',
      'old-parent',
      '--ancestor-depth',
      '4',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('move_note', {
      remId: 'rem123',
      newParentRemId: 'parent456',
      dryRun: true,
      expectedOldParentRemId: 'old-parent',
      ancestorDepth: 4,
    });
    executeSpy.mockRestore();
  });

  it('maps move-note --apply with sibling position', async () => {
    const executeSpy = await runCommand([
      'move-note',
      'rem123',
      '--new-parent-rem-id',
      'parent456',
      '--position',
      'before',
      '--sibling-rem-id',
      'sibling789',
      '--apply',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('move_note', {
      remId: 'rem123',
      newParentRemId: 'parent456',
      dryRun: false,
      position: 'before',
      siblingRemId: 'sibling789',
    });
    executeSpy.mockRestore();
  });

  it('maps delete-note to dry-run delete_note by default', async () => {
    const executeSpy = await runCommand(['delete-note', 'rem123']);
    expect(executeSpy).toHaveBeenCalledWith('delete_note', {
      remId: 'rem123',
      dryRun: true,
    });
    executeSpy.mockRestore();
  });

  it('maps delete-note --apply with stale-context guards', async () => {
    const executeSpy = await runCommand([
      'delete-note',
      'rem123',
      '--apply',
      '--expected-title',
      'Old Title',
      '--expected-descendant-count',
      '3',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('delete_note', {
      remId: 'rem123',
      dryRun: false,
      expectedTitle: 'Old Title',
      expectedDescendantCount: 3,
    });
    executeSpy.mockRestore();
  });

  it('maps set-rem-features flags to set_rem_features payload', async () => {
    const executeSpy = await runCommand([
      'set-rem-features',
      'rem123',
      '--extra-card-detail',
      '--todo-status',
      'finished',
      '--code-language',
      'typescript',
      '--quote',
      '--no-list-item',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('set_rem_features', {
      remId: 'rem123',
      isExtraCardDetail: true,
      todoStatus: 'finished',
      codeLanguage: 'typescript',
      isQuote: true,
      isListItem: false,
    });
    executeSpy.mockRestore();
  });

  it('maps set-rem-features multiple-choice flags to set_rem_features payload', async () => {
    const mcSpy = await runCommand(['set-rem-features', 'rem123', '--multiple-choice']);
    expect(mcSpy).toHaveBeenCalledWith('set_rem_features', {
      remId: 'rem123',
      multipleChoice: true,
    });
    mcSpy.mockRestore();

    const optionSpy = await runCommand([
      'set-rem-features',
      'rem123',
      '--card-item',
      '--multiple-choice-correct',
    ]);
    expect(optionSpy).toHaveBeenCalledWith('set_rem_features', {
      remId: 'rem123',
      isCardItem: true,
      multipleChoiceCorrectAnswer: true,
    });
    optionSpy.mockRestore();

    const clearSpy = await runCommand([
      'set-rem-features',
      'rem123',
      '--no-multiple-choice',
      '--no-card-item',
      '--no-multiple-choice-correct',
    ]);
    expect(clearSpy).toHaveBeenCalledWith('set_rem_features', {
      remId: 'rem123',
      multipleChoice: false,
      isCardItem: false,
      multipleChoiceCorrectAnswer: false,
    });
    clearSpy.mockRestore();
  });

  it('maps set-rem-features clear flags to null payloads', async () => {
    const executeSpy = await runCommand([
      'set-rem-features',
      'rem123',
      '--no-extra-card-detail',
      '--clear-code',
      '--clear-template',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('set_rem_features', {
      remId: 'rem123',
      isExtraCardDetail: false,
      codeLanguage: null,
      templateRemId: null,
    });
    executeSpy.mockRestore();
  });

  it('maps create-table columns and parent to create_table', async () => {
    const executeSpy = await runCommand([
      'create-table',
      'Projects',
      '--parent-id',
      'parent-1',
      '--column',
      'Status:text',
      '--column',
      'Score',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('create_table', {
      title: 'Projects',
      parentRemId: 'parent-1',
      columns: [{ name: 'Status', type: 'text' }, { name: 'Score' }],
    });
    executeSpy.mockRestore();
  });

  it('maps create-table-row values JSON to create_table_row', async () => {
    const executeSpy = await runCommand([
      'create-table-row',
      'table-1',
      '--title',
      'Row One',
      '--values-json',
      '{"prop-1":{"kind":"text","text":"Active"}}',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('create_table_row', {
      tableRemId: 'table-1',
      title: 'Row One',
      values: { 'prop-1': { kind: 'text', text: 'Active' } },
    });
    executeSpy.mockRestore();
  });

  it('maps manage-portal options to manage_portal', async () => {
    const executeSpy = await runCommand([
      'manage-portal',
      '--operation',
      'add',
      '--portal-id',
      'portal-1',
      '--rem-id',
      'rem-1',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('manage_portal', {
      operation: 'add',
      portalRemId: 'portal-1',
      remId: 'rem-1',
    });
    executeSpy.mockRestore();
  });

  it('maps create-link-rem to create_link_rem', async () => {
    const executeSpy = await runCommand([
      'create-link-rem',
      'https://example.com',
      '--title',
      'Example',
      '--parent-id',
      'parent-1',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('create_link_rem', {
      url: 'https://example.com',
      title: 'Example',
      parentRemId: 'parent-1',
    });
    executeSpy.mockRestore();
  });

  it('maps query-cards filters and fields to query_cards', async () => {
    const executeSpy = await runCommand([
      'query-cards',
      '--root-id',
      'root-1',
      '--study',
      'reviewed',
      '--fields',
      'remId,title',
      '--limit',
      '10',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('query_cards', {
      rootRemId: 'root-1',
      study: 'reviewed',
      fields: ['remId', 'title'],
      limit: 10,
    });
    executeSpy.mockRestore();
  });

  it('maps set-rich-text JSON to set_rich_text', async () => {
    const executeSpy = await runCommand([
      'set-rich-text',
      'rem-1',
      '--rich-text-json',
      '["plain ",{"i":"m","text":"bold","b":true}]',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('set_rich_text', {
      remId: 'rem-1',
      richText: ['plain ', { i: 'm', text: 'bold', b: true }],
    });
    executeSpy.mockRestore();
  });

  it('maps set-image-size rem and descendant modes to set_image_size', async () => {
    const executeSpy = await runCommand([
      'set-image-size',
      'rem-1',
      '--width',
      '300',
      '--height',
      '200',
      '--field',
      'backText',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('set_image_size', {
      remId: 'rem-1',
      field: 'backText',
      width: 300,
      height: 200,
    });
    executeSpy.mockRestore();

    const descendantSpy = await runCommand([
      'set-image-size',
      'root-1',
      '--scope',
      'descendants',
      '--widths',
      '100,200',
    ]);
    expect(descendantSpy).toHaveBeenCalledWith('set_image_size', {
      remId: 'root-1',
      scope: 'descendants',
      widths: [100, 200],
    });
    descendantSpy.mockRestore();
  });

  it('maps set-font-size and add-source to their bridge actions', async () => {
    const fontSpy = await runCommand(['set-font-size', 'rem-1', '--size', 'h2']);
    expect(fontSpy).toHaveBeenCalledWith('set_font_size', { remId: 'rem-1', size: 'H2' });
    fontSpy.mockRestore();

    const clearSpy = await runCommand(['set-font-size', 'rem-1', '--size', 'clear']);
    expect(clearSpy).toHaveBeenCalledWith('set_font_size', { remId: 'rem-1', size: null });
    clearSpy.mockRestore();

    const sourceSpy = await runCommand(['add-source', 'rem-1', 'pdf-1']);
    expect(sourceSpy).toHaveBeenCalledWith('add_source', { remId: 'rem-1', sourceRemId: 'pdf-1' });
    sourceSpy.mockRestore();
  });

  it('maps plan-preview, plan-apply, plan-verify, and plan-undo commands', async () => {
    const previewSpy = await runCommand([
      'plan-preview',
      'rem123',
      '--new-parent-id',
      'parent456',
      '--position',
      'after',
      '--sibling-rem-id',
      'sib789',
    ]);
    expect(previewSpy).toHaveBeenCalledWith('plan_preview', {
      remId: 'rem123',
      newParentRemId: 'parent456',
      position: 'after',
      siblingRemId: 'sib789',
    });
    previewSpy.mockRestore();

    const reorderOrderSpy = await runCommand([
      'plan-reorder',
      'parent123',
      '--order',
      'r3,r1,r2',
      '--subset-ids',
      'r1,r2,r3',
    ]);
    expect(reorderOrderSpy).toHaveBeenCalledWith('plan_preview', {
      action: 'reorder',
      parentRemId: 'parent123',
      order: ['r3', 'r1', 'r2'],
      subsetRemIds: ['r1', 'r2', 'r3'],
    });
    reorderOrderSpy.mockRestore();

    const reorderSortSpy = await runCommand([
      'plan-reorder',
      'parent123',
      '--sort-by',
      'property',
      '--direction',
      'desc',
      '--property-rem-id',
      'prop123',
    ]);
    expect(reorderSortSpy).toHaveBeenCalledWith('plan_preview', {
      action: 'reorder',
      parentRemId: 'parent123',
      sort: { by: 'property', direction: 'desc', propertyRemId: 'prop123' },
    });
    reorderSortSpy.mockRestore();

    const reorderExtraSortSpy = await runCommand([
      'plan-reorder',
      'parent123',
      '--sort-by',
      'extraCardDetail',
    ]);
    expect(reorderExtraSortSpy).toHaveBeenCalledWith('plan_preview', {
      action: 'reorder',
      parentRemId: 'parent123',
      sort: { by: 'extraCardDetail' },
    });
    reorderExtraSortSpy.mockRestore();

    const planId = '11111111-2222-4333-8444-555555555555';
    for (const [command, action] of [
      ['plan-apply', 'plan_apply'],
      ['plan-verify', 'plan_verify'],
      ['plan-undo', 'plan_undo'],
    ] as const) {
      const spy = await runCommand([command, planId]);
      expect(spy).toHaveBeenCalledWith(action, { planId });
      spy.mockRestore();
    }
  });

  it('maps set-document-status to dry-run set_document_status by default', async () => {
    const executeSpy = await runCommand([
      'set-document-status',
      'rem123',
      '--document',
      '--expected-old-rem-type',
      'concept',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('set_document_status', {
      remId: 'rem123',
      isDocument: true,
      dryRun: true,
      expectedOldRemType: 'concept',
    });
    executeSpy.mockRestore();
  });

  it('maps set-document-status --apply with --no-document', async () => {
    const executeSpy = await runCommand([
      'set-document-status',
      'rem123',
      '--no-document',
      '--apply',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('set_document_status', {
      remId: 'rem123',
      isDocument: false,
      dryRun: false,
    });
    executeSpy.mockRestore();
  });

  it('rejects set-document-status without an explicit target status', async () => {
    const executeSpy = vi
      .spyOn(McpServerClient.prototype, 'execute')
      .mockResolvedValue({ ok: true });
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const originalExit = process.exit;
    process.exit = vi.fn() as never;
    const program = createProgram('0.1.0-test');

    try {
      await program.parseAsync(['node', 'remnote-cli', 'set-document-status', 'rem123'], {
        from: 'node',
      });

      expect(executeSpy).not.toHaveBeenCalled();
      expect(errSpy).toHaveBeenCalledWith(
        expect.stringContaining('Provide --document or --no-document')
      );
      expect(process.exit).toHaveBeenCalledWith(1);
    } finally {
      process.exit = originalExit;
      logSpy.mockRestore();
      errSpy.mockRestore();
      executeSpy.mockRestore();
    }
  });

  it('maps journal command with positional content', async () => {
    const executeSpy = await runCommand([
      'journal',
      'Positional Entry',
      '--no-timestamp',
      '--tag-ids',
      'journal-tag-rem-id',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('append_journal', {
      content: 'Positional Entry',
      timestamp: false,
      tagRemIds: ['journal-tag-rem-id'],
    });
    executeSpy.mockRestore();
  });

  it('maps journal --content to append_journal', async () => {
    const executeSpy = await runCommand(['journal', '--content', 'Entry from flag']);
    expect(executeSpy).toHaveBeenCalledWith('append_journal', {
      content: 'Entry from flag',
      timestamp: true,
    });
    executeSpy.mockRestore();
  });

  it('maps journal --content-file to append_journal', async () => {
    const filePath = await createTempContentFile('Journal from file');
    const executeSpy = await runCommand(['journal', '--content-file', filePath]);
    expect(executeSpy).toHaveBeenCalledWith('append_journal', {
      content: 'Journal from file',
      timestamp: true,
    });
    executeSpy.mockRestore();
  });

  it('maps read-table command to read_table', async () => {
    const executeSpy = await runCommand(['read-table', '--title', 'My Table']);
    expect(executeSpy).toHaveBeenCalledWith('read_table', {
      tableTitle: 'My Table',
      limit: 50,
      offset: 0,
    });
    executeSpy.mockRestore();
  });

  it('maps read-table command with --limit option', async () => {
    const executeSpy = await runCommand(['read-table', '--title', 'My Table', '--limit', '20']);
    expect(executeSpy).toHaveBeenCalledWith('read_table', {
      tableTitle: 'My Table',
      limit: 20,
      offset: 0,
    });
    executeSpy.mockRestore();
  });

  it('maps read-table command with --offset option', async () => {
    const executeSpy = await runCommand(['read-table', '--title', 'My Table', '--offset', '10']);
    expect(executeSpy).toHaveBeenCalledWith('read_table', {
      tableTitle: 'My Table',
      limit: 50,
      offset: 10,
    });
    executeSpy.mockRestore();
  });

  it('maps read-table command with --properties filter', async () => {
    const executeSpy = await runCommand([
      'read-table',
      '--title',
      'My Table',
      '--properties',
      'Status,Priority',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('read_table', {
      tableTitle: 'My Table',
      limit: 50,
      offset: 0,
      propertyFilter: ['Status', 'Priority'],
    });
    executeSpy.mockRestore();
  });

  it('maps read-table command with Rem ID as table identifier', async () => {
    const executeSpy = await runCommand(['read-table', '--rem-id', 'abc123-rem-id']);
    expect(executeSpy).toHaveBeenCalledWith('read_table', {
      tableRemId: 'abc123-rem-id',
      limit: 50,
      offset: 0,
    });
    executeSpy.mockRestore();
  });

  it('maps read-table command with all options combined', async () => {
    const executeSpy = await runCommand([
      'read-table',
      '--title',
      'Table',
      '--limit',
      '10',
      '--offset',
      '5',
      '--properties',
      'Name',
    ]);
    expect(executeSpy).toHaveBeenCalledWith('read_table', {
      tableTitle: 'Table',
      limit: 10,
      offset: 5,
      propertyFilter: ['Name'],
    });
    executeSpy.mockRestore();
  });

  it('preserves \\n escapes inside inline JSON flags for set-rich-text, update, and create-table-row', async () => {
    const richSpy = await runCommand([
      'set-rich-text',
      'rem1',
      '--rich-text-json',
      '["Line 1\\nLine 2",{"i":"m","text":"bold","b":true}]',
    ]);
    expect(richSpy).toHaveBeenCalledWith('set_rich_text', {
      remId: 'rem1',
      richText: ['Line 1\nLine 2', { i: 'm', text: 'bold', b: true }],
    });
    richSpy.mockRestore();

    const updateSpy = await runCommand([
      'update',
      'rem1',
      '--rich-text-json',
      '[{"type":"text","value":"a\\nb"}]',
      '--rich-text-back-json',
      '[{"type":"text","value":"c\\nd"}]',
    ]);
    expect(updateSpy).toHaveBeenCalledWith('update_note', {
      remId: 'rem1',
      richText: [{ type: 'text', value: 'a\nb' }],
      richTextBack: [{ type: 'text', value: 'c\nd' }],
    });
    updateSpy.mockRestore();

    const rowSpy = await runCommand([
      'create-table-row',
      'tbl1',
      '--title',
      'Row',
      '--values-json',
      '{"p1":{"kind":"text","text":"line1\\nline2"}}',
    ]);
    expect(rowSpy).toHaveBeenCalledWith('create_table_row', {
      tableRemId: 'tbl1',
      title: 'Row',
      values: { p1: { kind: 'text', text: 'line1\nline2' } },
    });
    rowSpy.mockRestore();
  });

  it('forwards empty --expected-title on delete-note', async () => {
    const executeSpy = await runCommand(['delete-note', 'rem1', '--expected-title', '']);
    expect(executeSpy).toHaveBeenCalledWith('delete_note', {
      remId: 'rem1',
      dryRun: true,
      expectedTitle: '',
    });
    executeSpy.mockRestore();
  });

  it('rejects non-numeric trailing characters in --expected-descendant-count', async () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`process.exit:${String(code)}`);
    });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const program = createProgram('0.0.0');
    try {
      await expect(
        program.parseAsync(
          ['delete-note', 'rem1', '--apply', '--expected-descendant-count', '2abc'],
          { from: 'user' }
        )
      ).rejects.toThrow('process.exit:1');
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      exitSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });

  it('maps create-mcq single mode with options, rationales, correct index/text, explanation, and timeout', async () => {
    const spyIndex = await runCommand([
      'create-mcq',
      '--question',
      'Which planet is closest?',
      '--option',
      'Venus',
      '--option',
      'Mercury',
      '--rationale',
      '0:Second planet',
      '--rationale',
      '1:Innermost planet',
      '--correct-index',
      '1',
      '--parent-id',
      'parent-mcq',
      '--explanation',
      'Mnemonic text',
      '--front-card-hint',
      'Think innermost',
      '--timeout-ms',
      '90000',
    ]);
    expect(spyIndex).toHaveBeenCalledWith('create_multiple_choice', {
      question: 'Which planet is closest?',
      options: [
        { text: 'Venus', rationale: 'Second planet' },
        { text: 'Mercury', rationale: 'Innermost planet' },
      ],
      correctOption: 1,
      parentRemId: 'parent-mcq',
      explanation: 'Mnemonic text',
      frontCardHint: 'Think innermost',
      timeoutMs: 90000,
    });
    spyIndex.mockRestore();

    const spyText = await runCommand([
      'create-mcq',
      '--question',
      'Capital?',
      '--option',
      'Berlin',
      '--option',
      'Paris',
      '--correct-text',
      'Paris',
    ]);
    expect(spyText).toHaveBeenCalledWith('create_multiple_choice', {
      question: 'Capital?',
      options: [{ text: 'Berlin' }, { text: 'Paris' }],
      correctOption: 'Paris',
    });
    spyText.mockRestore();
  });

  it('runs create-mcq --file sequentially, continues past item failures, and reports created/failures', async () => {
    const filePath = await createTempContentFile(
      JSON.stringify([
        {
          question: 'Q1?',
          options: [{ text: 'A' }, { text: 'B' }],
          correctOption: 1,
        },
        {
          question: 'Bad Q?',
          options: [{ text: 'Only' }],
          correctOption: 0,
        },
        {
          question: 'Q3?',
          options: [{ text: 'X' }, { text: 'Y' }],
          correctOption: 'Y',
          parentRemId: 'override-parent',
        },
      ])
    );

    const calls: Array<{ action: string; payload: Record<string, unknown> }> = [];
    const executeSpy = vi
      .spyOn(McpServerClient.prototype, 'execute')
      .mockImplementation(async (action, payload) => {
        calls.push({ action, payload });
        if (payload.question === 'Bad Q?') {
          throw new Error('options must contain at least 2 entries');
        }
        return {
          questionRemId: `id-${String(payload.question)}`,
          title: String(payload.question),
          optionRemIds: ['o1', 'o2'],
          correctOptionId: 'o1',
          correctOptionText: 'ok',
        };
      });
    const logs: string[] = [];
    const logSpy = vi.spyOn(console, 'log').mockImplementation((msg) => {
      logs.push(String(msg));
    });
    const previousExitCode = process.exitCode;
    process.exitCode = undefined;

    try {
      const program = createProgram('0.1.0-test');
      await program.parseAsync(
        ['node', 'remnote-cli', 'create-mcq', '--file', filePath, '--parent-id', 'default-parent'],
        { from: 'node' }
      );

      expect(calls).toHaveLength(3);
      expect(calls[0].payload.parentRemId).toBe('default-parent');
      expect(calls[2].payload.parentRemId).toBe('override-parent');

      const parsed = JSON.parse(logs.join('\n')) as {
        total: number;
        succeeded: number;
        failed: number;
        created: Array<{ index: number; questionRemId: string }>;
        failures: Array<{ index: number; question?: string; error: string }>;
      };
      expect(parsed.total).toBe(3);
      expect(parsed.succeeded).toBe(2);
      expect(parsed.failed).toBe(1);
      expect(parsed.created.map((c) => c.index)).toEqual([0, 2]);
      expect(parsed.failures).toEqual([
        { index: 1, question: 'Bad Q?', error: 'options must contain at least 2 entries' },
      ]);
      expect(process.exitCode).toBe(1);
    } finally {
      process.exitCode = previousExitCode;
      executeSpy.mockRestore();
      logSpy.mockRestore();
    }
  });

  it('validates create-mcq --file --dry-run locally without calling execute', async () => {
    const filePath = await createTempContentFile(
      JSON.stringify([
        {
          question: 'Valid Q?',
          options: [{ text: 'A' }, { text: 'B' }],
          correctOption: 1,
          frontCardHint: 'Hint ok',
        },
        {
          question: 'Invalid backCardHint?',
          options: [{ text: 'A' }, { text: 'B' }],
          correctOption: 0,
          backCardHint: 'nope',
        },
        {
          question: 'Dup?',
          options: [{ text: 'Same' }, { text: ' Same ' }],
          correctOption: 0,
        },
      ])
    );

    const executeSpy = vi.spyOn(McpServerClient.prototype, 'execute');
    const logs: string[] = [];
    const logSpy = vi.spyOn(console, 'log').mockImplementation((msg) => {
      logs.push(String(msg));
    });
    const previousExitCode = process.exitCode;
    process.exitCode = undefined;

    try {
      const program = createProgram('0.1.0-test');
      await program.parseAsync(
        ['node', 'remnote-cli', 'create-mcq', '--file', filePath, '--dry-run'],
        { from: 'node' }
      );

      expect(executeSpy).not.toHaveBeenCalled();
      const parsed = JSON.parse(logs.join('\n')) as {
        dryRun: boolean;
        total: number;
        valid: number;
        invalid: number;
        items: Array<{ index: number; valid: boolean; error?: string }>;
      };
      expect(parsed.dryRun).toBe(true);
      expect(parsed.total).toBe(3);
      expect(parsed.valid).toBe(1);
      expect(parsed.invalid).toBe(2);
      expect(parsed.items[0].valid).toBe(true);
      expect(parsed.items[1].valid).toBe(false);
      expect(parsed.items[2].valid).toBe(false);
      expect(process.exitCode).toBe(1);
    } finally {
      process.exitCode = previousExitCode;
      executeSpy.mockRestore();
      logSpy.mockRestore();
    }
  });

  it('maps get-daily-doc options to get_daily_doc', async () => {
    const spy = await runCommand([
      'get-daily-doc',
      '--date',
      '2026-12-21',
      '--depth',
      '2',
      '--content-mode',
      'structured',
      '--view',
      'full',
      '--ancestor-depth',
      '1',
      '--child-limit',
      '25',
      '--max-content-length',
      '5000',
      '--include-media-metadata',
      '--timeout-ms',
      '45000',
    ]);
    expect(spy).toHaveBeenCalledWith('get_daily_doc', {
      date: '2026-12-21',
      depth: 2,
      contentMode: 'structured',
      view: 'full',
      ancestorDepth: 1,
      childLimit: 25,
      maxContentLength: 5000,
      includeMediaMetadata: true,
      timeoutMs: 45000,
    });
    spy.mockRestore();
  });

  it('maps create-mcq --tag-ids to tagRemIds in single mode', async () => {
    const spy = await runCommand([
      'create-mcq',
      '--question',
      'Tagged Q?',
      '--option',
      'Yes',
      '--option',
      'No',
      '--correct-index',
      '0',
      '--tag-ids',
      'tag-a',
      'tag-b',
    ]);
    expect(spy).toHaveBeenCalledWith('create_multiple_choice', {
      question: 'Tagged Q?',
      options: [{ text: 'Yes' }, { text: 'No' }],
      correctOption: 0,
      tagRemIds: ['tag-a', 'tag-b'],
    });
    spy.mockRestore();
  });

  it('validates create-table-rows --file --dry-run locally without calling execute', async () => {
    const filePath = await createTempContentFile(
      JSON.stringify([
        { title: 'Valid Row', values: { col1: { kind: 'text', text: 'Ok' } } },
        { title: '' },
        { title: 'Bad Value', values: { col1: { kind: 'nope' } } },
      ])
    );

    const executeSpy = vi.spyOn(McpServerClient.prototype, 'execute');
    const logs: string[] = [];
    const logSpy = vi.spyOn(console, 'log').mockImplementation((msg) => {
      logs.push(String(msg));
    });
    const previousExitCode = process.exitCode;
    process.exitCode = undefined;

    try {
      const program = createProgram('0.1.0-test');
      await program.parseAsync(
        ['node', 'remnote-cli', 'create-table-rows', 'tbl-1', '--file', filePath, '--dry-run'],
        { from: 'node' }
      );

      expect(executeSpy).not.toHaveBeenCalled();
      const parsed = JSON.parse(logs.join('\n')) as {
        dryRun: boolean;
        tableRemId: string;
        total: number;
        valid: number;
        invalid: number;
        items: Array<{ index: number; valid: boolean }>;
      };
      expect(parsed.dryRun).toBe(true);
      expect(parsed.tableRemId).toBe('tbl-1');
      expect(parsed.total).toBe(3);
      expect(parsed.valid).toBe(1);
      expect(parsed.invalid).toBe(2);
      expect(parsed.items.map((i) => i.valid)).toEqual([true, false, false]);
      expect(process.exitCode).toBe(1);
    } finally {
      process.exitCode = previousExitCode;
      executeSpy.mockRestore();
      logSpy.mockRestore();
    }
  });

  it('runs create-table-rows --file sequentially and continues past per-item failures', async () => {
    const filePath = await createTempContentFile(
      JSON.stringify([
        { title: 'Row 1', values: { col1: { kind: 'text', text: 'First' } } },
        { title: 'Bad Row', values: { missingProp: { kind: 'text', text: 'Oops' } } },
        { title: 'Row 3', parentRemId: 'custom-parent' },
      ])
    );

    const calls: Array<{ action: string; payload: Record<string, unknown> }> = [];
    const executeSpy = vi
      .spyOn(McpServerClient.prototype, 'execute')
      .mockImplementation(async (action, payload) => {
        calls.push({ action, payload });
        if (payload.title === 'Bad Row') {
          throw new Error('Property missingProp does not belong to table tbl-1');
        }
        return {
          remId: `row-${String(payload.title)}`,
          title: String(payload.title),
          tableRemId: String(payload.tableRemId),
          propertyIds: [],
        };
      });
    const logs: string[] = [];
    const logSpy = vi.spyOn(console, 'log').mockImplementation((msg) => {
      logs.push(String(msg));
    });
    const previousExitCode = process.exitCode;
    process.exitCode = undefined;

    try {
      const program = createProgram('0.1.0-test');
      await program.parseAsync(
        [
          'node',
          'remnote-cli',
          'create-table-rows',
          'tbl-1',
          '--file',
          filePath,
          '--parent-id',
          'default-parent',
          '--timeout-ms',
          '90000',
        ],
        { from: 'node' }
      );

      expect(calls).toHaveLength(3);
      expect(calls[0].action).toBe('create_table_row');
      expect(calls[0].payload.tableRemId).toBe('tbl-1');
      expect(calls[0].payload.parentRemId).toBe('default-parent');
      expect(calls[0].payload.timeoutMs).toBe(90000);
      expect(calls[2].payload.parentRemId).toBe('custom-parent');

      const parsed = JSON.parse(logs.join('\n')) as {
        total: number;
        succeeded: number;
        failed: number;
        created: Array<{ index: number }>;
        failures: Array<{ index: number; title?: string; error: string }>;
      };
      expect(parsed.total).toBe(3);
      expect(parsed.succeeded).toBe(2);
      expect(parsed.failed).toBe(1);
      expect(parsed.created.map((c) => c.index)).toEqual([0, 2]);
      expect(parsed.failures).toEqual([
        {
          index: 1,
          title: 'Bad Row',
          error: 'Property missingProp does not belong to table tbl-1',
        },
      ]);
      expect(process.exitCode).toBe(1);
    } finally {
      process.exitCode = previousExitCode;
      executeSpy.mockRestore();
      logSpy.mockRestore();
    }
  });

  it('maps read-table --schema-only and --timeout-ms to read_table', async () => {
    const spy = await runCommand([
      'read-table',
      '--rem-id',
      'tbl-huge',
      '--schema-only',
      '--timeout-ms',
      '90000',
    ]);
    expect(spy).toHaveBeenCalledWith('read_table', {
      limit: 50,
      offset: 0,
      tableRemId: 'tbl-huge',
      schemaOnly: true,
      timeoutMs: 90000,
    });
    spy.mockRestore();
  });

  it('maps set-property --literal --timeout-ms to set_property', async () => {
    const spy = await runCommand([
      'set-property',
      'rem-1',
      '--tag-id',
      'tag-1',
      '--property-id',
      'prop-1',
      '--value',
      'Fill ______',
      '--literal',
      '--timeout-ms',
      '75000',
    ]);
    expect(spy).toHaveBeenCalledWith('set_property', {
      remId: 'rem-1',
      tagRemId: 'tag-1',
      propertyRemId: 'prop-1',
      value: { kind: 'text', text: 'Fill ______', literal: true },
      timeoutMs: 75000,
    });
    spy.mockRestore();
  });

  it('runs create-table-rows --skip-existing and --progress without duplicating existing titles', async () => {
    const filePath = await createTempContentFile(
      JSON.stringify([{ title: 'Existing Row' }, { title: 'New Row' }, { title: 'New Row' }])
    );
    const calls: Array<{ action: string; payload: Record<string, unknown> }> = [];
    const executeSpy = vi
      .spyOn(McpServerClient.prototype, 'execute')
      .mockImplementation(async (action, payload) => {
        calls.push({ action, payload });
        if (action === 'list_children') {
          return {
            children: [{ remId: 'old-1', title: 'Existing Row', remType: 'text' }],
            hasMore: false,
            totalChildren: 1,
          };
        }
        return {
          remId: 'new-1',
          title: String(payload.title),
          tableRemId: String(payload.tableRemId),
          propertyIds: [],
        };
      });
    const logs: string[] = [];
    const stderrLines: string[] = [];
    const logSpy = vi.spyOn(console, 'log').mockImplementation((msg) => {
      logs.push(String(msg));
    });
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      stderrLines.push(String(chunk));
      return true;
    });

    try {
      const program = createProgram('0.1.0-test');
      await program.parseAsync(
        [
          'node',
          'remnote-cli',
          'create-table-rows',
          'tbl-1',
          '--file',
          filePath,
          '--skip-existing',
          '--progress',
        ],
        { from: 'node' }
      );

      expect(calls.map((c) => c.action)).toEqual(['list_children', 'create_table_row']);
      expect(ListChildrenSchema.parse(calls[0].payload)).toMatchObject({
        parentRemId: 'tbl-1',
        limit: 150,
        view: 'compact',
      });
      const parsed = JSON.parse(logs.join('\n')) as {
        total: number;
        succeeded: number;
        skipped: number;
        failed: number;
        skippedItems: Array<{ index: number; title: string; reason: string }>;
      };
      expect(parsed.total).toBe(3);
      expect(parsed.succeeded).toBe(1);
      expect(parsed.skipped).toBe(2);
      expect(parsed.failed).toBe(0);
      expect(parsed.skippedItems.map((i) => i.index)).toEqual([0, 2]);
      expect(stderrLines.join('')).toContain('[1/3] Existing Row skipped');
      expect(stderrLines.join('')).toContain('[2/3] New Row ok');
      expect(stderrLines.join('')).toContain('[3/3] New Row skipped');
    } finally {
      executeSpy.mockRestore();
      logSpy.mockRestore();
      stderrSpy.mockRestore();
    }
  });

  it('validates and runs set-properties --file over a single session', async () => {
    const dryFile = await createTempContentFile(
      JSON.stringify([
        {
          remId: 'r1',
          propertyRemId: 'p1',
          value: { kind: 'text', text: '______', literal: true },
        },
        { remId: '', propertyRemId: 'p1', value: { kind: 'clear' } },
      ])
    );
    const executeSpy = vi
      .spyOn(McpServerClient.prototype, 'execute')
      .mockImplementation(async (action, payload) => {
        if (payload.remId === 'r-fail') throw new Error('Note not found: r-fail');
        return {
          remId: String(payload.remId),
          tagRemId: String(payload.tagRemId),
          propertyRemId: String(payload.propertyRemId),
          valueKind: (payload.value as { kind: string }).kind,
        };
      });
    const logs: string[] = [];
    const stderrLines: string[] = [];
    const logSpy = vi.spyOn(console, 'log').mockImplementation((msg) => {
      logs.push(String(msg));
    });
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      stderrLines.push(String(chunk));
      return true;
    });
    const previousExitCode = process.exitCode;
    process.exitCode = undefined;

    try {
      const dryProgram = createProgram('0.1.0-test');
      await dryProgram.parseAsync(
        ['node', 'remnote-cli', 'set-properties', '--file', dryFile, '--tag-id', 't1', '--dry-run'],
        { from: 'node' }
      );
      expect(executeSpy).not.toHaveBeenCalled();
      const dryParsed = JSON.parse(logs.join('\n')) as { valid: number; invalid: number };
      expect(dryParsed.valid).toBe(1);
      expect(dryParsed.invalid).toBe(1);
      expect(process.exitCode).toBe(1);

      logs.length = 0;
      process.exitCode = undefined;
      const liveFile = await createTempContentFile(
        JSON.stringify([
          { remId: 'r1', propertyRemId: 'p1', value: { kind: 'text', text: 'Ok', literal: true } },
          { remId: 'r-fail', propertyRemId: 'p1', value: { kind: 'clear' } },
          {
            remId: 'r3',
            tagRemId: 't-override',
            propertyRemId: 'p2',
            value: { kind: 'rem_reference', remId: 'opt1' },
          },
        ])
      );
      const liveProgram = createProgram('0.1.0-test');
      await liveProgram.parseAsync(
        [
          'node',
          'remnote-cli',
          'set-properties',
          '--file',
          liveFile,
          '--tag-id',
          't-default',
          '--progress',
          '--timeout-ms',
          '90000',
        ],
        { from: 'node' }
      );
      expect(executeSpy).toHaveBeenCalledTimes(3);
      expect(executeSpy).toHaveBeenNthCalledWith(1, 'set_property', {
        remId: 'r1',
        tagRemId: 't-default',
        propertyRemId: 'p1',
        value: { kind: 'text', text: 'Ok', literal: true },
        timeoutMs: 90000,
      });
      expect(executeSpy).toHaveBeenNthCalledWith(3, 'set_property', {
        remId: 'r3',
        tagRemId: 't-override',
        propertyRemId: 'p2',
        value: { kind: 'rem_reference', remId: 'opt1' },
        timeoutMs: 90000,
      });
      const liveParsed = JSON.parse(logs.join('\n')) as { succeeded: number; failed: number };
      expect(liveParsed.succeeded).toBe(2);
      expect(liveParsed.failed).toBe(1);
      expect(stderrLines.join('')).toContain('[1/3] r1.p1 ok');
      expect(stderrLines.join('')).toContain('[2/3] r-fail.p1 failed');
      expect(process.exitCode).toBe(1);
    } finally {
      process.exitCode = previousExitCode;
      executeSpy.mockRestore();
      logSpy.mockRestore();
      stderrSpy.mockRestore();
    }
  });

  it('maps referencing-rems command to get_referencing_rems', async () => {
    const spy = await runCommand([
      'referencing-rems',
      'TKyDmwhgXK54YDW1f',
      '--tag-id',
      'H6heo9CTT0aJL3v8v',
      '--parent-id',
      'row-1',
      '--self-only',
      '--limit',
      '20',
      '--offset',
      '5',
      '--view',
      'full',
      '--timeout-ms',
      '45000',
    ]);
    expect(spy).toHaveBeenCalledWith('get_referencing_rems', {
      remId: 'TKyDmwhgXK54YDW1f',
      tagRemId: 'H6heo9CTT0aJL3v8v',
      parentRemId: 'row-1',
      includeParentTagged: false,
      limit: 20,
      offset: 5,
      view: 'full',
      timeoutMs: 45000,
    });
    spy.mockRestore();
  });
});
