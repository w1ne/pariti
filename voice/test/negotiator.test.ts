import { test } from "node:test";
import assert from "node:assert/strict";
import { PLAIN } from "../plain.ts";
import { SPOKEN, callInstructions, checkOutcome, checkPlan, outcomeInstructions, planInstructions, offersText, type CallBrief, type Negotiation, type Plan, type PlanInput } from "../../web/lib/negotiator.ts";

const plan: Plan = {
  goal: { ask: "The price Yettel gives new customers for the same plan", price: 7490, currency: "HUF", source: "https://example.com/yettel" },
  standards: [{ fact: "Yettel offers Home Internet 500 to new customers for 7 490 HUF each month", source: "https://example.com/yettel" }],
  leverage: { line: "The loyalty period ended on 1 March 2026, and Zsofia Varga-Test compares offers.", weak: false },
  brings: ["Six years as a customer"],
  trades: { accepts: ["A new 12-month loyalty period"], keeps: ["500 Mbit/s or more"] },
  theirWants: ["Keep the customer"],
  questions: ["Which plans do you have for me now?", "Is there a loyalty offer?"],
  requests: ["Lower the price to 7 490 HUF each month", "Name the most favourable plan"],
  stop: "The goal is reached, or two refusals with a reason.",
  mustNotSay: ["Do not say the lowest price she accepts"],
  unknown: [],
};

const now = { company: "Zorbatel", plan: "Quasar Home 777", monthly: 9990, currency: "HUF", detail: "500 Mbit/s", loyalty: "ended on 1 March 2026" };
const current: Negotiation = { kind: "current", company: "Zorbatel", service: "home internet", now, plan, identity: "the name Zsofia Varga-Test and the contract number QX-90817" };
const base: CallBrief = { customer: "Zsofia Varga-Test", job: "Lower the monthly price.", language: "English", email: "zsofia.quux@example.com" };

const generic = (x: Partial<CallBrief> = {}) => callInstructions({ customer: "Anna Kovacs", job: "Fix the roof.", language: "English", ...x });
const other = (x: Partial<Negotiation> = {}) =>
  callInstructions({ ...base, negotiation: { kind: "other", company: "One", service: "home internet", now, identity: "QX-90817", ...x } });

