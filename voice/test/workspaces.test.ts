import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { workspaceStore } from '../workspaces.ts';
test('workspace membership, isolation, owner-only invites and revocation', async () => {
  const dir = mkdtempSync(join(tmpdir(),'pariti-team-'));
  const store = workspaceStore(dir);
  try {
    const a = await store.create('alice','Acme');
    const b = await store.create('bob','Other');
    assert.equal(await store.role(a.id,'bob'),null);
    await assert.rejects(store.invite(a.id,'bob'),/Forbidden/);
    const token = await store.invite(a.id,'alice');
    assert.equal(await store.join(token,'bob'),a.id);
    await assert.rejects(store.join(token,'eve'),/Invalid/);
    assert.equal(await store.role(a.id,'bob'),'member');
    assert.equal(await store.role(b.id,'alice'),null);
    assert.equal((await store.list('bob')).length,2);
    await assert.rejects(store.remove(a.id,'bob','alice'),/Forbidden/);
    await store.remove(a.id,'alice','bob');
    assert.equal(await store.role(a.id,'bob'),null);
    const expired = await store.invite(a.id,'alice',0);
    await assert.rejects(store.join(expired,'eve'),/expired/);
  } finally {store.close(); rmSync(dir,{recursive:true,force:true});}
});
