"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { howItWorks, StoryMessage } from "@/content/site";
import { Icon } from "./icons";
import { btn } from "./ui";

type Props = typeof howItWorks;
type Msg = StoryMessage & { user?: boolean; file?: boolean };

const stageForBeat = (beat: number) => [0, 1, 1, 2, 3, 4][beat] ?? 0;
const stageForProgress = (p: number) => Math.min(4, Math.max(0, Math.floor(p * 5)));
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** "How Pariti works": a tall section whose pinned phone plays the chat while you scroll. Steps and the Send button also drive it. */
export function HowItWorks({ id, eyebrow, title, steps, phone, story }: Props) {
  const [beat, setBeat] = useState(0);
  const [pick, setPick] = useState(0);
  const [picked, setPicked] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const section = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const scrollStage = useRef(-1);

  const offer = story.offers[pick] ?? story.offers[0];
  const fill = (s: string) =>
    s.replace("{name}", offer.name).replace("{price}", offer.price).replace("{saved}", String((story.before - offer.monthlyPrice) * 12));

  // The chat so far: each beat's messages, with the customer's reply between beats.
  const messages: Msg[] = [];
  story.groups.slice(0, beat + 1).forEach((group, i) => {
    group.forEach((m) => messages.push({ ...m, text: m.text && fill(m.text) }));
    const reply = story.replies[i];
    if (i < beat && reply) messages.push({ user: true, file: reply.file, text: fill(reply.text) });
  });

  const reply = story.replies[beat];
  const draft = beat === 4 ? (picked && reply ? fill(reply.text) : "") : reply && beat < 3 ? fill(reply.text) : "";
  const stage = stageForBeat(beat);

  const goToStage = useCallback((next: number) => {
    const el = section.current;
    if (!el) return;
    const travel = el.offsetHeight - window.innerHeight;
    const top = window.scrollY + el.getBoundingClientRect().top + ((next + 0.05) * travel) / 5;
    window.scrollTo({ top, behavior: reduced() ? "instant" : "smooth" });
  }, []);

  // Scroll drives the story: five equal stretches of the section, one per step.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const el = section.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const travel = el.offsetHeight - window.innerHeight;
      if (rect.top > 0 || rect.bottom < window.innerHeight || travel <= 0) return;
      const next = stageForProgress(-rect.top / travel);
      if (next !== scrollStage.current) {
        scrollStage.current = next;
        setBeat(steps[next] ? steps[next].beat : 0);
        setShowOptions(false);
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    update();
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [steps]);

  // Keep the newest message in view.
  useEffect(() => {
    body.current?.scrollTo({ top: body.current.scrollHeight, behavior: reduced() ? "instant" : "smooth" });
  }, [beat, showOptions, pick]);

  const send = () => {
    if (beat === 0 || beat === 2 || beat === 4) goToStage(stageForBeat(beat + 1));
    else setBeat(beat + 1);
  };

  return (
    <section id={id} ref={section} className="scroll-story bg-muted border-y border-border">
      <div className="story-pin">
        <div className="container-wide story-layout">
          <div className="story-copy">
            <span className="eyebrow text-muted-foreground mb-4">{eyebrow}</span>
            <h2 className="section-title">{title}</h2>
            <div className="story-steps">
              {steps.map((s, i) => (
                <button key={s.title} type="button" className={btn.step} aria-pressed={stage === i} onClick={() => goToStage(i)}>
                  <span className="step-number">{String(i + 1).padStart(2, "0")}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block font-semibold text-sm">{s.title}</span>
                    <span className={`step-detail block text-xs mt-1 font-normal ${stage === i ? "text-primary-foreground/70" : "text-muted-foreground"}`}>{s.detail}</span>
                  </span>
                  <Icon name="arrow-up-right" className="size-4 shrink-0" />
                </button>
              ))}
            </div>
          </div>
          <div className="story-phone-wrap">
            <div className="phone story-phone">
              <div className="flex items-center justify-between bg-primary text-primary-foreground px-5 pt-3 pb-2 text-[10px]">
                <span>{phone.clock}</span>
                <span>{phone.status}</span>
              </div>
              <div className="bg-primary text-primary-foreground flex items-center gap-3 px-4 pb-4 pt-3">
                <span className="brand-mark border border-primary-foreground/20">=</span>
                <div>
                  <p className="text-sm font-bold">
                    {phone.name} <Icon name="shield-check" className="size-3 inline text-lime" />
                  </p>
                  <p className="text-[10px] opacity-70">{phone.subtitle}</p>
                </div>
              </div>
              <div className="chat-body story-chat-body" ref={body} aria-live="polite">
                {showOptions ? (
                  <div className="offer-view">
                    <button className={btn.back} onClick={() => setShowOptions(false)}>
                      <Icon name="arrow-left" className="size-3" />
                      {story.backButton}
                    </button>
                    <h3 className="font-bold mt-3 mb-4">{story.optionsTitle}</h3>
                    {story.offers.map((o, i) => (
                      <div className="chat-offer" key={o.name}>
                        <p className="text-xs text-muted-foreground">{o.tag}</p>
                        <h4 className="font-semibold mt-1">{o.name}</h4>
                        <p className="font-bold text-lg my-2">
                          {o.price} <span className="text-xs font-normal">{story.perMonth}</span>
                        </p>
                        <p className="whitespace-pre-line text-xs leading-relaxed">{o.pros}</p>
                        <p className="whitespace-pre-line text-xs text-muted-foreground mt-2">{o.cons}</p>
                        <button
                          className={btn.pick}
                          onClick={() => {
                            setPick(i);
                            setPicked(true);
                            setShowOptions(false);
                          }}
                        >
                          {story.pickButton} <Icon name="arrow-up-right" className="size-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  messages.map((m, i) =>
                    m.divider ? (
                      <p key={`d${i}`} className="text-center text-[10px] text-muted-foreground chat-arrival">
                        {m.divider}
                      </p>
                    ) : (
                      <div key={`b${i}`} className={`chat-bubble chat-arrival ${m.user ? "user" : ""}`}>
                        {m.title ? <p className="font-semibold mb-2">{m.title}</p> : null}
                        <p className="whitespace-pre-line">
                          {m.file ? <Icon name="paperclip" className="inline size-4 mr-2" /> : null}
                          {m.text}
                        </p>
                        {m.options ? (
                          <button className={btn.openOptions} onClick={() => setShowOptions(true)}>
                            {story.optionsButton} <Icon name="arrow-up-right" className="size-3" />
                          </button>
                        ) : null}
                        <small>
                          9:4{i % 10} {m.user ? <Icon name="check-check" className="inline size-3" /> : null}
                        </small>
                      </div>
                    ),
                  )
                )}
              </div>
              <div className="story-composer">
                <div className="story-draft text-muted-foreground">{draft || phone.emptyDraft}</div>
                <button className={btn.send} type="button" aria-label={phone.sendLabel} disabled={!draft || showOptions} onClick={send}>
                  <Icon name="send" className="size-4" />
                </button>
              </div>
            </div>
            <p className="story-caption text-center text-xs text-muted-foreground">{phone.caption}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
