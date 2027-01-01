/**
 * Tools unit tests
 * Tests for MCP tool registration and handler logic
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  registerAllTools,
  CREATE_NOTE_TOOL,
  SEARCH_TOOL,
  SEARCH_BY_TAG_TOOL,
  READ_NOTE_TOOL,
  GET_DAILY_DOC_TOOL,
  GET_MEDIA_TOOL,
  UPDATE_NOTE_TOOL,
  SET_DOCUMENT_STATUS_TOOL,
  LIST_CHILDREN_TOOL,
  INSERT_CHILDREN_TOOL,
  MOVE_NOTE_TOOL,
  REPLACE_CHILDREN_TOOL,
  UPDATE_TAGS_TOOL,
  SET_PROPERTY_TOOL,
  APPEND_JOURNAL_TOOL,
  PLAYBOOK_TOOL,
  STATUS_TOOL,
  READ_TABLE_TOOL,
  ALL_TOOLS,
} from '../../src/tools/index.js';
import { WebSocketServer } from '../../src/websocket-server.js';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/ajv';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import {
  validCreateNoteInput,
  validSearchInput,
  validSearchByTagInput,
  validReadNoteInput,
  validUpdateNoteInput,
  validSetDocumentStatusInput,
  validInsertChildrenInput,
  validReplaceChildrenInput,
  validUpdateTagsInput,
  validSetPropertyInput,
  validAppendJournalInput,
  validReadTableInput,
  sampleMutatingResult,
  sampleNoteResult,
  sampleSearchResults,
  sampleStatusResult,
  sampleTableResult,
} from '../helpers/fixtures.js';
import { createMockLogger } from '../setup.js';

// Mock MCP Server
class MockMCPServer {
  private handlers = new Map<unknown, (request: unknown) => Promise<unknown>>();

  setRequestHandler(schema: unknown, handler: (request: unknown) => Promise<unknown>) {
    this.handlers.set(schema, handler);
  }

  async callHandler(schema: unknown, request: unknown): Promise<unknown> {
    const handler = this.handlers.get(schema);
    if (!handler) {
      throw new Error(`No handler registered for schema`);
    }
    return handler(request);
  }

  hasHandler(schema: unknown): boolean {
    return this.handlers.has(schema);
  }
}

type ToolSuccessResult = {
  content: { type: string; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

function expectStructuredToolResult(result: ToolSuccessResult, expected: Record<string, unknown>) {
  expect(result.isError).toBeUndefined();
  expect(result.content).toHaveLength(1);
  expect(result.content[0].type).toBe('text');
  expect(JSON.parse(result.content[0].text)).toEqual(expected);
  expect(result.structuredContent).toEqual(expected);
}

describe('Tool Definitions', () => {
  it('should advertise OpenAI-compatible top-level input schemas', () => {
    // OpenAI/Codex rejects MCP tool input schemas with top-level JSON Schema
    // composition keywords. Keep runtime-only constraints in Zod schemas instead.
    const disallowedTopLevelKeywords = ['anyOf', 'oneOf', 'allOf', 'enum', 'not'];

    for (const tool of ALL_TOOLS) {
      const schema = tool.inputSchema as Record<string, unknown>;

      expect(schema.type, `${tool.name} inputSchema.type`).toBe('object');
      expect(schema.properties, `${tool.name} inputSchema.properties`).toBeDefined();
      for (const keyword of disallowedTopLevelKeywords) {
        expect(schema, `${tool.name} inputSchema top-level ${keyword}`).not.toHaveProperty(keyword);
      }
    }
  });

  it('should have correct name for CREATE_NOTE_TOOL', () => {
    expect(CREATE_NOTE_TOOL.name).toBe('remnote_create_note');
  });

  it('should allow optional title field for CREATE_NOTE_TOOL', () => {
    expect(CREATE_NOTE_TOOL.inputSchema.required).not.toContain('title');
  });

  it('should advertise exact tag Rem IDs for CREATE_NOTE_TOOL', () => {
    const properties = CREATE_NOTE_TOOL.inputSchema.properties as Record<string, unknown>;
    expect(properties.tagRemIds).toBeDefined();
    expect(properties.tags).toBeUndefined();
  });

  it('should advertise optional asDocument for CREATE_NOTE_TOOL', () => {
    const properties = CREATE_NOTE_TOOL.inputSchema.properties as Record<string, unknown>;
    expect(properties.asDocument).toBeDefined();
  });

  it('should advertise alias writes for create and update tools', () => {
    const createProperties = CREATE_NOTE_TOOL.inputSchema.properties as Record<string, unknown>;
    const updateProperties = UPDATE_NOTE_TOOL.inputSchema.properties as Record<string, unknown>;
    expect(createProperties.aliases).toBeDefined();
    expect(updateProperties.addAliases).toBeDefined();
    expect(updateProperties.removeAliases).toBeDefined();
    expect(UPDATE_NOTE_TOOL.inputSchema.required).toEqual(['remId']);
  });

  it('should have correct name for SEARCH_TOOL', () => {
    expect(SEARCH_TOOL.name).toBe('remnote_search');
  });

  it('should have required query field for SEARCH_TOOL', () => {
    expect(SEARCH_TOOL.inputSchema.required).toContain('query');
  });

  it('should have correct name for SEARCH_BY_TAG_TOOL', () => {
    expect(SEARCH_BY_TAG_TOOL.name).toBe('remnote_search_by_tag');
  });

  it('should have required tagRemId field for SEARCH_BY_TAG_TOOL', () => {
    expect(SEARCH_BY_TAG_TOOL.inputSchema.required).toContain('tagRemId');
    expect(SEARCH_BY_TAG_TOOL.inputSchema.properties).toHaveProperty('tagRemId');
    expect(SEARCH_BY_TAG_TOOL.inputSchema.properties).toHaveProperty('resultMode');
    expect(SEARCH_BY_TAG_TOOL.inputSchema.properties).not.toHaveProperty('tag');
  });

  it('should advertise direct tag-match metadata for SEARCH_BY_TAG_TOOL', () => {
    const resultProps = ((
      SEARCH_BY_TAG_TOOL.outputSchema.properties.results as {
        items?: { properties?: Record<string, unknown> };
      }
    ).items?.properties ?? {}) as Record<string, unknown>;

    expect(resultProps).toHaveProperty('matchedRems');
    expect(resultProps).toHaveProperty('contextRemId');
    expect(resultProps).toHaveProperty('contextTitle');
    expect(resultProps).toHaveProperty('contextReason');
  });

  it('should advertise structured search content mode and contentStructured output', () => {
    const contentMode = (
      SEARCH_TOOL.inputSchema.properties.contentMode as {
        enum?: string[];
      }
    ).enum;
    const searchResultProps = ((
      SEARCH_TOOL.outputSchema.properties.results as {
        items?: { properties?: Record<string, unknown> };
      }
    ).items?.properties ?? {}) as Record<string, unknown>;

    expect(contentMode).toContain('structured');
    expect(searchResultProps.contentStructured).toBeDefined();
  });

  it('should advertise structured child nodes with optional children arrays', () => {
    const searchResultProps = ((
      SEARCH_TOOL.outputSchema.properties.results as {
        items?: { properties?: Record<string, unknown> };
      }
    ).items?.properties ?? {}) as Record<string, unknown>;
    const searchChildSchema = (
      searchResultProps.contentStructured as {
        items?: { properties?: Record<string, unknown>; required?: string[] };
      }
    ).items;
    const readProps = (READ_NOTE_TOOL.outputSchema.properties ?? {}) as Record<string, unknown>;
    const readChildSchema = (
      readProps.contentStructured as {
        items?: { properties?: Record<string, unknown>; required?: string[] };
      }
    ).items;

    for (const schema of [searchChildSchema, readChildSchema]) {
      expect(schema?.properties).toHaveProperty('children');
      expect(schema?.required).toEqual(['remId', 'title', 'headline', 'remType']);
      expect(schema?.required).not.toContain('children');
    }

    const leaf = {
      remId: 'leaf-rem-id',
      title: 'Leaf',
      headline: 'Leaf',
      remType: 'text',
    };
    const validator = new AjvJsonSchemaValidator();

    expect(
      validator.getValidator(SEARCH_TOOL.outputSchema)({
        results: [{ contentStructured: [leaf] }],
      }).valid
    ).toBe(true);
    expect(
      validator.getValidator(READ_NOTE_TOOL.outputSchema)({
        contentStructured: [leaf],
      }).valid
    ).toBe(true);
  });

  it('should advertise cursor paging for SEARCH_TOOL and SEARCH_BY_TAG_TOOL', () => {
    const outputProps = SEARCH_TOOL.outputSchema.properties as Record<string, unknown>;
    const searchByTagOutputProps = SEARCH_BY_TAG_TOOL.outputSchema.properties as Record<
      string,
      unknown
    >;

    expect(SEARCH_TOOL.inputSchema.properties).toHaveProperty('cursor');
    expect(SEARCH_BY_TAG_TOOL.inputSchema.properties).toHaveProperty('cursor');
    expect(SEARCH_BY_TAG_TOOL.inputSchema.properties).toHaveProperty('timeoutMs');
    expect(outputProps).toHaveProperty('hasMore');
    expect(outputProps).toHaveProperty('nextCursor');
    expect(outputProps).toHaveProperty('truncated');
    expect(outputProps).toHaveProperty('truncationReason');
    expect(searchByTagOutputProps).toHaveProperty('hasMore');
    expect(searchByTagOutputProps).toHaveProperty('nextCursor');
    expect(searchByTagOutputProps).toHaveProperty('truncated');
    expect(searchByTagOutputProps).toHaveProperty('truncationReason');
  });

  it('should not advertise detail in search/read output schemas', () => {
    const searchResultProps = ((
      SEARCH_TOOL.outputSchema.properties.results as {
        items?: { properties?: Record<string, unknown> };
      }
    ).items?.properties ?? {}) as Record<string, unknown>;
    const readProps = (READ_NOTE_TOOL.outputSchema.properties ?? {}) as Record<string, unknown>;

    expect(searchResultProps.detail).toBeUndefined();
    expect(readProps.detail).toBeUndefined();
  });

  it('should advertise parent context fields in search/read output schemas', () => {
    const searchResultProps = ((
      SEARCH_TOOL.outputSchema.properties.results as {
        items?: { properties?: Record<string, unknown> };
      }
    ).items?.properties ?? {}) as Record<string, unknown>;
    const readProps = (READ_NOTE_TOOL.outputSchema.properties ?? {}) as Record<string, unknown>;

    expect(searchResultProps.parentRemId).toBeDefined();
    expect(searchResultProps.parentTitle).toBeDefined();
    expect(searchResultProps.ancestors).toBeDefined();
    expect(searchResultProps.ancestorsTruncated).toBeDefined();
    expect(readProps.parentRemId).toBeDefined();
    expect(readProps.parentTitle).toBeDefined();
    expect(readProps.ancestors).toBeDefined();
    expect(readProps.ancestorsTruncated).toBeDefined();
  });

  it('should validate full-view read features including multipleChoice and isCardItem', () => {
    const readProps = (READ_NOTE_TOOL.outputSchema.properties ?? {}) as Record<string, unknown>;
    const featuresSchema = readProps.features as {
      properties?: Record<string, unknown>;
    };
    expect(featuresSchema.properties).toHaveProperty('multipleChoice');
    expect(featuresSchema.properties).toHaveProperty('isCardItem');

    const validator = new AjvJsonSchemaValidator();
    const result = validator.getValidator(READ_NOTE_TOOL.outputSchema)({
      remId: 'rem-1',
      title: 'Question',
      headline: 'Question',
      remType: 'text',
      features: {
        isExtraCardDetail: false,
        isQuote: false,
        isListItem: false,
        multipleChoice: true,
        isCardItem: false,
      },
    });
    expect(result.valid).toBe(true);
  });

  it('should advertise tag fields in search/read output schemas', () => {
    const searchResultProps = ((
      SEARCH_TOOL.outputSchema.properties.results as {
        items?: { properties?: Record<string, unknown> };
      }
    ).items?.properties ?? {}) as Record<string, unknown>;
    const searchChildProps = ((
      searchResultProps.contentStructured as { items?: { properties?: Record<string, unknown> } }
    )?.items?.properties ?? {}) as Record<string, unknown>;
    const readProps = (READ_NOTE_TOOL.outputSchema.properties ?? {}) as Record<string, unknown>;
    const readChildProps = ((
      readProps.contentStructured as { items?: { properties?: Record<string, unknown> } }
    )?.items?.properties ?? {}) as Record<string, unknown>;

    expect(searchResultProps.tags).toBeDefined();
    expect(searchChildProps.tags).toBeDefined();
    expect(readProps.tags).toBeDefined();
    expect(readChildProps.tags).toBeDefined();
    expect(
      (
        (searchResultProps.tags as { items?: { properties?: Record<string, unknown> } }).items
          ?.properties ?? {}
      ).tagRemId
    ).toBeDefined();
    expect(
      (
        (searchResultProps.tags as { items?: { properties?: Record<string, unknown> } }).items
          ?.properties ?? {}
      ).name
    ).toBeDefined();
  });

  it('should advertise inline Rem reference metadata in search/read output schemas', () => {
    const searchResultProps = ((
      SEARCH_TOOL.outputSchema.properties.results as {
        items?: { properties?: Record<string, unknown> };
      }
    ).items?.properties ?? {}) as Record<string, unknown>;
    const searchChildProps = ((
      searchResultProps.contentStructured as { items?: { properties?: Record<string, unknown> } }
    )?.items?.properties ?? {}) as Record<string, unknown>;
    const matchedRemProps = ((
      searchResultProps.matchedRems as { items?: { properties?: Record<string, unknown> } }
    )?.items?.properties ?? {}) as Record<string, unknown>;
    const readProps = (READ_NOTE_TOOL.outputSchema.properties ?? {}) as Record<string, unknown>;
    const readChildProps = ((
      readProps.contentStructured as { items?: { properties?: Record<string, unknown> } }
    )?.items?.properties ?? {}) as Record<string, unknown>;

    expect(searchResultProps.inlineRefs).toBeDefined();
    expect(searchChildProps.inlineRefs).toBeDefined();
    expect(matchedRemProps.inlineRefs).toBeDefined();
    expect(readProps.inlineRefs).toBeDefined();
    expect(readChildProps.inlineRefs).toBeDefined();
    expect(
      (
        (readProps.inlineRefs as { items?: { properties?: Record<string, unknown> } }).items
          ?.properties ?? {}
      ).targetRemId
    ).toBeDefined();
  });

  it('should have correct name for READ_NOTE_TOOL', () => {
    expect(READ_NOTE_TOOL.name).toBe('remnote_read_note');
  });

  it('should advertise native image retrieval inputs', () => {
    expect(GET_MEDIA_TOOL.name).toBe('remnote_get_media');
    expect(GET_MEDIA_TOOL.inputSchema.required).toEqual(['remId', 'field', 'mediaId']);
    expect(GET_MEDIA_TOOL.outputSchema.required).toContain('sizeBytes');
  });

  it('should have required remId field for READ_NOTE_TOOL', () => {
    expect(READ_NOTE_TOOL.inputSchema.required).toContain('remId');
  });

  it('should advertise structured read content mode and contentStructured output', () => {
    const contentMode = (
      READ_NOTE_TOOL.inputSchema.properties.contentMode as {
        enum?: string[];
      }
    ).enum;
    const readProps = (READ_NOTE_TOOL.outputSchema.properties ?? {}) as Record<string, unknown>;

    expect(contentMode).toContain('structured');
    expect(readProps.contentStructured).toBeDefined();
  });

  it('should have correct name for UPDATE_NOTE_TOOL', () => {
    expect(UPDATE_NOTE_TOOL.name).toBe('remnote_update_note');
  });

  it('should have required remId field for UPDATE_NOTE_TOOL', () => {
    expect(UPDATE_NOTE_TOOL.inputSchema.required).toContain('remId');
    expect(UPDATE_NOTE_TOOL.inputSchema.required).not.toContain('title');
  });

  it('should not advertise old mixed update fields in UPDATE_NOTE_TOOL input schema', () => {
    const properties = UPDATE_NOTE_TOOL.inputSchema.properties as Record<string, unknown>;
    expect(properties.appendContent).toBeUndefined();
    expect(properties.replaceContent).toBeUndefined();
    expect(properties.addTags).toBeUndefined();
    expect(properties.removeTags).toBeUndefined();
  });

  it('should advertise document status mutation as a dry-run-first tool', () => {
    expect(SET_DOCUMENT_STATUS_TOOL.name).toBe('remnote_set_document_status');
    expect(SET_DOCUMENT_STATUS_TOOL.inputSchema.required).toEqual(['remId', 'isDocument']);
    expect(SET_DOCUMENT_STATUS_TOOL.inputSchema.properties).toHaveProperty('dryRun');
    expect(SET_DOCUMENT_STATUS_TOOL.inputSchema.properties).toHaveProperty('expectedOldRemType');
    expect(SET_DOCUMENT_STATUS_TOOL.outputSchema.required).toContain('wouldChange');
  });

  it('should expose split write tools', () => {
    expect(LIST_CHILDREN_TOOL.name).toBe('remnote_list_children');
    expect(INSERT_CHILDREN_TOOL.name).toBe('remnote_insert_children');
    expect(MOVE_NOTE_TOOL.name).toBe('remnote_move_note');
    expect(SET_DOCUMENT_STATUS_TOOL.name).toBe('remnote_set_document_status');
    expect(REPLACE_CHILDREN_TOOL.name).toBe('remnote_replace_children');
    expect(UPDATE_TAGS_TOOL.name).toBe('remnote_update_tags');
    expect(SET_PROPERTY_TOOL.name).toBe('remnote_set_property');
  });

  it('should advertise insert children as a plain top-level object schema', () => {
    const schema = INSERT_CHILDREN_TOOL.inputSchema as {
      properties: Record<string, unknown>;
      required: string[];
    };

    expect(schema.properties.siblingRemId).toBeDefined();
    expect(schema.required).toEqual(['parentRemId', 'content', 'position']);
  });

  it('should advertise tag mutation arrays without top-level composition keywords', () => {
    const schema = UPDATE_TAGS_TOOL.inputSchema as {
      properties: Record<string, { minItems?: number }>;
      required: string[];
    };

    expect(schema.required).toEqual(['remId']);
    expect(schema.properties.addTagRemIds.minItems).toBe(1);
    expect(schema.properties.removeTagRemIds.minItems).toBe(1);
  });

  it('should have plural remIds and titles in UPDATE_NOTE_TOOL output schema', () => {
    const properties = UPDATE_NOTE_TOOL.outputSchema.properties as Record<string, unknown>;
    expect(properties.remIds).toBeDefined();
    expect(properties.titles).toBeDefined();
  });

  it('should have correct name for APPEND_JOURNAL_TOOL', () => {
    expect(APPEND_JOURNAL_TOOL.name).toBe('remnote_append_journal');
  });

  it('should have required content field for APPEND_JOURNAL_TOOL', () => {
    expect(APPEND_JOURNAL_TOOL.inputSchema.required).toContain('content');
  });

  it('should advertise exact tag Rem IDs for APPEND_JOURNAL_TOOL', () => {
    const properties = APPEND_JOURNAL_TOOL.inputSchema.properties as Record<string, unknown>;
    expect(properties.tagRemIds).toBeDefined();
    expect(properties.tags).toBeUndefined();
  });

  it('should have plural remIds and titles in APPEND_JOURNAL_TOOL output schema', () => {
    const properties = APPEND_JOURNAL_TOOL.outputSchema.properties as Record<string, unknown>;
    expect(properties.remIds).toBeDefined();
    expect(properties.titles).toBeDefined();
  });

  it('should have correct name for STATUS_TOOL', () => {
    expect(STATUS_TOOL.name).toBe('remnote_status');
  });

  it('should have no required fields for STATUS_TOOL', () => {
    expect(STATUS_TOOL.inputSchema.required || []).toHaveLength(0);
  });

  it('should advertise write-policy gates, powerup Rem IDs, and FIFO queue health in STATUS_TOOL output', () => {
    const outputProperties = STATUS_TOOL.outputSchema.properties as Record<string, unknown>;
    expect(outputProperties).toHaveProperty('acceptDeleteOperation');
    expect(outputProperties).toHaveProperty('powerupRemIds');
    expect(outputProperties).toHaveProperty('queueDepth');
    expect(outputProperties).toHaveProperty('inFlightAction');
    expect(outputProperties).toHaveProperty('inFlightMs');
  });

  it('should have correct name for PLAYBOOK_TOOL', () => {
    expect(PLAYBOOK_TOOL.name).toBe('remnote_get_playbook');
  });

  it('should have no required fields for PLAYBOOK_TOOL', () => {
    expect(PLAYBOOK_TOOL.inputSchema.required || []).toHaveLength(0);
  });

  it('should advertise outputViews and branchTraversal in PLAYBOOK_TOOL outputSchema', () => {
    const props = PLAYBOOK_TOOL.outputSchema.properties as Record<string, unknown>;
    const navProps = (props.navigationPresets as { properties?: Record<string, unknown> })
      ?.properties;
    expect(props).toHaveProperty('outputViews');
    expect(navProps).toHaveProperty('branchTraversal');
  });

  it('should have correct name for READ_TABLE_TOOL', () => {
    expect(READ_TABLE_TOOL.name).toBe('remnote_read_table');
  });

  it('should document explicit identifier fields for READ_TABLE_TOOL', () => {
    expect(READ_TABLE_TOOL.inputSchema.properties.tableRemId).toBeDefined();
    expect(READ_TABLE_TOOL.inputSchema.properties.tableTitle).toBeDefined();
  });

  it('should have correct output schema for READ_TABLE_TOOL', () => {
    const properties = READ_TABLE_TOOL.outputSchema.properties as Record<string, unknown>;
    expect(properties.tableId).toBeDefined();
    expect(properties.tableName).toBeDefined();
    expect(properties.columns).toBeDefined();
    expect(properties.rows).toBeDefined();
    expect(properties.totalRows).toBeDefined();
    expect(properties.rowsReturned).toBeDefined();
  });
});

describe('Tool Registration', () => {
  let mockServer: MockMCPServer;
  let mockWsServer: WebSocketServer;

  beforeEach(() => {
    mockServer = new MockMCPServer();
    mockWsServer = {} as WebSocketServer; // We'll mock methods as needed
  });

  it('should register CallTool handler', () => {
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger());
    expect(mockServer.hasHandler(CallToolRequestSchema)).toBe(true);
  });

  it('should register ListTools handler', () => {
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger());
    expect(mockServer.hasHandler(ListToolsRequestSchema)).toBe(true);
  });

  it('should return all 36 tools in list', async () => {
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger());

    const result = (await mockServer.callHandler(ListToolsRequestSchema, {})) as {
      tools: unknown[];
    };

    expect(result.tools).toHaveLength(36);
  });

  it('should advertise timeoutMs on bridge-backed tool inputs only', () => {
    const byName = new Map(ALL_TOOLS.map((tool) => [tool.name, tool]));
    const propsOf = (name: string) =>
      (byName.get(name)?.inputSchema as { properties?: Record<string, unknown> }).properties ?? {};

    expect(propsOf('remnote_create_note')).toHaveProperty('timeoutMs');
    expect(propsOf('remnote_delete_note')).toHaveProperty('timeoutMs');
    expect(propsOf('remnote_set_rem_features')).toHaveProperty('timeoutMs');
    expect(propsOf('remnote_status')).not.toHaveProperty('timeoutMs');
    expect(propsOf('remnote_get_playbook')).not.toHaveProperty('timeoutMs');
  });

  it('should include all tool names in list', async () => {
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger());

    const result = (await mockServer.callHandler(ListToolsRequestSchema, {})) as {
      tools: { name: string }[];
    };

    const names = result.tools.map((t) => t.name);
    expect(names).toContain('remnote_create_note');
    expect(names).toContain('remnote_search');
    expect(names).toContain('remnote_search_by_tag');
    expect(names).toContain('remnote_read_note');
    expect(names).toContain('remnote_get_daily_doc');
    expect(names).toContain('remnote_get_media');
    expect(names).toContain('remnote_update_note');
    expect(names).toContain('remnote_set_document_status');
    expect(names).toContain('remnote_insert_children');
    expect(names).toContain('remnote_replace_children');
    expect(names).toContain('remnote_update_tags');
    expect(names).toContain('remnote_delete_note');
    expect(names).toContain('remnote_set_rem_features');
    expect(names).toContain('remnote_create_table');
    expect(names).toContain('remnote_create_table_row');
    expect(names).toContain('remnote_manage_portal');
    expect(names).toContain('remnote_create_link_rem');
    expect(names).toContain('remnote_query_cards');
    expect(names).toContain('remnote_set_rich_text');
    expect(names).toContain('remnote_set_image_size');
    expect(names).toContain('remnote_set_font_size');
    expect(names).toContain('remnote_add_source');
    expect(names).toContain('remnote_plan_preview');
    expect(names).toContain('remnote_plan_apply');
    expect(names).toContain('remnote_plan_verify');
    expect(names).toContain('remnote_plan_undo');
    expect(names).toContain('remnote_set_property');
    expect(names).toContain('remnote_append_journal');
    expect(names).toContain('remnote_get_playbook');
    expect(names).toContain('remnote_status');
    expect(names).toContain('remnote_read_table');
  });
});

describe('Tool Handlers - get_media', () => {
  it('returns native image content without duplicating base64 in text or structured content', async () => {
    const mediaRoot = await mkdtemp(join(tmpdir(), 'remnote-tool-media-'));
    const imageBytes = Buffer.from('89504e470d0a1a0a00000000', 'hex');
    await writeFile(join(mediaRoot, 'opaque.png'), imageBytes);
    const base64 = imageBytes.toString('base64');
    const mockServer = new MockMCPServer();
    const mockWsServer = {
      sendRequest: vi.fn().mockResolvedValue({
        remId: 'rem-1',
        mediaId: 'media_1234',
        kind: 'image',
        field: 'text',
        elementIndex: 1,
        imageIndex: 0,
        source: 'remnote_managed_local',
        localToken: 'opaque.png',
      }),
    };
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger() as never, [
      mediaRoot,
    ]);

    try {
      const result = (await mockServer.callHandler(CallToolRequestSchema, {
        params: {
          name: 'remnote_get_media',
          arguments: { remId: 'rem-1', field: 'text', mediaId: 'media_1234' },
        },
      })) as {
        content: Array<{ type: string; data?: string; mimeType?: string; text?: string }>;
        structuredContent: Record<string, unknown>;
        isError?: boolean;
      };

      expect(result.isError).toBeUndefined();
      expect(result.content[0]).toEqual({ type: 'image', data: base64, mimeType: 'image/png' });
      expect(result.content[1].type).toBe('text');
      expect(result.content[1].text).not.toContain(base64);
      expect(JSON.stringify(result.structuredContent)).not.toContain(base64);
      expect(mockWsServer.sendRequest).toHaveBeenCalledWith('get_media_locator', {
        remId: 'rem-1',
        field: 'text',
        mediaId: 'media_1234',
      });
    } finally {
      await rm(mediaRoot, { recursive: true, force: true });
    }
  });

  it('rejects a locator whose identity does not match the request', async () => {
    const mockServer = new MockMCPServer();
    const mockWsServer = {
      sendRequest: vi.fn().mockResolvedValue({
        remId: 'different-rem',
        mediaId: 'media_1234',
        kind: 'image',
        field: 'text',
        elementIndex: 0,
        imageIndex: 0,
        source: 'remnote_managed_local',
        localToken: 'opaque.png',
      }),
    };
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger() as never);

    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_get_media',
        arguments: { remId: 'rem-1', field: 'text', mediaId: 'media_1234' },
      },
    })) as { content: Array<{ text: string }>; isError: boolean };

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('request identity mismatch');
  });
});

describe('Tool Handlers - create_note', () => {
  let mockServer: MockMCPServer;
  let mockWsServer: { sendRequest: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    mockServer = new MockMCPServer();
    mockWsServer = {
      sendRequest: vi.fn().mockResolvedValue(sampleNoteResult),
    };
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger() as never);
  });

  it('should call wsServer.sendRequest with create_note action', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_create_note', arguments: validCreateNoteInput },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('create_note', validCreateNoteInput);
  });

  it('should return formatted JSON result', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_create_note', arguments: validCreateNoteInput },
    })) as ToolSuccessResult;

    expectStructuredToolResult(result, sampleNoteResult);
  });

  it('should allow input without title', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_create_note', arguments: { content: '- item' } },
    })) as { isError: boolean; content: { text: string }[] };

    expect(result.isError).toBeUndefined();
    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('create_note', { content: '- item' });
  });

  it('should forward asDocument to the bridge', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_create_note',
        arguments: { ...validCreateNoteInput, asDocument: true },
      },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('create_note', {
      ...validCreateNoteInput,
      asDocument: true,
    });
  });

  it('should forward create aliases to the bridge', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_create_note',
        arguments: { title: 'Original Title', aliases: ['Pôvodný názov', '원래 제목'] },
      },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('create_note', {
      title: 'Original Title',
      aliases: ['Pôvodný názov', '원래 제목'],
    });
  });
});

describe('Tool Handlers - search', () => {
  let mockServer: MockMCPServer;
  let mockWsServer: { sendRequest: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    mockServer = new MockMCPServer();
    mockWsServer = {
      sendRequest: vi.fn().mockResolvedValue(sampleSearchResults),
    };
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger() as never);
  });

  it('should call wsServer.sendRequest with search action', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_search', arguments: validSearchInput },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('search', {
      ...validSearchInput,
      depth: 1,
      childLimit: 20,
      maxContentLength: 3000,
      ancestorDepth: 0,
      view: 'standard',
    });
  });

  it('should return formatted JSON result', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_search', arguments: validSearchInput },
    })) as ToolSuccessResult;

    expectStructuredToolResult(result, sampleSearchResults);
  });

  it('should apply default values from schema', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_search', arguments: { query: 'test' } },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('search', {
      query: 'test',
      limit: 50, // default
      contentMode: 'none', // default
      depth: 1, // default
      childLimit: 20, // default
      maxContentLength: 3000, // default
      ancestorDepth: 0,
      view: 'standard',
    });
  });

  it('should pass through contentMode structured', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_search',
        arguments: { query: 'test', contentMode: 'structured', depth: 2 },
      },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('search', {
      query: 'test',
      limit: 50,
      contentMode: 'structured',
      depth: 2,
      childLimit: 20,
      maxContentLength: 3000,
      ancestorDepth: 0,
      view: 'standard',
    });
  });

  it('should pass through cursor', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_search',
        arguments: { query: 'test', limit: 25, cursor: 'search:v1:id:25:hash' },
      },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('search', {
      query: 'test',
      limit: 25,
      cursor: 'search:v1:id:25:hash',
      contentMode: 'none',
      depth: 1,
      childLimit: 20,
      maxContentLength: 3000,
      ancestorDepth: 0,
      view: 'standard',
    });
  });

  it('should pass through parentRemId', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_search',
        arguments: { query: 'test', parentRemId: 'some-parent-rem-id' },
      },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('search', {
      query: 'test',
      parentRemId: 'some-parent-rem-id',
      limit: 50,
      contentMode: 'none',
      depth: 1,
      childLimit: 20,
      maxContentLength: 3000,
      ancestorDepth: 0,
      view: 'standard',
    });
  });
});

describe('Tool Handlers - search_by_tag', () => {
  let mockServer: MockMCPServer;
  let mockWsServer: { sendRequest: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    mockServer = new MockMCPServer();
    mockWsServer = {
      sendRequest: vi.fn().mockResolvedValue(sampleSearchResults),
    };
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger() as never);
  });

  it('should call wsServer.sendRequest with search_by_tag action', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_search_by_tag', arguments: validSearchByTagInput },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith(
      'search_by_tag',
      {
        ...validSearchByTagInput,
        depth: 1,
        childLimit: 20,
        maxContentLength: 3000,
        ancestorDepth: 0,
        view: 'standard',
      },
      undefined
    );
  });

  it('should apply default values from schema', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_search_by_tag', arguments: { tagRemId: 'daily-tag-rem-id' } },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith(
      'search_by_tag',
      {
        tagRemId: 'daily-tag-rem-id',
        resultMode: 'context',
        limit: 50,
        contentMode: 'none',
        depth: 1,
        childLimit: 20,
        maxContentLength: 3000,
        ancestorDepth: 0,
        view: 'standard',
      },
      undefined
    );
  });

  it('should pass through tagged resultMode', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_search_by_tag',
        arguments: { tagRemId: 'daily-tag-rem-id', resultMode: 'tagged' },
      },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith(
      'search_by_tag',
      {
        tagRemId: 'daily-tag-rem-id',
        resultMode: 'tagged',
        limit: 50,
        contentMode: 'none',
        depth: 1,
        childLimit: 20,
        maxContentLength: 3000,
        ancestorDepth: 0,
        view: 'standard',
      },
      undefined
    );
  });

  it('should pass through cursor and use timeoutMs as request timeout only', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_search_by_tag',
        arguments: {
          tagRemId: 'daily-tag-rem-id',
          cursor: 'search_by_tag:v1:id:2:hash',
          timeoutMs: 30000,
        },
      },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith(
      'search_by_tag',
      {
        tagRemId: 'daily-tag-rem-id',
        resultMode: 'context',
        limit: 50,
        cursor: 'search_by_tag:v1:id:2:hash',
        contentMode: 'none',
        depth: 1,
        childLimit: 20,
        maxContentLength: 3000,
        ancestorDepth: 0,
        view: 'standard',
      },
      30000
    );
  });

  it('should return structuredContent for tag search results', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_search_by_tag', arguments: validSearchByTagInput },
    })) as ToolSuccessResult;

    expectStructuredToolResult(result, sampleSearchResults);
  });
});

describe('Tool Handlers - read_note', () => {
  let mockServer: MockMCPServer;
  let mockWsServer: { sendRequest: ReturnType<typeof vi.fn> };
  const sampleReadNoteResult = {
    remId: 'rem-id-123',
    title: 'Root Note',
    headline: 'Root Note',
    tags: [{ tagRemId: 'tag-project', name: 'project' }],
    remType: 'document',
    content: '- Child note',
    contentProperties: {
      childrenRendered: 1,
      childrenTotal: 1,
      contentTruncated: false,
    },
  };

  beforeEach(() => {
    mockServer = new MockMCPServer();
    mockWsServer = {
      sendRequest: vi.fn().mockResolvedValue(sampleReadNoteResult),
    };
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger() as never);
  });

  it('should call wsServer.sendRequest with read_note action', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_read_note', arguments: validReadNoteInput },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('read_note', {
      ...validReadNoteInput,
      contentMode: 'markdown',
      childLimit: 100,
      maxContentLength: 100000,
      ancestorDepth: 0,
      view: 'standard',
      includeMediaMetadata: false,
    });
  });

  it('should apply default depth from schema', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_read_note', arguments: { remId: 'rem-123' } },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('read_note', {
      remId: 'rem-123',
      depth: 5, // default
      contentMode: 'markdown', // default
      childLimit: 100, // default
      maxContentLength: 100000, // default
      ancestorDepth: 0,
      view: 'standard',
      includeMediaMetadata: false,
    });
  });

  it('should pass through contentMode structured', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_read_note',
        arguments: { remId: 'rem-123', contentMode: 'structured', depth: 2 },
      },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('read_note', {
      remId: 'rem-123',
      depth: 2,
      contentMode: 'structured',
      childLimit: 100,
      maxContentLength: 100000,
      ancestorDepth: 0,
      view: 'standard',
      includeMediaMetadata: false,
    });
  });

  it('should return nested read_note content in structuredContent without colliding with MCP content', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_read_note', arguments: validReadNoteInput },
    })) as ToolSuccessResult;

    expectStructuredToolResult(result, sampleReadNoteResult);
    expect(result.structuredContent?.content).toBe('- Child note');
    expect(Array.isArray(result.content)).toBe(true);
  });
});

describe('Tool Handlers - update_note', () => {
  let mockServer: MockMCPServer;
  let mockWsServer: { sendRequest: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    mockServer = new MockMCPServer();
    mockWsServer = {
      sendRequest: vi.fn().mockResolvedValue(sampleMutatingResult),
    };
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger() as never);
  });

  it('should call wsServer.sendRequest with update_note action', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_update_note', arguments: validUpdateNoteInput },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('update_note', validUpdateNoteInput);
  });

  it('should return formatted JSON result with plural fields', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_update_note', arguments: validUpdateNoteInput },
    })) as ToolSuccessResult;

    expectStructuredToolResult(result, sampleMutatingResult);
  });

  it('should forward alias-only updates to the bridge', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_update_note',
        arguments: {
          remId: 'rem-456',
          addAliases: ['New Alias'],
          removeAliases: ['Old Alias'],
        },
      },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('update_note', {
      remId: 'rem-456',
      addAliases: ['New Alias'],
      removeAliases: ['Old Alias'],
    });
  });

  it('should forward direct card hint updates and clears to the bridge', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_update_note',
        arguments: {
          remId: 'rem-456',
          frontCardHint: 'Front clue',
          backCardHint: 'Back clue',
        },
      },
    });
    expect(mockWsServer.sendRequest).toHaveBeenLastCalledWith('update_note', {
      remId: 'rem-456',
      frontCardHint: 'Front clue',
      backCardHint: 'Back clue',
    });

    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_update_note',
        arguments: { remId: 'rem-456', frontCardHint: null },
      },
    });
    expect(mockWsServer.sendRequest).toHaveBeenLastCalledWith('update_note', {
      remId: 'rem-456',
      frontCardHint: null,
    });
  });

  it('should reject old mixed update fields', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_update_note',
        arguments: {
          remId: 'rem-456',
          appendContent: 'append',
          replaceContent: 'replace',
        },
      },
    })) as { isError: boolean; content: { text: string }[] };

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Unrecognized');
  });
});

describe('Tool Handlers - set_document_status', () => {
  let mockServer: MockMCPServer;
  let mockWsServer: { sendRequest: ReturnType<typeof vi.fn> };
  const sampleSetDocumentStatusResult = {
    remId: 'rem-id-456',
    title: 'Updated Title',
    oldRemType: 'concept',
    newRemType: 'document',
    oldIsDocument: false,
    newIsDocument: true,
    requestedIsDocument: true,
    dryRun: false,
    changed: true,
    wouldChange: true,
    sdkSupportsDocumentStatus: true,
  };

  beforeEach(() => {
    mockServer = new MockMCPServer();
    mockWsServer = {
      sendRequest: vi.fn().mockResolvedValue(sampleSetDocumentStatusResult),
    };
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger() as never);
  });

  it('should call wsServer.sendRequest with set_document_status action', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_set_document_status', arguments: validSetDocumentStatusInput },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith(
      'set_document_status',
      validSetDocumentStatusInput
    );
  });

  it('should default dryRun to true before forwarding', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_set_document_status',
        arguments: { remId: 'rem-id-456', isDocument: true },
      },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('set_document_status', {
      remId: 'rem-id-456',
      isDocument: true,
      dryRun: true,
    });
  });

  it('should return formatted JSON result', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_set_document_status', arguments: validSetDocumentStatusInput },
    })) as ToolSuccessResult;

    expectStructuredToolResult(result, sampleSetDocumentStatusResult);
  });

  it('should reject unknown fields', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_set_document_status',
        arguments: {
          remId: 'rem-id-456',
          isDocument: true,
          remType: 'document',
        },
      },
    })) as { isError: boolean; content: { text: string }[] };

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Unrecognized');
  });
});

describe('Tool Handlers - list_children', () => {
  let mockServer: MockMCPServer;
  let mockWsServer: { sendRequest: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    mockServer = new MockMCPServer();
    mockWsServer = {
      sendRequest: vi.fn().mockResolvedValue({ children: [], hasMore: false, totalChildren: 0 }),
    };
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger() as never);
  });

  it('should call wsServer.sendRequest with list_children action', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_list_children',
        arguments: { parentRemId: 'parent', limit: 10, ancestorDepth: 2 },
      },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('list_children', {
      parentRemId: 'parent',
      limit: 10,
      ancestorDepth: 2,
      view: 'compact',
    });
  });
});

describe('Tool Handlers - split write tools', () => {
  let mockServer: MockMCPServer;
  let mockWsServer: { sendRequest: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    mockServer = new MockMCPServer();
    mockWsServer = {
      sendRequest: vi.fn().mockResolvedValue(sampleMutatingResult),
    };
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger() as never);
  });

  it('should call wsServer.sendRequest with insert_children action', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_insert_children', arguments: validInsertChildrenInput },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith(
      'insert_children',
      validInsertChildrenInput
    );
  });

  it('should call wsServer.sendRequest with replace_children action', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_replace_children', arguments: validReplaceChildrenInput },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith(
      'replace_children',
      validReplaceChildrenInput
    );
  });

  it('should call wsServer.sendRequest with update_tags action', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_update_tags', arguments: validUpdateTagsInput },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('update_tags', validUpdateTagsInput);
  });

  it('should call wsServer.sendRequest with set_property action', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_set_property', arguments: validSetPropertyInput },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('set_property', validSetPropertyInput);
  });

  it('should call wsServer.sendRequest with move_note action', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_move_note',
        arguments: {
          remId: 'child',
          newParentRemId: 'parent',
          expectedOldParentRemId: 'old-parent',
          ancestorDepth: 2,
        },
      },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('move_note', {
      remId: 'child',
      newParentRemId: 'parent',
      position: 'last',
      dryRun: true,
      expectedOldParentRemId: 'old-parent',
      ancestorDepth: 2,
    });
  });

  it('should reject insert before without siblingRemId', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_insert_children',
        arguments: { parentRemId: 'parent', content: 'Inserted', position: 'before' },
      },
    })) as { isError: boolean; content: { text: string }[] };

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('siblingRemId is required when position is before');
  });
});

describe('Tool Handlers - append_journal', () => {
  let mockServer: MockMCPServer;
  let mockWsServer: { sendRequest: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    mockServer = new MockMCPServer();
    mockWsServer = {
      sendRequest: vi.fn().mockResolvedValue(sampleMutatingResult),
    };
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger() as never);
  });

  it('should call wsServer.sendRequest with append_journal action', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_append_journal', arguments: validAppendJournalInput },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith(
      'append_journal',
      validAppendJournalInput
    );
  });

  it('should apply default timestamp from schema', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_append_journal', arguments: { content: 'test' } },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('append_journal', {
      content: 'test',
      timestamp: true, // default
    });
  });

  it('should return formatted JSON result with plural fields', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_append_journal', arguments: validAppendJournalInput },
    })) as ToolSuccessResult;

    expectStructuredToolResult(result, sampleMutatingResult);
  });
});

describe('Tool Handlers - read_table', () => {
  let mockServer: MockMCPServer;
  let mockWsServer: { sendRequest: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    mockServer = new MockMCPServer();
    mockWsServer = {
      sendRequest: vi.fn().mockResolvedValue(sampleTableResult),
    };
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger() as never);
  });

  it('should call wsServer.sendRequest with read_table action', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_read_table', arguments: validReadTableInput },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('read_table', {
      ...validReadTableInput,
      limit: 50,
      offset: 0,
    });
  });

  it('should apply default values from schema', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_read_table', arguments: { tableTitle: 'My Table' } },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('read_table', {
      tableTitle: 'My Table',
      limit: 50, // default
      offset: 0, // default
    });
  });

  it('should return formatted JSON result', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_read_table', arguments: validReadTableInput },
    })) as ToolSuccessResult;

    expectStructuredToolResult(result, sampleTableResult);
  });

  it('should pass through propertyFilter', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_read_table',
        arguments: { tableTitle: 'My Table', propertyFilter: ['Name', 'Status'] },
      },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('read_table', {
      tableTitle: 'My Table',
      limit: 50,
      offset: 0,
      propertyFilter: ['Name', 'Status'],
    });
  });
});

describe('Tool Handlers - status', () => {
  let mockServer: MockMCPServer;
  let mockWsServer: {
    sendRequest: ReturnType<typeof vi.fn>;
    isConnected: ReturnType<typeof vi.fn>;
    getServerVersion: ReturnType<typeof vi.fn>;
    getBridgeVersion: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockServer = new MockMCPServer();
    mockWsServer = {
      sendRequest: vi.fn().mockResolvedValue(sampleStatusResult),
      isConnected: vi.fn().mockReturnValue(true),
      getServerVersion: vi.fn().mockReturnValue('0.5.1'),
      getBridgeVersion: vi.fn().mockReturnValue('0.5.0'),
    };
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger() as never);
  });

  it('should check connection before sending request', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_status', arguments: {} },
    });

    expect(mockWsServer.isConnected).toHaveBeenCalled();
  });

  it('should call wsServer.sendRequest when connected', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_status', arguments: {} },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('get_status', {});
  });

  it('should return disconnected status when not connected', async () => {
    mockWsServer.isConnected.mockReturnValue(false);

    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_status', arguments: {} },
    })) as ToolSuccessResult;

    expectStructuredToolResult(result, {
      connected: false,
      serverVersion: '0.5.1',
      message: 'RemNote plugin not connected',
    });
  });

  it('should include connected: true in response when connected', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_status', arguments: {} },
    })) as ToolSuccessResult;

    expect(result.structuredContent?.connected).toBe(true);
  });

  it('should merge status result with connected: true', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_status', arguments: {} },
    })) as ToolSuccessResult;

    expectStructuredToolResult(result, {
      connected: true,
      serverVersion: '0.5.1',
      ...sampleStatusResult,
    });
  });

  it('should include version_warning when bridge version mismatches', async () => {
    mockWsServer.getBridgeVersion.mockReturnValue('0.6.0');

    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_status', arguments: {} },
    })) as ToolSuccessResult;

    expect(result.structuredContent?.version_warning).toContain('Version mismatch');
  });

  it('should not include version_warning when versions are compatible', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_status', arguments: {} },
    })) as ToolSuccessResult;

    expect(result.structuredContent?.version_warning).toBeUndefined();
  });

  it('should not include version_warning when bridge version is null', async () => {
    mockWsServer.getBridgeVersion.mockReturnValue(null);

    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_status', arguments: {} },
    })) as ToolSuccessResult;

    expect(result.structuredContent?.version_warning).toBeUndefined();
  });

  it('should include version_warning when bridge version is null but pluginVersion in result mismatches', async () => {
    mockWsServer.getBridgeVersion.mockReturnValue(null);
    mockWsServer.getServerVersion.mockReturnValue('0.6.0');
    mockWsServer.sendRequest.mockResolvedValue({ pluginVersion: '0.5.0' });

    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_status', arguments: {} },
    })) as ToolSuccessResult;

    expect(result.structuredContent?.version_warning).toContain('Version mismatch');
  });
});

describe('Tool Handlers - get_playbook', () => {
  let mockServer: MockMCPServer;
  let mockWsServer: {
    sendRequest: ReturnType<typeof vi.fn>;
    isConnected: ReturnType<typeof vi.fn>;
    getServerVersion: ReturnType<typeof vi.fn>;
    getBridgeVersion: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockServer = new MockMCPServer();
    mockWsServer = {
      sendRequest: vi.fn().mockResolvedValue(sampleStatusResult),
      isConnected: vi.fn().mockReturnValue(true),
      getServerVersion: vi.fn().mockReturnValue('0.8.0'),
      getBridgeVersion: vi.fn().mockReturnValue('0.8.0'),
    };
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger() as never);
  });

  it('should return playbook with decisionTree and navigation presets', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_get_playbook', arguments: {} },
    })) as ToolSuccessResult;

    expect(result.structuredContent?.playbookVersion).toBe('1.22.0');
    expect(Array.isArray(result.structuredContent?.decisionTree)).toBe(true);
    expect((result.structuredContent?.decisionTree as unknown[])?.length).toBeGreaterThan(0);
    expect(result.structuredContent?.decisionTree).toContain(
      'Need to rename a note or add/remove real aliases? Use remnote_update_note with remId plus title and/or addAliases/removeAliases; use [[id:<remId>]] inside the title for exact inline Rem references.'
    );
    expect(result.structuredContent?.decisionTree).toContain(
      'Need to create a note? Use remnote_create_note; pass aliases for real alternate names on an explicit title/root Rem, tagRemIds for exact-ID tag assignment, [[id:<remId>]] for exact inline Rem references, and asDocument=true when the title/root Rem should be a document.'
    );
    expect(result.structuredContent?.decisionTree).toContain(
      'Need to mark an existing Rem as a document? Use remnote_set_document_status dryRun first, include expectedOldRemType for stale-context protection, then rerun with dryRun=false after approval.'
    );
    expect(result.structuredContent?.decisionTree).toContain(
      'Need to append to today journal? Use remnote_append_journal; pass tagRemIds when the journal entry should be tagged and [[id:<remId>]] for exact inline Rem references.'
    );
    expect(result.structuredContent?.decisionTree).toContain(
      'Need strict tag verification? Use remnote_search_by_tag with resultMode="tagged", or verify the exact Rem in matchedRems from context mode.'
    );
    expect(result.structuredContent?.decisionTree).toContain(
      'Need broad search enumeration? Continue remnote_search or remnote_search_by_tag with nextCursor while hasMore is true.'
    );
    expect(result.structuredContent?.decisionTree).toContain(
      'Need to search within a specific branch? Use remnote_search with parentRemId; keep the same parentRemId when continuing with nextCursor.'
    );
    expect(result.structuredContent?.decisionTree).toContain(
      'Need an embedded RemNote-managed image? Call remnote_read_note with includeMediaMetadata=true, then call remnote_get_media with the returned remId, field, and mediaId.'
    );
    expect(result.structuredContent?.decisionTree).toContain(
      'Need hierarchy placement context? Add ancestorDepth, typically 5, to search/read/search_by_tag/list_children; ancestors are direct-parent first.'
    );
    expect(result.structuredContent?.decisionTree).toContain(
      'Need a large tag search to finish? Prefer cursor paging first; use remnote_search_by_tag.timeoutMs only as a bounded wait-time escape hatch.'
    );
    expect(result.structuredContent?.navigationPresets).toMatchObject({
      orientation: {
        contentMode: 'structured',
        view: 'compact',
        depth: 1,
        childLimit: 500,
      },
    });
    expect(result.structuredContent?.contentModes).toMatchObject({
      structured: expect.stringContaining('contentStructured'),
    });
    expect(result.structuredContent?.writePolicy).toMatchObject({
      requiredFields: ['acceptWriteOperations', 'acceptReplaceOperation', 'acceptDeleteOperation'],
      guidance: expect.arrayContaining([
        'remnote_delete_note requires acceptDeleteOperation=true and permanently deletes the Rem and all descendants with no undo; dryRun defaults to true and real deletion of a Rem with descendants requires expectedDescendantCount from the preview.',
        'All production tag writes use exact tag Rem IDs: create_note.tagRemIds, append_journal.tagRemIds, and update_tags add/remove arrays.',
        'remnote_update_note edits metadata, rich text, and card hints only; use insert_children, replace_children, and update_tags for structural or tag writes.',
        'Markdown-capable write fields support [[id:<remId>]] to create real inline references to existing Rems without name lookup.',
        'remnote_set_property writes exact-ID tag/table property values and requires acceptWriteOperations=true.',
        'remnote_set_document_status changes only document status; it preserves concept/card status and defaults to dryRun=true.',
      ]),
    });
    expect(
      (result.structuredContent?.writePolicy as { guidance: string[] })?.guidance.some((line) =>
        line.includes('reorder')
      )
    ).toBe(true);
    expect(
      (result.structuredContent?.decisionTree as string[])?.some((line) =>
        line.includes('frontCardHint')
      )
    ).toBe(true);
  });

  it('should include currentStatus snapshot', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_get_playbook', arguments: {} },
    })) as ToolSuccessResult;

    expect(result.structuredContent?.currentStatus).toMatchObject({
      connected: true,
      serverVersion: '0.8.0',
    });
  });
});

describe('Tool Handler - Error Handling', () => {
  let mockServer: MockMCPServer;
  let mockWsServer: { sendRequest: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    mockServer = new MockMCPServer();
    mockWsServer = {
      sendRequest: vi.fn(),
    };
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger() as never);
  });

  it('should return error for unknown tool name', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'unknown_tool', arguments: {} },
    })) as { isError: boolean; content: { text: string }[] };

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Unknown tool');
  });

  it('should handle WebSocket server errors', async () => {
    mockWsServer.sendRequest.mockRejectedValue(new Error('WebSocket error'));

    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_search', arguments: { query: 'test' } },
    })) as { isError: boolean; content: { text: string }[] };

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('WebSocket error');
  });

  it('should not require structuredContent for tool errors', async () => {
    mockWsServer.sendRequest.mockRejectedValue(new Error('WebSocket error'));

    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_search', arguments: { query: 'test' } },
    })) as {
      isError: boolean;
      content: { text: string }[];
      structuredContent?: Record<string, unknown>;
    };

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toBeUndefined();
  });

  it('should format non-Error exceptions', async () => {
    mockWsServer.sendRequest.mockRejectedValue('string error');

    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_search', arguments: { query: 'test' } },
    })) as { isError: boolean; content: { text: string }[] };

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('Error: string error');
  });
});

describe('Tool Logging', () => {
  let mockServer: MockMCPServer;
  let mockWsServer: { sendRequest: ReturnType<typeof vi.fn> };
  let mockLogger: ReturnType<typeof createMockLogger>;

  beforeEach(() => {
    mockServer = new MockMCPServer();
    mockWsServer = {
      sendRequest: vi.fn().mockResolvedValue(sampleMutatingResult),
    };
    mockLogger = createMockLogger();
    registerAllTools(mockServer as never, mockWsServer as never, mockLogger);
  });

  it('should create child logger with tools context', () => {
    expect(mockLogger.child).toHaveBeenCalledWith({ context: 'tools' });
  });

  it('should log tool execution', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_search', arguments: validSearchInput },
    });

    expect(mockLogger.debug).toHaveBeenCalledWith(
      expect.objectContaining({
        tool: 'remnote_search',
        args: validSearchInput,
      }),
      'Executing tool'
    );
  });

  it('should log tool completion with duration', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_search', arguments: validSearchInput },
    });

    expect(mockLogger.debug).toHaveBeenCalledWith(
      expect.objectContaining({
        tool: 'remnote_search',
        duration_ms: expect.any(Number),
      }),
      'Tool completed'
    );
  });

  it('should log tool failures', async () => {
    mockWsServer.sendRequest.mockRejectedValue(new Error('Test error'));

    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_search', arguments: validSearchInput },
    });

    expect(mockLogger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        tool: 'remnote_search',
        error: 'Test error',
      }),
      'Tool failed'
    );
  });

  it('should log list_tools requests', async () => {
    await mockServer.callHandler(ListToolsRequestSchema, {});

    expect(mockLogger.debug).toHaveBeenCalledWith('Listing available tools');
  });
});

describe('Tool Handlers - delete_note and set_rem_features', () => {
  let mockServer: MockMCPServer;
  let mockWsServer: { sendRequest: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    mockServer = new MockMCPServer();
    mockWsServer = {
      sendRequest: vi.fn().mockResolvedValue({ ok: true }),
    };
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger() as never);
  });

  it('should default delete_note to dryRun and forward without a timeout argument', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_delete_note', arguments: { remId: 'rem-456' } },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('delete_note', {
      remId: 'rem-456',
      dryRun: true,
    });
  });

  it('should pass timeoutMs through as the request timeout only', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_delete_note',
        arguments: {
          remId: 'rem-456',
          dryRun: false,
          expectedTitle: 'Old',
          expectedDescendantCount: 2,
          timeoutMs: 90000,
        },
      },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith(
      'delete_note',
      {
        remId: 'rem-456',
        dryRun: false,
        expectedTitle: 'Old',
        expectedDescendantCount: 2,
      },
      90000
    );
  });

  it('should forward set_rem_features fields including null clears', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_set_rem_features',
        arguments: {
          remId: 'rem-456',
          isExtraCardDetail: true,
          todoStatus: 'finished',
          codeLanguage: null,
          isQuote: true,
        },
      },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('set_rem_features', {
      remId: 'rem-456',
      isExtraCardDetail: true,
      todoStatus: 'finished',
      codeLanguage: null,
      isQuote: true,
    });
  });

  it('should reject set_rem_features without any feature field', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_set_rem_features', arguments: { remId: 'rem-456' } },
    })) as ToolSuccessResult;

    expect(result.isError).toBe(true);
    expect(mockWsServer.sendRequest).not.toHaveBeenCalled();
  });

  it('should peel timeoutMs from write tool payloads', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_update_note',
        arguments: { remId: 'rem-456', title: 'New', timeoutMs: 45000 },
      },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith(
      'update_note',
      { remId: 'rem-456', title: 'New' },
      45000
    );
  });
});

describe('Tool Handlers - P1 capabilities', () => {
  let mockServer: MockMCPServer;
  let mockWsServer: { sendRequest: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    mockServer = new MockMCPServer();
    mockWsServer = {
      sendRequest: vi.fn().mockResolvedValue({ ok: true }),
    };
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger() as never);
  });

  it('should dispatch create_table, create_table_row, manage_portal, and create_link_rem', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_create_table',
        arguments: { title: 'Projects', columns: [{ name: 'Status', type: 'text' }] },
      },
    });
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_create_table_row',
        arguments: {
          tableRemId: 'table-1',
          title: 'Row One',
          values: { 'prop-1': { kind: 'text', text: 'Active' } },
        },
      },
    });
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_manage_portal',
        arguments: { operation: 'create', title: 'Portal', parentRemId: 'parent-1' },
      },
    });
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_create_link_rem',
        arguments: { url: 'https://example.com', title: 'Example', parentRemId: 'parent-1' },
      },
    });

    expect(mockWsServer.sendRequest).toHaveBeenNthCalledWith(1, 'create_table', {
      title: 'Projects',
      columns: [{ name: 'Status', type: 'text' }],
    });
    expect(mockWsServer.sendRequest).toHaveBeenNthCalledWith(2, 'create_table_row', {
      tableRemId: 'table-1',
      title: 'Row One',
      values: { 'prop-1': { kind: 'text', text: 'Active' } },
    });
    expect(mockWsServer.sendRequest).toHaveBeenNthCalledWith(3, 'manage_portal', {
      operation: 'create',
      title: 'Portal',
      parentRemId: 'parent-1',
    });
    expect(mockWsServer.sendRequest).toHaveBeenNthCalledWith(4, 'create_link_rem', {
      url: 'https://example.com',
      title: 'Example',
      parentRemId: 'parent-1',
    });
  });

  it('should dispatch query_cards with defaults and pass timeoutMs as the request timeout', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_query_cards',
        arguments: {
          rootRemId: 'root-1',
          study: 'reviewed',
          fields: ['remId', 'title', 'study'],
          timeoutMs: 45000,
        },
      },
    });

    expect(mockWsServer.sendRequest).toHaveBeenCalledWith(
      'query_cards',
      {
        rootRemId: 'root-1',
        study: 'reviewed',
        fields: ['remId', 'title', 'study'],
        limit: 50,
      },
      45000
    );
  });

  it('should reject query_cards without exactly one of rootRemId or tagRemId', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: { name: 'remnote_query_cards', arguments: {} },
    })) as ToolSuccessResult;

    expect(result.isError).toBe(true);
    expect(mockWsServer.sendRequest).not.toHaveBeenCalled();
  });

  it('should dispatch set_rich_text, set_image_size, set_font_size, and add_source', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_set_rich_text',
        arguments: {
          remId: 'rem-1',
          richText: ['plain ', { i: 'm', text: 'bold', b: true }],
        },
      },
    });
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_set_image_size',
        arguments: { remId: 'rem-1', width: 300 },
      },
    });
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_set_font_size',
        arguments: { remId: 'rem-1', size: 'H2' },
      },
    });
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_add_source',
        arguments: { remId: 'rem-1', sourceRemId: 'pdf-1' },
      },
    });

    expect(mockWsServer.sendRequest).toHaveBeenNthCalledWith(1, 'set_rich_text', {
      remId: 'rem-1',
      richText: ['plain ', { i: 'm', text: 'bold', b: true }],
    });
    expect(mockWsServer.sendRequest).toHaveBeenNthCalledWith(2, 'set_image_size', {
      remId: 'rem-1',
      scope: 'rem',
      width: 300,
    });
    expect(mockWsServer.sendRequest).toHaveBeenNthCalledWith(3, 'set_font_size', {
      remId: 'rem-1',
      size: 'H2',
    });
    expect(mockWsServer.sendRequest).toHaveBeenNthCalledWith(4, 'add_source', {
      remId: 'rem-1',
      sourceRemId: 'pdf-1',
    });
  });

  it('should forward superscript qId bullet links in remnote_set_rich_text and reject url+qId together', async () => {
    const richText = [
      { i: 'm', b: true, text: 'WE, THE PEOPLE OF INDIA' },
      ', having solemnly resolved to constitute India into a ',
      { i: 'm', sup: true, qId: 'fn-1', text: '1' },
      { i: 'm', b: true, text: '[SOVEREIGN SOCIALIST SECULAR DEMOCRATIC REPUBLIC]' },
      '\n',
      { i: 'm', sup: true, qId: 'fn-2', text: '2' },
      '[unity and integrity of the Nation];',
    ];
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_set_rich_text',
        arguments: { remId: 'preamble-1', richText },
      },
    });
    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('set_rich_text', {
      remId: 'preamble-1',
      richText,
    });

    mockWsServer.sendRequest.mockClear();
    const invalid = (await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_set_rich_text',
        arguments: {
          remId: 'preamble-1',
          richText: [{ i: 'm', text: '1', url: 'https://example.com', qId: 'fn-1' }],
        },
      },
    })) as ToolSuccessResult;
    expect(invalid.isError).toBe(true);
    expect(mockWsServer.sendRequest).not.toHaveBeenCalled();
  });

  it('should warn when remnote_create_note content looks like lettered MCQ options and pass through rootRemId/parentRemIds', async () => {
    mockWsServer.sendRequest.mockResolvedValueOnce({
      remIds: ['root-1', 'opt-a', 'opt-b'],
      titles: ['Q1', '(a) One', '(b) Two'],
      rootRemId: 'root-1',
      parentRemIds: [null, 'root-1', 'root-1'],
    });
    const res = (await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_create_note',
        arguments: { title: 'Q1', content: '- (a) One\n- (b) Two' },
      },
    })) as ToolSuccessResult;
    expect(res.isError).toBeUndefined();
    expect(res.structuredContent).toMatchObject({
      rootRemId: 'root-1',
      parentRemIds: [null, 'root-1', 'root-1'],
    });
    expect((res.structuredContent?.warnings as string[])?.[0]).toContain(
      'remnote_create_multiple_choice'
    );
  });

  it('should execute remnote_create_multiple_choice_batch sequentially and isolate per-item failures', async () => {
    mockWsServer.sendRequest
      .mockResolvedValueOnce({
        questionRemId: 'q-1',
        title: 'Q1',
        optionRemIds: ['o-1', 'o-2'],
        correctOptionId: 'o-1',
        correctOptionText: 'A',
      })
      .mockRejectedValueOnce(new Error('Simulated failure'))
      .mockResolvedValueOnce({
        questionRemId: 'q-3',
        title: 'Q3',
        optionRemIds: ['o-3', 'o-4'],
        correctOptionId: 'o-3',
        correctOptionText: 'Y',
      });

    const res = (await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_create_multiple_choice_batch',
        arguments: {
          parentRemId: 'quiz-parent',
          items: [
            { question: 'Q1', options: [{ text: 'A' }, { text: 'B' }], correctOption: 0 },
            { question: 'Q2', options: [{ text: 'C' }, { text: 'D' }], correctOption: '1' },
            { question: 'Q3', options: [{ text: 'X' }, { text: 'Y' }], correctOption: 1 },
          ],
        },
      },
    })) as ToolSuccessResult;

    expect(mockWsServer.sendRequest).toHaveBeenCalledTimes(3);
    expect(mockWsServer.sendRequest).toHaveBeenNthCalledWith(1, 'create_multiple_choice', {
      question: 'Q1',
      options: [{ text: 'A' }, { text: 'B' }],
      correctOption: 0,
      parentRemId: 'quiz-parent',
    });
    expect(res.structuredContent).toMatchObject({ total: 3, succeeded: 2, failed: 1 });
    expect(
      (res.structuredContent?.created as Array<{ index: number }>).map((c) => c.index)
    ).toEqual([0, 2]);
    expect(res.structuredContent?.failures).toEqual([
      { index: 1, question: 'Q2', error: 'Simulated failure' },
    ]);
  });

  it('should report an item with an out-of-range correctOption as a per-item failure and create valid items', async () => {
    mockWsServer.sendRequest
      .mockResolvedValueOnce({
        questionRemId: 'q-1',
        title: 'Q1',
        optionRemIds: ['o-1', 'o-2'],
        correctOptionId: 'o-1',
        correctOptionText: 'A',
      })
      .mockResolvedValueOnce({
        questionRemId: 'q-3',
        title: 'Q3',
        optionRemIds: ['o-3', 'o-4'],
        correctOptionId: 'o-4',
        correctOptionText: 'Y',
      });

    const res = (await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_create_multiple_choice_batch',
        arguments: {
          parentRemId: 'quiz-parent',
          items: [
            { question: 'Q1', options: [{ text: 'A' }, { text: 'B' }], correctOption: 0 },
            { question: 'Q2 bad', options: [{ text: 'C' }, { text: 'D' }], correctOption: 5 },
            { question: 'Q3', options: [{ text: 'X' }, { text: 'Y' }], correctOption: 1 },
          ],
        },
      },
    })) as ToolSuccessResult;

    expect(res.isError).toBeUndefined();
    expect(mockWsServer.sendRequest).toHaveBeenCalledTimes(2);
    expect(mockWsServer.sendRequest).toHaveBeenNthCalledWith(1, 'create_multiple_choice', {
      question: 'Q1',
      options: [{ text: 'A' }, { text: 'B' }],
      correctOption: 0,
      parentRemId: 'quiz-parent',
    });
    expect(mockWsServer.sendRequest).toHaveBeenNthCalledWith(2, 'create_multiple_choice', {
      question: 'Q3',
      options: [{ text: 'X' }, { text: 'Y' }],
      correctOption: 1,
      parentRemId: 'quiz-parent',
    });
    expect(res.structuredContent).toMatchObject({ total: 3, succeeded: 2, failed: 1 });
    expect(
      (res.structuredContent?.created as Array<{ index: number }>).map((c) => c.index)
    ).toEqual([0, 2]);
    expect(res.structuredContent?.failures).toEqual([
      {
        index: 1,
        question: 'Q2 bad',
        error: 'correctOption: correctOption index 5 is out of range (expected 0..1)',
      },
    ]);
  });

  it('should validate and dispatch remnote_get_referencing_rems', async () => {
    mockWsServer.sendRequest.mockResolvedValueOnce({
      remId: 'TKyDmwhgXK54YDW1f',
      targetTitle: 'Inflation',
      totalRaw: 2,
      totalUnique: 2,
      totalCount: 1,
      offset: 0,
      limit: 25,
      hasMore: false,
      results: [
        {
          remId: 'cell-1',
          title: 'concepts',
          headline: 'concepts',
          remType: 'descriptor',
          isProperty: true,
          parentRemId: 'row-1',
          parentTitle: 'PTGS-2025-1/',
          matchedTagOn: 'parent',
          referenceKind: 'primary',
        },
      ],
    });
    const res = (await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_get_referencing_rems',
        arguments: {
          remId: 'TKyDmwhgXK54YDW1f',
          tagRemId: 'H6heo9CTT0aJL3v8v',
          limit: 25,
          offset: 0,
        },
      },
    })) as ToolSuccessResult;
    expect(res.isError).toBeUndefined();
    expect(mockWsServer.sendRequest).toHaveBeenCalledWith('get_referencing_rems', {
      remId: 'TKyDmwhgXK54YDW1f',
      tagRemId: 'H6heo9CTT0aJL3v8v',
      includeParentTagged: true,
      limit: 25,
      offset: 0,
      view: 'standard',
    });
    expect(res.structuredContent).toMatchObject({ totalCount: 1, targetTitle: 'Inflation' });
  });

  it('should reject invalid image size scope combinations and invalid rich text elements', async () => {
    const badImage = (await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_set_image_size',
        arguments: { remId: 'rem-1', scope: 'descendants' },
      },
    })) as ToolSuccessResult;
    expect(badImage.isError).toBe(true);

    const badRichText = (await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_set_rich_text',
        arguments: { remId: 'rem-1', richText: [{ i: 'm', text: 'x', cId: 'not-allowed' }] },
      },
    })) as ToolSuccessResult;
    expect(badRichText.isError).toBe(true);
    expect(mockWsServer.sendRequest).not.toHaveBeenCalled();
  });

  it('should dispatch update_note richText tokens and mergeFromRemId', async () => {
    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_update_note',
        arguments: {
          remId: 'rem-1',
          richText: [
            { type: 'text', value: 'See ' },
            { type: 'rem', remId: 'target-1' },
          ],
          richTextBack: [{ type: 'text', value: 'Answer' }],
        },
      },
    });
    expect(mockWsServer.sendRequest).toHaveBeenLastCalledWith('update_note', {
      remId: 'rem-1',
      richText: [
        { type: 'text', value: 'See ' },
        { type: 'rem', remId: 'target-1' },
      ],
      richTextBack: [{ type: 'text', value: 'Answer' }],
    });

    await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_update_note',
        arguments: { remId: 'rem-1', mergeFromRemId: 'source-1' },
      },
    });
    expect(mockWsServer.sendRequest).toHaveBeenLastCalledWith('update_note', {
      remId: 'rem-1',
      mergeFromRemId: 'source-1',
    });
  });

  it('should reject update_note combining title and richText', async () => {
    const result = (await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_update_note',
        arguments: {
          remId: 'rem-1',
          title: 'Title',
          richText: [{ type: 'text', value: 'x' }],
        },
      },
    })) as ToolSuccessResult;

    expect(result.isError).toBe(true);
    expect(mockWsServer.sendRequest).not.toHaveBeenCalled();
  });
});

describe('Tool Handlers - plan journal', () => {
  it('should preview, apply, verify, and undo a move plan through MCP tools', async () => {
    const plansDir = await mkdtemp(join(tmpdir(), 'remnote-tools-plans-'));
    const previous = process.env.REMNOTE_PLANS_DIR;
    process.env.REMNOTE_PLANS_DIR = plansDir;
    try {
      const parents = new Map<string, string[]>([
        ['parentA', ['a1', 'a2']],
        ['parentB', ['b1']],
      ]);
      const titles: Record<string, string> = { a1: 'A1', a2: 'A2', b1: 'B1' };
      const sendRequest = vi.fn(async (action: string, payload: Record<string, unknown>) => {
        if (action === 'list_children') {
          const order = parents.get(String(payload.parentRemId)) ?? [];
          return {
            children: order.map((id) => ({
              remId: id,
              title: titles[id] ?? id,
              headline: titles[id] ?? id,
              remType: 'text',
              tags: [],
            })),
            hasMore: false,
            totalChildren: order.length,
          };
        }
        if (action === 'query_cards') {
          const order = parents.get(String(payload.rootRemId)) ?? [];
          return {
            results: order.map((id) => ({
              remId: id,
              cards: [],
              history: [],
              marks: {},
              tags: [],
            })),
            hasMore: false,
            scanned: order.length,
            totalResults: order.length,
          };
        }
        if (action === 'move_note') {
          const remId = String(payload.remId);
          const newParent = String(payload.newParentRemId);
          let oldParent: string | undefined;
          for (const [parentId, order] of parents) {
            if (order.includes(remId)) oldParent = parentId;
          }
          if (payload.dryRun !== false) {
            return {
              dryRun: true,
              title: titles[remId],
              oldParentRemId: oldParent,
              newParentRemId: newParent,
              position: payload.position ?? 'last',
            };
          }
          parents.set(
            oldParent!,
            parents.get(oldParent!)!.filter((id) => id !== remId)
          );
          const base = [...parents.get(newParent)!];
          let index: number;
          if (payload.position === 'first') {
            index = 0;
          } else if (payload.position === 'before' || payload.position === 'after') {
            const siblingIndex = base.indexOf(String(payload.siblingRemId));
            if (siblingIndex < 0) throw new Error('Sibling note not found');
            index = payload.position === 'before' ? siblingIndex : siblingIndex + 1;
          } else {
            index = base.length;
          }
          base.splice(index, 0, remId);
          parents.set(newParent, base);
          return { dryRun: false, remId, title: titles[remId], newParentRemId: newParent };
        }
        throw new Error(`Unexpected action: ${action}`);
      });
      const server = new MockMCPServer();
      registerAllTools(server as never, { sendRequest } as never, createMockLogger() as never);
      const call = async (name: string, args: Record<string, unknown>) =>
        (await server.callHandler(CallToolRequestSchema, {
          params: { name, arguments: args },
        })) as ToolSuccessResult;

      const preview = await call('remnote_plan_preview', {
        remId: 'a1',
        newParentRemId: 'parentB',
        position: 'first',
      });
      expect(preview.isError).toBeUndefined();
      const planId = preview.structuredContent?.planId as string;
      expect(planId).toBeTruthy();

      expect((await call('remnote_plan_verify', { planId })).structuredContent).toMatchObject({
        state: 'original',
        intact: true,
      });
      expect((await call('remnote_plan_apply', { planId })).structuredContent).toMatchObject({
        phase: 'applied',
        state: 'applied',
        intact: true,
      });
      expect((await call('remnote_plan_verify', { planId })).structuredContent).toMatchObject({
        state: 'applied',
        intact: true,
      });
      expect((await call('remnote_plan_undo', { planId })).structuredContent).toMatchObject({
        phase: 'restored',
        state: 'original',
        intact: true,
      });
      expect(parents.get('parentA')).toEqual(['a1', 'a2']);
      expect(parents.get('parentB')).toEqual(['b1']);

      const reorderPreview = await call('remnote_plan_preview', {
        action: 'reorder',
        parentRemId: 'parentA',
        order: ['a2', 'a1'],
      });
      expect(reorderPreview.isError).toBeUndefined();
      expect(reorderPreview.structuredContent).toMatchObject({
        action: 'reorder',
        parentRemId: 'parentA',
        beforeOrders: [{ parentRemId: 'parentA', order: ['a1', 'a2'] }],
        afterOrders: [{ parentRemId: 'parentA', order: ['a2', 'a1'] }],
        moves: [{ remId: 'a2', newParentRemId: 'parentA', position: 'before', siblingRemId: 'a1' }],
      });
      const reorderId = reorderPreview.structuredContent?.planId as string;
      expect(reorderId).toBeTruthy();
      expect(
        (await call('remnote_plan_verify', { planId: reorderId })).structuredContent
      ).toMatchObject({ state: 'original', intact: true, completed: 0, total: 1 });
      expect(
        (await call('remnote_plan_apply', { planId: reorderId })).structuredContent
      ).toMatchObject({ phase: 'applied', state: 'applied', intact: true, completed: 1, total: 1 });
      expect(parents.get('parentA')).toEqual(['a2', 'a1']);
      expect(
        (await call('remnote_plan_undo', { planId: reorderId })).structuredContent
      ).toMatchObject({ phase: 'restored', state: 'original', intact: true });
      expect(parents.get('parentA')).toEqual(['a1', 'a2']);

      const sortedPreview = await call('remnote_plan_preview', {
        action: 'reorder',
        parentRemId: 'parentA',
        sort: { by: 'title', direction: 'desc' },
      });
      expect(sortedPreview.isError).toBeUndefined();
      expect(sortedPreview.structuredContent).toMatchObject({
        action: 'reorder',
        sort: { by: 'title', direction: 'desc' },
        afterOrders: [{ parentRemId: 'parentA', order: ['a2', 'a1'] }],
      });
    } finally {
      if (previous === undefined) delete process.env.REMNOTE_PLANS_DIR;
      else process.env.REMNOTE_PLANS_DIR = previous;
      await rm(plansDir, { recursive: true, force: true });
    }
  });

  it('validates and dispatches remnote_create_multiple_choice', async () => {
    const mockServer = new MockMCPServer();
    const expected = {
      questionRemId: 'q1',
      title: 'Which is prime?',
      optionRemIds: ['o2', 'o1'],
      correctOptionId: 'o2',
      correctOptionText: '2',
      tagRemIds: ['tag-1'],
      frontCardHint: 'Smallest prime',
    };
    const sendRequest = vi.fn().mockResolvedValue(expected);
    const mockWsServer = {
      sendRequest,
      isConnected: vi.fn().mockReturnValue(true),
      getServerVersion: vi.fn().mockReturnValue('0.24.0'),
      getBridgeVersion: vi.fn().mockReturnValue('0.24.0'),
    };
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger() as never);

    const ok = (await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_create_multiple_choice',
        arguments: {
          question: 'Which is prime?',
          options: [{ text: '4' }, { text: '2', rationale: 'Smallest prime' }],
          correctOption: 1,
          parentRemId: 'p1',
          tagRemIds: ['tag-1'],
          explanation: 'Only even prime',
          frontCardHint: 'Smallest prime',
          timeoutMs: 90000,
        },
      },
    })) as ToolSuccessResult;

    expect(ok.isError).toBeUndefined();
    expect(ok.structuredContent).toEqual(expected);
    expect(sendRequest).toHaveBeenCalledWith(
      'create_multiple_choice',
      {
        question: 'Which is prime?',
        options: [{ text: '4' }, { text: '2', rationale: 'Smallest prime' }],
        correctOption: 1,
        parentRemId: 'p1',
        tagRemIds: ['tag-1'],
        explanation: 'Only even prime',
        frontCardHint: 'Smallest prime',
      },
      90000
    );

    sendRequest.mockClear();

    const invalidCases = [
      {
        question: 'One option?',
        options: [{ text: 'Only' }],
        correctOption: 0,
      },
      {
        question: 'Dup options?',
        options: [{ text: 'Same' }, { text: ' Same ' }],
        correctOption: 0,
      },
      {
        question: 'Bad correctOption?',
        options: [{ text: 'A' }, { text: 'B' }],
        correctOption: 'C',
      },
      {
        question: 'Unsupported back hint field?',
        options: [{ text: 'A' }, { text: 'B' }],
        correctOption: 0,
        backCardHint: 'nope',
      },
      {
        question: 'Blank front hint?',
        options: [{ text: 'A' }, { text: 'B' }],
        correctOption: 0,
        frontCardHint: '   ',
      },
    ];

    for (const args of invalidCases) {
      const bad = (await mockServer.callHandler(CallToolRequestSchema, {
        params: { name: 'remnote_create_multiple_choice', arguments: args },
      })) as { isError?: boolean };
      expect(bad.isError).toBe(true);
    }
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('includes aliasDetails schema on remnote_read_note outputSchema', () => {
    const readTool = ALL_TOOLS.find((tool) => tool.name === 'remnote_read_note');
    const props = (readTool?.outputSchema as { properties?: Record<string, unknown> } | undefined)
      ?.properties;
    expect(props?.aliasDetails).toBeDefined();
  });

  it('validates and dispatches remnote_get_daily_doc and rejects invalid calendar dates', async () => {
    expect(GET_DAILY_DOC_TOOL.name).toBe('remnote_get_daily_doc');
    const mockServer = new MockMCPServer();
    const expected = {
      date: '2026-12-21',
      remId: 'daily-1',
      title: 'December 21st, 2026',
      headline: 'December 21st, 2026',
      remType: 'dailyDocument',
    };
    const sendRequest = vi.fn().mockResolvedValue(expected);
    const mockWsServer = {
      sendRequest,
      isConnected: vi.fn().mockReturnValue(true),
      getServerVersion: vi.fn().mockReturnValue('0.24.0'),
      getBridgeVersion: vi.fn().mockReturnValue('0.24.0'),
    };
    registerAllTools(mockServer as never, mockWsServer as never, createMockLogger() as never);

    const ok = (await mockServer.callHandler(CallToolRequestSchema, {
      params: {
        name: 'remnote_get_daily_doc',
        arguments: {
          date: '2026-12-21',
          depth: 1,
          contentMode: 'none',
          view: 'full',
          timeoutMs: 45000,
        },
      },
    })) as ToolSuccessResult;
    expect(ok.isError).toBeUndefined();
    expect(ok.structuredContent).toEqual(expected);
    expect(sendRequest).toHaveBeenCalledWith(
      'get_daily_doc',
      {
        date: '2026-12-21',
        depth: 1,
        contentMode: 'none',
        view: 'full',
        ancestorDepth: 0,
        childLimit: 100,
        maxContentLength: 100000,
        includeMediaMetadata: false,
      },
      45000
    );

    sendRequest.mockClear();
    for (const date of ['2026/12/21', '2026-02-30', '   ']) {
      const bad = (await mockServer.callHandler(CallToolRequestSchema, {
        params: { name: 'remnote_get_daily_doc', arguments: { date } },
      })) as { isError?: boolean };
      expect(bad.isError).toBe(true);
    }
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('advertises literal on text properties, schemaOnly/options on read_table, and isTable on read/search outputs', () => {
    const readTool = ALL_TOOLS.find((tool) => tool.name === 'remnote_read_note');
    const searchTool = ALL_TOOLS.find((tool) => tool.name === 'remnote_search');
    const readTableTool = ALL_TOOLS.find((tool) => tool.name === 'remnote_read_table');
    const setPropTool = ALL_TOOLS.find((tool) => tool.name === 'remnote_set_property');

    expect(
      (readTool?.outputSchema as { properties?: Record<string, unknown> })?.properties?.isTable
    ).toBeDefined();
    expect(
      (
        searchTool?.outputSchema as {
          properties?: { results?: { items?: { properties?: Record<string, unknown> } } };
        }
      )?.properties?.results?.items?.properties?.isTable
    ).toBeDefined();
    expect(
      (readTableTool?.inputSchema as { properties?: Record<string, unknown> })?.properties
        ?.schemaOnly
    ).toBeDefined();
    expect(
      (readTableTool?.outputSchema as { properties?: Record<string, unknown> })?.properties
        ?.schemaOnly
    ).toBeDefined();
    expect(
      (
        readTableTool?.outputSchema as {
          properties?: { columns?: { items?: { properties?: Record<string, unknown> } } };
        }
      )?.properties?.columns?.items?.properties?.options
    ).toBeDefined();
    const valueOneOf =
      (
        setPropTool?.inputSchema as {
          properties?: { value?: { oneOf?: Array<{ properties?: Record<string, unknown> }> } };
        }
      )?.properties?.value?.oneOf ?? [];
    expect(valueOneOf[0]?.properties?.literal).toBeDefined();
  });
});
