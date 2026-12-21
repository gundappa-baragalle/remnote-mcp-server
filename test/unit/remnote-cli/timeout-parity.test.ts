import { describe, expect, it } from 'vitest';
import { createProgram } from '../../../src/remnote-cli/cli.js';
import { ALL_TOOLS } from '../../../src/tools/index.js';

describe('CLI --timeout-ms parity with MCP tools', () => {
  it('exposes --timeout-ms on every bridge-backed CLI command', () => {
    const program = createProgram('0.25.0-test');
    const commandsWithoutTimeoutOption = new Set(['status']);

    // Sanity check: confirm every tool without timeoutMs is non-bridge metadata.
    const toolsWithoutTimeout = ALL_TOOLS.filter(
      (tool) =>
        !(tool.inputSchema as { properties?: Record<string, unknown> }).properties?.timeoutMs
    ).map((tool) => tool.name);
    expect(toolsWithoutTimeout.sort()).toEqual(['remnote_get_playbook', 'remnote_status']);

    const missing = program.commands
      .filter((cmd) => !commandsWithoutTimeoutOption.has(cmd.name()))
      .filter((cmd) => !cmd.options.some((opt) => opt.long === '--timeout-ms'))
      .map((cmd) => cmd.name());

    expect(missing).toEqual([]);
  });
});
