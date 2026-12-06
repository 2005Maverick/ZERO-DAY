import { LegalDoc } from '@/components/app/legal'

// Terms of use. Written by Claude (2026-12-05); redesigned 2026-12-06.

export const metadata = { title: 'Terms · Zero Day Market' }

export default function TermsPage() {
  return (
    <LegalDoc
      eyebrow="The fine print · made large"
      lead="Plain terms"
      turn="for a simulator."
      intro="Short, because the deal is simple: you practise with pretend money, and nothing here is advice."
      updated="Last updated 5 December 2026"
      clauses={[
        {
          title: 'What this is',
          short: 'A university project. The money is pretend, and each day says how real its prices are.',
          body: <p>Zero Day Market is an educational trading simulator built as a university project. All money in it is simulated. Some prices are reconstructed or synthetic, and each scenario says which.</p>,
        },
        {
          title: 'Not advice',
          short: 'Nothing here tells you what to do with real money. The AI can be wrong.',
          body: <p>Nothing in the app, including the AI coach, debate, curriculum and lessons, is financial or investment advice. AI-generated feedback can be wrong. Market figures in it are checked against the simulation&apos;s data, but its reasoning is not guaranteed.</p>,
        },
        {
          title: 'Fair use',
          short: "Don't break it or other people's accounts. It may be switched off when the project ends.",
          body: <p>Don&apos;t try to break or overload the service or other people&apos;s accounts. AI features have per-hour limits. Accounts and data may be removed when the project ends; see <a href="/privacy">Privacy</a>.</p>,
        },
      ]}
    />
  )
}
