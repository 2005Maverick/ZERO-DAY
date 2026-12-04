import { Page, Section, card, body } from '@/components/app/ui'

// Privacy notice. The login and signup pages linked here, but the page didn't exist.
// It describes what the app actually stores (see lib/progress, supabase/migrations).
// Written by Claude (2026-12-05).

export const metadata = { title: 'Privacy · Zero Day Market' }

export default function PrivacyPage() {
  return (
    <Page title="Privacy" intro="Zero Day Market is a university project. This page says what it stores and why.">
      <Section title="In your browser">
        <div style={{ ...card, ...body }}>
          Your practice record (scored sessions, streak, cases read, drills, settings) and an in-progress session (so a page refresh can resume it) are kept in this browser&apos;s local storage. Settings → &ldquo;Delete local data&rdquo; removes them.
        </div>
      </Section>
      <Section title="When you sign in">
        <div style={{ ...card, ...body }}>
          <p style={{ marginTop: 0 }}>Sign-in is handled by Supabase (email or Google). We store your account id, an optional display name and knowledge level, your session action logs (orders, timings and the reasons you write), the scorecards computed from them, and the coaching feedback and agent traces for flagged decisions. Row-level security means you can read only your own rows.</p>
          <p>Your name appears on the leaderboard only if you switch it on in Settings. &ldquo;How others did&rdquo; uses anonymous totals and shows nothing until at least 5 sessions exist.</p>
          <p style={{ marginBottom: 0 }}>Text you write to the AI coach and help chat is sent to the model provider (Groq) to produce a reply.</p>
        </div>
      </Section>
      <Section title="The study">
        <div style={{ ...card, ...body }}>
          If a study is running, you are asked for consent first, exports use only a random account id, data is kept until the project is assessed and for at most 12 months after, and you can withdraw and delete your study data at any time on the <a href="/study/consent" style={{ color: '#D4A04D' }}>consent page</a>.
        </div>
      </Section>
    </Page>
  )
}
