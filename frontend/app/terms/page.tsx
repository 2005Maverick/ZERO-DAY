import { Page, Section, card, body } from '@/components/app/ui'

// Terms of use. Linked from login/signup but missing before. Written by Claude (2026-12-05).

export const metadata = { title: 'Terms · Zero Day Market' }

export default function TermsPage() {
  return (
    <Page title="Terms of use" intro="Plain terms for an educational simulator.">
      <Section title="What this is">
        <div style={{ ...card, ...body }}>
          Zero Day Market is an educational trading simulator built as a university project. All money in it is simulated. Some prices are reconstructed or synthetic and each scenario says which.
        </div>
      </Section>
      <Section title="Not advice">
        <div style={{ ...card, ...body }}>
          Nothing in the app, including the AI coach, debate, curriculum and lessons, is financial or investment advice. AI-generated feedback can be wrong; numbers in it are checked against the simulation&apos;s data, but its reasoning is not guaranteed.
        </div>
      </Section>
      <Section title="Fair use">
        <div style={{ ...card, ...body }}>
          Don&apos;t try to break or overload the service or other people&apos;s accounts. AI features have per-hour limits. Accounts and data may be removed when the project ends; see <a href="/privacy" style={{ color: '#D4A04D' }}>Privacy</a>.
        </div>
      </Section>
    </Page>
  )
}
