// Files that the person sends in the chat are handled by code before any turn of the model (whatsapp.ts).
// WhatsApp delivers several files as several messages a few seconds apart, so they are collected first: a batch ends
// BATCH_WAIT_MS after its last file. One document goes to the price path; several become one proposal.
// Pure: the clock and everything that reads, sends or starts a turn come in from outside, so tests use a fake clock.

export const BATCH_WAIT_MS = 6_000;
export const MAX_BATCH = 10; // documents in one batch; more files in it are left out

export type SentDoc = { files: { data: Buffer; type: string }[]; caption: string };

// Collects the items of each person until no new one came for `wait` milliseconds, then flushes them together.
// `started` runs once, for the first item of a batch (the line "I am reading it"), unless `answering` says that a turn is
// answering them right now (the Gmail scan, a reply): then that line would land in the middle of, or after, that
// turn's answer, so it is left out; the document's own result still follows.
export function batcher<T>(o: { wait?: number; setTimer(fn: () => void, ms: number): unknown; clearTimer(t: unknown): void; started(owner: string, item: T): Promise<unknown>; flush(owner: string, items: T[]): Promise<unknown>; answering?(owner: string): boolean }) {
  const open = new Map<string, { items: T[]; timer: unknown }>();
  const log = (e: unknown) => console.error("document batch:", e instanceof Error ? e.message : e);
  return {
    add(owner: string, item: T) {
      const b = open.get(owner);
      if (b) o.clearTimer(b.timer);
      const batch = b ?? { items: [], timer: undefined };
      if (batch.items.length < MAX_BATCH) batch.items.push(item);
      batch.timer = o.setTimer(() => {
        open.delete(owner);
        o.flush(owner, batch.items).catch(log);
      }, o.wait ?? BATCH_WAIT_MS);
      open.set(owner, batch);
      if (!b && !o.answering?.(owner)) o.started(owner, item).catch(log);
    },
    collecting: (owner: string) => open.has(owner),
  };
}

// A caption that asks or says something, not only a word or two: the model answers it after the code message.
export const wantsAnswer = (caption: string) => /\?/.test(caption) || caption.trim().split(/\s+/).filter(Boolean).length >= 3;

export type BatchDeps = {
  // One document: the price path (read, search, intro with buttons). "no-price": no provider with a price each month.
  single(owner: string, doc: SentDoc): Promise<"intro" | "no-price" | "failed">;
  // The document as before: loaded as their document, and a turn of the model with a note (it may offer the clause check).
  fallback(owner: string, doc: SentDoc, caption: string): Promise<unknown>;
  // One document of several: its facts and its deal, put on the list of contracts. null: no price each month.
  read(owner: string, doc: SentDoc): Promise<number | null>;
  // One proposal for the contracts read: total documents read, the deals with a price, how many had none, how many failed.
  propose(owner: string, total: number, deals: number[], noPrice: number, failed: number): Promise<unknown>;
  // A turn of the model for their caption, after code handled the files.
  turn(owner: string, caption: string): Promise<unknown>;
};

export async function handleDocuments(owner: string, docs: SentDoc[], d: BatchDeps) {
  const caption = docs.map((x) => x.caption.trim()).filter(Boolean).join("\n");
  if (docs.length === 1) {
    const r = await d.single(owner, docs[0]);
    // The fallback turn reads the caption itself.
    if (r === "no-price") return d.fallback(owner, docs[0], caption);
  } else {
    const deals: number[] = [];
    let noPrice = 0;
    let failed = 0;
    for (const doc of docs) {
      const deal = await d.read(owner, doc).catch((e: unknown) => (console.error("batch read:", e instanceof Error ? e.message : e), undefined));
      if (deal === undefined) failed++;
      else if (deal === null) noPrice++;
      else if (!deals.includes(deal)) deals.push(deal);
    }
    await d.propose(owner, docs.length, deals, noPrice, failed);
  }
  if (wantsAnswer(caption)) await d.turn(owner, caption);
}
