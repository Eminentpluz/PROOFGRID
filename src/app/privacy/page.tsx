import Link from "next/link";

export const metadata = {
  title: "Privacy Policy | PROOFGRID",
  description: "How PROOFGRID collects, uses, stores and protects information.",
};

const sections = [
  {
    title: "1. Information we collect",
    body: [
      "Pi account information: your Pi UID and Pi username when you authenticate through the Pi SDK.",
      "Proof information: claims, descriptions, categories, locations or scopes you choose to provide, observation times, evidence notes, uploaded evidence where enabled, and related timestamps and integrity hashes.",
      "Review and account records: reviewer decisions, rationales, consensus history, Proof Passport records, profile preferences, and administrative audit events.",
      "Payment information: Pi payment identifiers, transaction IDs, amounts, payment status and verification metadata when you choose to purchase an optional feature. PROOFGRID does not ask for or store your Pi Wallet passphrase.",
      "Technical information: basic request, device, browser and server log information needed to operate, secure and troubleshoot the service."
    ]
  },
  {
    title: "2. How we use information",
    body: [
      "Authenticate your Pi account and associate activity with the correct Pioneer.",
      "Create, review, verify, dispute, version and display Proof Passports and their audit history.",
      "Protect the service against fraud, duplicate submissions, reviewer collusion, abuse and security incidents.",
      "Process and verify optional Pi payments and provide the features associated with a confirmed payment.",
      "Maintain, troubleshoot and improve PROOFGRID and meet applicable legal obligations."
    ]
  },
  {
    title: "3. What other users can see",
    body: [
      "Information you submit may be shown to reviewers assigned to assess a claim. Published Proof Passports and their verification outcomes may be visible to other users or applications, depending on the claim's visibility settings.",
      "Do not submit private, confidential, highly sensitive or third-party personal information unless you have the right to share it and it is necessary for the proof. Avoid including faces, identity documents, private addresses or precise location details unless essential."
    ]
  },
  {
    title: "4. Service providers and Pi Network",
    body: [
      "PROOFGRID relies on Pi Network services for Pi authentication and, where enabled, payment processing and transaction verification. Those interactions are also subject to Pi Network's terms and privacy practices.",
      "PROOFGRID uses hosting, database and file-storage providers to operate the application. Information is shared with these providers only as needed to host, store, secure and deliver the service.",
      "We do not sell personal information. We do not receive or store your Pi Wallet passphrase."
    ]
  },
  {
    title: "5. Storage, security and retention",
    body: [
      "We use access controls and reasonable technical and organizational safeguards designed to protect account, claim, review and payment records. No internet service can guarantee absolute security.",
      "We retain information for as long as needed to provide the service, preserve the integrity and auditability of verification records, resolve disputes, prevent abuse and meet legal obligations. Evidence may be retained for the life of a related proof record unless deletion is required or permitted.",
      "If a claim or Passport is publicly referenced, removing associated personal information may affect the completeness or verifiability of that record."
    ]
  },
  {
    title: "6. Your choices and requests",
    body: [
      "You choose what information to include in a claim. You may stop using PROOFGRID at any time.",
      "You may request access, correction or deletion of personal information where applicable law allows. Some verification, security, payment or audit records may need to be retained or de-identified to preserve service integrity or meet legal requirements.",
      "Before public listing, the app operator's direct privacy contact details will be published in the official Pi app listing and added here. Until then, this policy should be treated as a draft contact notice, not a promise that a staffed support channel is available."
    ]
  },
  {
    title: "7. Children",
    body: [
      "PROOFGRID is not designed for children. Do not use the service if you are not legally permitted to do so in your jurisdiction."
    ]
  },
  {
    title: "8. Changes to this policy",
    body: [
      "We may update this policy as PROOFGRID's features, providers or legal requirements change. The date below indicates the latest revision."
    ]
  }
];

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-[#07060d] px-5 py-10 text-[#f4f2f8] sm:px-8">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="inline-flex items-center gap-2 text-sm text-[#a8a2b5] transition hover:text-white">← Back to PROOFGRID</Link>
        <div className="mt-12 border-b border-white/10 pb-8">
          <p className="text-xs font-semibold tracking-[0.24em] text-[#9d8cf4]">PROOFGRID · LEGAL</p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">Privacy policy</h1>
          <p className="mt-4 text-sm text-[#aaa4b5]">Last updated: December 5, 2026</p>
          <p className="mt-6 leading-7 text-[#d0cbd8]">This policy explains how PROOFGRID handles information when you use its Pi-powered proof submission, independent review and Proof Passport services.</p>
        </div>
        <div className="space-y-9 py-9">
          {sections.map((section) => (
            <section key={section.title}>
              <h2 className="text-lg font-semibold text-white">{section.title}</h2>
              <ul className="mt-3 list-disc space-y-3 pl-5 text-sm leading-7 text-[#c3bdcd]">
                {section.body.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </section>
          ))}
        </div>
        <div className="border-t border-white/10 py-6 text-xs leading-6 text-[#898394]">
          PROOFGRID is an independent application. Pi Network is a separate service provider and is not represented as the author of this policy.
        </div>
      </div>
    </main>
  );
}
