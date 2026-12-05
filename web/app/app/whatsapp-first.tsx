// Shown on /app to anyone who has no dashboard yet: the account is the WhatsApp number,
// and Pariti sends the sign-in link there.
export function WhatsappFirst() {
  return (
    <main className="page py-16">
      <h1 className="title">Your Pariti lives in WhatsApp</h1>
      <p>Your WhatsApp number is your account. Message Pariti and say <span className="font-mono text-ink">dashboard</span>, and it sends you a link that signs you in here.</p>
      <a className="btn" href={`/wa?text=${encodeURIComponent("dashboard")}`}>
        Chat with Pariti on WhatsApp
      </a>
    </main>
  );
}
