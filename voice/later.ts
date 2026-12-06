// Messages that arrive while a turn of the agent runs for the same person: kept, not turned away. When that turn
// ends they go to the agent together, as one turn, so a burst of short messages is read as one.
export function laterQueue(run: (from: string, text: string) => Promise<unknown>, after: (from: string) => Promise<unknown> | undefined) {
  const waiting = new Map<string, string[]>();
  // true for the first message held while this turn runs (the caller tells them once that it is coming).
  return (from: string, text: string) => {
    const held = waiting.get(from);
    if (held) return held.push(text), false;
    waiting.set(from, [text]);
    void (after(from) ?? Promise.resolve())
      .catch(() => {})
      .then(() => {
        const all = waiting.get(from) ?? [];
        waiting.delete(from);
        return run(from, all.join("\n\n"));
      })
      .catch((e) => console.error("held message:", e instanceof Error ? e.message : e));
    return true;
  };
}
