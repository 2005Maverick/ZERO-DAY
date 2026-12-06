import { LegalDoc } from '@/components/app/legal'

// Privacy notice. It describes what the app actually stores (see lib/progress,
// supabase/migrations). Written by Claude (2026-12-05); redesigned 2026-12-06.

export const metadata = { title: 'Privacy · Zero Day Market' }

export default function PrivacyPage() {
  return (
    <LegalDoc
      eyebrow="The fine print · made large"
      lead="What we keep,"
      turn="and why."
      intro="Zero Day Market is a university project. This page lists everything it stores about you, where, and how to remove it."
      updated="Last updated 5 December 2026"
      clauses={[
        {
          title: 'In your browser',
          short: 'Your practice record lives on this device. One button deletes it.',
          body: <p>Your practice record (scored sessions, streak, cases read, drills, settings) and an in-progress session, so a page refresh can resume it, are kept in this browser&apos;s local storage. Settings → &ldquo;Delete local data&rdquo; removes them.</p>,
        },
        {
          title: 'When you sign in',
          short: 'Your account and your sessions are stored, and only you can read them. The AI provider sees what you write to the coach.',
          body: <>
            <p>Sign-in is handled by Supabase (email or Google). We store your account id, an optional display name and knowledge level, your session action logs (orders, timings and the reasons you write), the scorecards computed from them, and the coaching feedback and agent traces for flagged decisions. Row-level security means you can read only your own rows.</p>
            <p>Your name appears on the leaderboard only if you switch it on in Settings. &ldquo;How others did&rdquo; uses anonymous totals and shows nothing until at least 5 sessions exist.</p>
            <p>Text you write to the AI coach and help chat is sent to the model provider (Groq) to produce a reply.</p>
          </>,
        },
        {
          title: 'The study',
          short: 'Only with your consent, only under a random id, deleted within 12 months, and you can withdraw any time.',
          body: <p>If a study is running, you are asked for consent first, exports use only a random account id, data is kept until the project is assessed and for at most 12 months after, and you can withdraw and delete your study data at any time on the <a href="/study/consent">consent page</a>.</p>,
        },
      ]}
    />
  )
}
