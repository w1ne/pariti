// Company membership is separate from personal phone/Clerk identity.
// This store does not grant access to personal accounts or Google credentials.
import { createClient } from '@libsql/client';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
export type Role = 'owner' | 'member';
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
export function workspaceStore(dir: string) {
  const db = createClient({url: `file:${dir}/pariti.db`});
  const ready = db.batch([
    'CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, name TEXT NOT NULL, owner TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS workspace_members (workspace TEXT NOT NULL, actor TEXT NOT NULL, PRIMARY KEY(workspace, actor))',
    'CREATE TABLE IF NOT EXISTS workspace_invites (digest TEXT PRIMARY KEY, workspace TEXT NOT NULL, expires INTEGER NOT NULL)'
  ], 'write');
  async function role(workspace: string, actor: string): Promise<Role | null> {
    await ready;
    const {rows} = await db.execute({sql: 'SELECT CASE WHEN owner = ? THEN \'owner\' ELSE \'member\' END AS role FROM workspaces WHERE id = ? AND (owner = ? OR EXISTS (SELECT 1 FROM workspace_members WHERE workspace = workspaces.id AND actor = ?))', args:[actor,workspace,actor,actor]});
    return (rows[0]?.role as Role | undefined) ?? null;
  }
  return {
    role,
    async create(actor: string, name: string) {
      await ready;
      name = name.trim();
      if (!actor || !name || name.length > 100) throw new Error('Invalid workspace');
      const id = randomUUID();
      await db.execute({sql:'INSERT INTO workspaces VALUES (?, ?, ?)',args:[id,name,actor]});
      return {id,name,role:'owner' as const};
    },
    async list(actor: string) {
      await ready;
      const {rows} = await db.execute({sql:'SELECT id, name, CASE WHEN owner = ? THEN \'owner\' ELSE \'member\' END AS role FROM workspaces WHERE owner = ? OR EXISTS (SELECT 1 FROM workspace_members WHERE workspace = workspaces.id AND actor = ?) ORDER BY name',args:[actor,actor,actor]});
      return rows.map(r => ({id:String(r.id),name:String(r.name),role:r.role as Role}));
    },
    async invite(workspace: string, actor: string, now = Date.now()) {
      if (await role(workspace,actor) !== 'owner') throw new Error('Forbidden');
      const token = randomBytes(32).toString('base64url');
      await db.execute({sql:'INSERT INTO workspace_invites VALUES (?, ?, ?)',args:[hash(token),workspace,now+7*86400000]});
      return token;
    },
    async join(token: string, actor: string, now = Date.now()) {
      await ready;
      if (!actor || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new Error('Invalid invite');
      const tx = await db.transaction('write');
      try {
        const {rows} = await tx.execute({sql:'SELECT workspace FROM workspace_invites WHERE digest = ? AND expires > ?',args:[hash(token),now]});
        if (!rows[0]) throw new Error('Invalid or expired invite');
        const workspace = String(rows[0].workspace);
        await tx.execute({sql:'INSERT OR IGNORE INTO workspace_members VALUES (?, ?)',args:[workspace,actor]});
        await tx.execute({sql:'DELETE FROM workspace_invites WHERE digest = ?',args:[hash(token)]});
        await tx.commit();
        return workspace;
      } catch (e) { await tx.rollback(); throw e; } finally {tx.close();}
    },
    async remove(workspace: string, actor: string, member: string) {
      if (await role(workspace,actor) !== 'owner') throw new Error('Forbidden');
      await db.execute({sql:'DELETE FROM workspace_members WHERE workspace = ? AND actor = ?',args:[workspace,member]});
    },
    close() {db.close();}
  };
}