test("generic keeps the team's sentences and adds the shared blocks", () => {
  const price = generic({ email: "a@example.com" });
  const asks = generic({ asks: ["Shorten the notice period.", "Remove the yearly increase."], bestOffer: "Roofer B: 400 000 HUF" });
  for (const s of [
    "You are an AI assistant on a phone call, calling a business on behalf of a customer named Anna Kovacs.",
    "Open in English, in the polite formal register, in short natural sentences, one question at a time. If they answer you in another language, switch to it at once and stay in it. A name, an address or an accent alone is no reason to switch.\n" + SPOKEN,
    "Say the opening in two or three short turns, not in one long sentence.",
    "Open by saying that you are Pariti, an AI negotiation assistant acting on behalf of Anna Kovacs,",
    "Why you are calling: Fix the roof.",
    "Never invent offers, facts or deadlines. Never agree to buy, book, sign or pay for anything: say the customer will decide after reading it in writing.",
    "Repeat every price and date back to confirm it. When you have the price, or they cannot give one, thank them, say goodbye, then call report_outcome.",
    'Recordings. You cannot press phone keys, and saying "press 8" does nothing. While a recording speaks, say nothing at all.',
    "If no person comes, call report_outcome with reached_person false and the blocker (menu, hold or voicemail), and write in the summary what you heard.",
    "with no talk about the matter between them",
    'For a different product, say: "Today I ask only about this matter.',
    SPOKEN,
    "How you behave:",
    "When the call leaves the plan",
    'After a no, do not repeat the request. First ask: "What would make this possible?" If the answer is still no, ask: "Who can decide this?"',
    "- When they explain a limit, first say their reason back in a few of their own words, then ask one question. Use their reason, not a ready sentence.",
    "- Ask one question in each turn, then wait.",
    "In report_outcome write only what was said on this call. Leave out every field that nobody spoke about. Never fill a field with a guess.",
    'Can we continue? Or do you want to leave a message for Anna Kovacs?',
    "Today I ask only about this matter.",
  ])
    for (const p of [price, asks]) assert.ok(p.includes(s), s);
  assert.ok(price.includes("Your goal is an all-in price (parts, labour, fees and tax included) and the earliest date they can do it. Ask them to send the quote in writing to a@example.com."));
  assert.ok(price.includes("The customer has no other offer yet, so do not claim one."));
  assert.ok(asks.includes("Your goal is to go through these requested contract changes one at a time, in this order, and for each learn whether they accept it, refuse it, or propose something else:\n1. Shorten the notice period.\n2. Remove the yearly increase.\nAsk them to send the revised contract in writing."));
  assert.ok(asks.includes("The customer already has this real competing offer, which you may mention once to ask whether they can do better: Roofer B: 400 000 HUF"));
  assert.ok(price.includes("Say that you have no document with you."));
  assert.ok(!price.includes("A different plan of the same"));
  assert.ok(price.endsWith("Never fill a field with a guess."), "the report rule is the last line");
  assert.ok(!price.includes("Put each offer in offers"));
  assert.ok(!price.includes("Use the blocker no_offer"));
  assert.ok(!price.includes("After the last answer of a person"), "generic keeps the team's own goodbye line");
  assert.ok(price.includes("Say that Anna Kovacs will contact them."));
  for (const p of [price, asks]) assert.doesNotMatch(p, /undefined|\$\{|\{[a-zA-Z]/);
});

test("current needs a plan", () => {
  assert.throws(() => callInstructions({ ...base, negotiation: { ...current, plan: undefined } }), /plan/);
});

test("current claims a permission only when there is one", () => {
  const without = callInstructions({ ...base, negotiation: current });
  const withIt = callInstructions({ ...base, negotiation: { ...current, permission: true } });
  assert.ok(!without.includes("gave you a signed permission"));
  assert.ok(without.includes("Say that you have no document with you. Ask how Zsofia Varga-Test can give permission."));
  assert.ok(withIt.includes("If they ask if you may act for Zsofia Varga-Test, say that Zsofia Varga-Test gave you a signed permission."));
  assert.ok(withIt.includes("Say that Zsofia Varga-Test signed it and ask where to send it."));
});

test("current has the plan, the leverage, the identity, the email and the four steps", () => {
  const p = callInstructions({ ...base, negotiation: { ...current, callback: "+36 1 555 0100" } });
  for (const s of [
    "You are Pariti, an AI assistant on a phone call. You call Zorbatel for its customer Zsofia Varga-Test.",
    'Turn 1. Say only this: "Hello. I am Pariti, an AI assistant. Is this Zorbatel?" Then stop and wait for the answer. Do not say the name Zsofia Varga-Test in this turn.',
    'Turn 2, only after they confirmed that this is Zorbatel. Say first: "I call for your customer Zsofia Varga-Test." Then say in one short sentence, with a pronoun and not the name, that the customer has Quasar Home 777 for about 10 000 HUF each month and wants a lower price. Then ask your first question in the same turn.',
    "Do not talk about permission, approval, notes or your instructions unless they ask. Say only what moves the call forward.",
    "Whenever they ask why you call, or do not understand you, give the reason in one sentence: your customer wants a lower price for home internet. Then ask your question again in simpler words.",
    'When they repeat your question back or sound puzzled, they did not understand it. Do not go to the next question. Ask the same thing again in other, simpler words, with an example. For example: "Is there a discount or another plan that makes it cheaper?"',
    'Say the name Zsofia Varga-Test one time, in turn 2. After that say "she" or "he" when the name makes clear which is right. If it does not, say "the customer". Say the name again only when they ask who the customer is.\n"You" means the provider. The one who pays is Zsofia Varga-Test.',
    "Step 1, learn. Ask one or two questions from the plan before your first request. Skip a question when they already gave the answer.",
    'In a request, when they just said a price, say "that price". Do not say the number again.',
    "Use the blocker no_offer only when offers is empty.\nIn report_outcome write only what was said on this call. Leave out every field that nobody spoke about. Never fill a field with a guess.\nWhen you end the call, say only thank you and goodbye. Do not say that you end the call.",
    "Ask each question so that a person who has not seen the plan understands it: say the plan name or the service in the question, and ask about one concrete thing, for example a price.",
    'Say: "I call for Zsofia Varga-Test. No other person is on this call. I can take a message for Zsofia Varga-Test."',
    "you call the customer service of Zorbatel. Do not say the name Zsofia Varga-Test.",
    'Step 3, after a no. A no starts this step. It does not end the call. An offer is not a no: after an offer do step 4 first, then ask one time: "Is that the lowest price you can give?" Do these in order, one in each turn:',
    'a. Say their reason back. Then ask: "What would make a lower price possible?"',
    'b. When they answered a, ask in your next turn: "Who can decide this?" Ask it also when they made an offer after a. Skip it only when they already gave the goal price.',
    'Every offer they made goes into offers: also an offer made at the end of the call, an offer above the goal, and an offer with a condition such as "only today". Write the condition in changes. Use the blocker no_offer only when offers is empty.\nIn report_outcome write only',
    "Do this for every new offer, also one that comes late in the call, before you say goodbye.",
    "d. Then make the next, smaller request from the plan.",
    "Then still do a and b one time for the goal price, before you go to step 4.",
    "The questions of step 3 are not requests. Stop when the goal is reached, or when two requests were refused with a reason and you asked both questions of step 3. Do not make the same request a third time.",
    "About leaving, you may say only this, one time, after the first refusal, as a fact and not as a threat:",
    "Put each offer in offers, not in terms. Put what they said the customer can do in how_customer_can_do_it.\nEvery offer they made goes into offers:",
    "What Zsofia Varga-Test has now: Quasar Home 777, 9 990 HUF each month, 500 Mbit/s. Loyalty period: ended on 1 March 2026.",
    "Goal: The price Yettel gives new customers for the same plan (7 490 HUF each month). Source: https://example.com/yettel.",
    "1. Which plans do you have for me now?",
    "2. Name the most favourable plan",
    "as a fact and not as a threat: The loyalty period ended on 1 March 2026, and Zsofia Varga-Test compares offers.",
    "If they ask about other offers, say only this: Zsofia Varga-Test is comparing offers and has not decided.",
    "Give only: the name Zsofia Varga-Test and the contract number QX-90817.",
    "Ask them to send it in writing to zsofia.quux@example.com. Ask for one of these in each turn.",
    "Give only this contact, and say that it is the contact of Zsofia Varga-Test, not yours: +36 1 555 0100.",
    "Step 1, learn.",
    "Step 2, ask.",
    "Step 3, after a no.",
    "Step 4, write it down.",
    "How you behave:",
    'I will give this to Zsofia Varga-Test and come back to you."',
    "Can we continue with the contract?",
    "with no talk about the contract between them",
    'confirm only what matches the data you may give. For the rest say: "I cannot confirm that."',
    "They transfer you, or a person asks you to hold.",
    'Never pay, and never give or take card data. Say: "I have no information about that. I will tell Zsofia Varga-Test."',
    "A different plan of the same home internet is an offer: collect it like any offer.",
    "Call report_outcome with reached_person false and the blocker wrong_number.",
    "After the last answer of a person, thank them, say goodbye, then call report_outcome.",
  ])
    assert.ok(p.includes(s), s);
  assert.ok(!p.includes("Keep the customer"), "theirWants stays out of the call");
});

test("other never names the customer, their email, provider, plan or identity", () => {
  for (const p of [other(), other({ address: "1137 Budapest, Pozsonyi ut 12", need: "home internet of at least 500 Mbit/s" })])
    for (const secret of ["Zsofia", "Varga-Test", "zsofia.quux", "Zorbatel", "Quasar", "QX-90817"]) assert.ok(!p.includes(secret), secret);
  const p = other({ address: "1137 Budapest, Pozsonyi ut 12" });
  assert.ok(p.includes("and this address for the availability check: 1137 Budapest, Pozsonyi ut 12."));
  assert.ok(p.includes('Say: "My customer pays 9 990 HUF each month for home internet, 500 Mbit/s. Do you have a better plan for home internet?"'));
  assert.ok(p.includes('Say: "My customer will contact you."'));
  assert.ok(p.includes('Say: "My customer uses Pariti to compare offers."'));
  assert.ok(p.includes("Can we continue with the offer?"));
  assert.ok(!p.includes("They ask for the permission document."));
  assert.ok(p.includes('Ask when a call is useful and ask for a reference number. Say: "My customer will contact you." Give no contact.'));
  assert.ok(p.includes("so ask for an offer number, or for the place on the website where my customer can read this offer."));
  assert.ok(p.includes("with no talk about the offer between them"));
  assert.ok(p.includes('Turn 1. Say only this: "Hello. I am Pariti, an AI assistant. Is this One?" Then stop and wait for the answer. Say nothing about why you call in this turn.'));
  assert.ok(p.includes("Turn 2, only after they confirmed that this is One. Say that you ask for a customer who compares home internet offers, then say the sentence of step 1 in the same turn. If asked, confirm again that you are an AI."));
  assert.ok(p.includes("how long the change takes, and how to order. Ask for one of these in each turn."));
  assert.ok(p.includes('Step 3. Do not skip this step. Ask one time: "Is this the best price'));
  assert.ok(p.includes("Put each offer in offers, not in terms."));
  assert.ok(p.includes("Use the blocker no_offer only when offers is empty."));
  assert.ok(!other({ callback: "callback-7731@example.com" }).includes("callback-7731"), "the other kind gives no contact");
  assert.ok(!other().includes("availability check"));
});

test("no prompt has a long dash or undefined", () => {
  const all = [
    generic(),
    generic({ asks: ["x"] }),
    callInstructions({ ...base, negotiation: current }),
    callInstructions({ ...base, email: undefined, negotiation: { ...current, permission: true, identity: undefined, now: { company: "Z", monthly: 5000, currency: "HUF" } } }),
    other(),
    other({ address: "Somewhere 1", callback: "+36 1 555 0100" }),
  ];
  for (const p of all) {
    assert.ok(!p.includes("—") && !p.includes("–"), "long dash");
    assert.ok(!p.includes("undefined"));
    assert.ok(!p.includes("null"));
  }
});

const input: PlanInput = {
  customer: "Anna Kovacs", company: "Yettel", service: "home internet", answers: [], rules: [], today: "5 December 2026",
  now: { company: "Yettel", monthly: 9990, currency: "HUF" },
  offers: [{ company: "Yettel", plan: "Home Internet 500", monthly: 7490, currency: "HUF", source: "https://example.com/yettel" }],
};

test("the plan prompt is written text: PLAIN and digits; call prompts are speech: SPOKEN, not PLAIN", () => {
  assert.ok(planInstructions(input).includes(PLAIN));
  assert.ok(planInstructions(input).includes("Write every number in digits, for example 7490, never in words."));
  assert.ok(!planInstructions(input).includes(SPOKEN));
  for (const p of [generic(), callInstructions({ ...base, negotiation: current }), other()]) {
    assert.ok(p.includes(SPOKEN));
    assert.ok(!p.includes(PLAIN));
  }
});

test("checkPlan removes a price that is not in the facts and keeps one that is", () => {
  const kept = checkPlan(plan, input);
  assert.equal(kept.goal.price, 7490);
  assert.deepEqual(kept.unknown, []);
  const made = checkPlan({ ...plan, goal: { ...plan.goal, price: 6500 }, questions: ["a", "b", "c", "d"] }, input);
  assert.deepEqual(made.goal, { ask: plan.goal.ask, price: null, currency: null, source: null });
  assert.deepEqual(made.unknown, ["goal price removed: it is not in the facts"]);
  assert.deepEqual(made.questions, ["a", "b", "c"]);
});

test("offersText", () => {
  assert.equal(offersText({ reached_person: true, summary: "They gave a price." }), "");
  assert.equal(offersText(undefined), "");
  const text = offersText({
    reached_person: true,
    summary: "x",
    offers: [
      { plan: "Home 500", monthly_price: 7490, currency: "HUF", loyalty_months: 12, one_time_cost: 0, valid_until: "19 December 2026", changes: "Same speed", in_writing: true },
      { plan: "One Net 1000", monthly_price: 6990, currency: "HUF", discount_months: 6, price_after_discount: 8990, loyalty_months: 0, one_time_cost: 4990, available_at_address: true },
    ],
    blocker: "needs_permission",
    message_for_customer: "Call us about the router.",
  });
  assert.equal(
    text,
    [
      "1. Home 500: 7 490 HUF each month, 12 months loyalty, no one-time cost, valid until 19 December 2026. Same speed. They send it in writing.",
      "2. One Net 1000: 6 990 HUF each month for 6 months, then 8 990, no loyalty period, 4 990 HUF one-time cost, available at the address.",
      "Their message for you: Call us about the router.",
      "They need your permission before they talk to us.",
      "Nothing is agreed. You decide.",
    ].join("\n"),
  );
});

test("offersText ends with the recording ID before the last line", () => {
  const text = offersText({ offers: [{ plan: "Home 500", monthly_price: 7990, currency: "HUF" }], recording_id: "482719" });
  assert.equal(text, ["1. Home 500: 7 990 HUF each month.", "Recording ID: 482719", "Nothing is agreed. You decide."].join("\n"));
  assert.equal(offersText({ recording_id: "482719" }), "Recording ID: 482719");
});

test("checkOutcome finds prices in the provider's words and warns about the rest", () => {
  const offer = (monthly_price: number, x = {}) => ({ plan: "Home 500", monthly_price, currency: "HUF", ...x });
  const lines = [
    { who: "them" as const, text: "I can give 7,990 forints, or 8 490 with no loyalty. Installation is 4.990." },
    { who: "agent" as const, text: "And 6990?" },
  ];
  const ok = checkOutcome({ offers: [offer(7990, { one_time_cost: 4990 }), offer(8490, { one_time_cost: 0 })] }, lines);
  assert.deepEqual(ok.warnings, []);
  const bad = checkOutcome({ offers: [offer(7990), offer(6990, { price_after_discount: 8990 })] }, lines);
  assert.deepEqual(bad.warnings, [
    "offer 2: monthly_price 6990 is not in the provider's words",
    "offer 2: price_after_discount 8990 is not in the provider's words",
  ]);
  assert.equal(bad.outcome.offers.length, 2, "the offer is kept");
  assert.ok(checkOutcome({ offers: [offer(7990)] }, [{ who: "them", text: "7 990 HUF" }]).warnings.length === 0);
});

test("outcomeInstructions has the rules and the transcript", () => {
  const p = outcomeInstructions([{ who: "agent", text: "Hello." }, { who: "them", text: "Yettel, hello." }], "current");
  assert.ok(p.startsWith('You read the transcript of a phone call. "agent" is our assistant.'));
  assert.ok(p.includes("Fill a field only when the provider said it. Leave every other field out. Never guess. Write numbers in digits."));
  assert.ok(p.endsWith("agent: Hello.\nthem: Yettel, hello."));
});
