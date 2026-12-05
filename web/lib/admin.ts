// Who may open /admin: signed in with Clerk, and a verified email in ADMIN_EMAILS or a GitHub username in
// ADMIN_GITHUB (comma lists; ADMIN_GITHUB defaults to w1ne and kovdanielgh). Everyone else gets a 404.
export type Who = {
  emails: { address: string; verified: boolean }[];
  github: string[]; // GitHub usernames of the connected GitHub accounts
};

const list = (s: string | undefined) => (s ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);

export function isAdmin(who: Who, env: Record<string, string | undefined> = process.env) {
  const emails = list(env.ADMIN_EMAILS);
  const github = list(env.ADMIN_GITHUB ?? "w1ne,kovdanielgh");
  return who.emails.some((e) => e.verified && emails.includes(e.address.toLowerCase())) || who.github.some((g) => github.includes(g.toLowerCase()));
}
