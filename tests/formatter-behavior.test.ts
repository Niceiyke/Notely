import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatWithPrettier, parserForFile } from '../src/editor/formatter.ts';

describe('lazy formatter behavior', () => {
  it('formats JSON via dynamically imported prettier', async () => {
    assert.equal(parserForFile('doc.json'), 'json');
    const out = await formatWithPrettier('{"b":2,"a":1}', 'doc.json');
    assert.ok(out.includes('"b": 2'), 'formats JSON with spacing');
    assert.ok(out.trim().endsWith('}'), 'returns complete JSON document');
  });

  it('formats JS via dynamically imported babel plugin', async () => {
    assert.equal(parserForFile('app.js'), 'babel');
    const out = await formatWithPrettier('const x=1', 'app.js');
    assert.ok(out.includes('const x = 1'), 'formats JS');
  });

  it('rejects unsupported parsers', async () => {
    assert.equal(parserForFile('notes.txt'), null);
    await assert.rejects(() => formatWithPrettier('hi', 'notes.txt'));
  });
});
