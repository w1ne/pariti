// A mock provider for tests: instead of ringing a business, the voice agent puts Pariti in a Daily room with a
// pretend customer-service agent (agent/bot.py mock_dial). Off unless MOCK_PROVIDERS=1, or the number called is
// in MOCK_PROVIDER_NUMBERS (comma-separated digits).

const digits = (s: string) => s.replace(/\D/g, "");

export function mockTarget(to: string, env: Record<string, string | undefined> = process.env) {
  if (env.MOCK_PROVIDERS === "1") return true;
  const numbers = (env.MOCK_PROVIDER_NUMBERS ?? "").split(",").map(digits).filter(Boolean);
  return numbers.includes(digits(to));
}

// What the pretend agent does differs a little each call, so the negotiation is not the same every time.
const OFFERS = [
  "a 20 percent loyalty discount on the current plan for 12 months",
  "a cheaper plan with the same service for about 15 percent less a month, on a new 12-month contract",
  "a fixed monthly discount of about 10 percent for 24 months if the customer stays",
  "more of the same service (data, speed or extras) at the same price, and, only if pushed again, 10 percent off",
];

export function mockPersona(provider: string, language: string, pick = Math.random()) {
  const offer = OFFERS[Math.floor(pick * OFFERS.length) % OFFERS.length];
  return [
    `You are a customer-service agent at ${provider}, answering a phone call about a customer's contract with ${provider}. This is a test call; act it out naturally.`,
    `Speak ${language}. Short, natural phone sentences, one point at a time. Introduce yourself with a first name and "${provider}".`,
    `The caller says they are an AI assistant calling for a customer. Before talking about the contract, check that they act for the customer: ask the customer's name and what the call is about.`,
    `At first refuse to change the price, politely ("this is our current price").`,
    `When they push back, mention leaving or ask again, offer ${offer}. Give concrete numbers in the local currency, worked out from the price the caller names, answer questions about it, and say the customer can confirm it by calling back or in the app.`,
    `Never agree to cancel the contract on this call. When the caller is done, say goodbye.`,
  ].join("\n");
}
