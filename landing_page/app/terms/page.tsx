import { Metadata } from 'next';
import styles from '../components/LegalLayout.module.css';

export const metadata: Metadata = {
  title: 'Terms of Service — This Is All You Need',
  description: 'Terms of Service for This Is All You Need Chrome extension',
  alternates: {
    canonical: '/terms',
  },
};

export default function TermsPage() {
  return (
    <div className={styles.container}>
      <h1 className={styles.heading}>Terms of Service</h1>
      <p className={styles.effectiveDate}>Effective Date: February 13, 2026</p>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>1. Acceptance of Terms</h2>
        <p className={styles.paragraph}>
          By installing, accessing, or using the "This Is All You Need" Chrome
          extension (the "Extension"), you agree to be bound by these Terms of
          Service (the "Terms"). If you do not agree to these Terms, do not
          install or use the Extension. This Is All You Need LLC ("Company,"
          "we," "us," or "our") reserves the right to modify these Terms at any
          time. Your continued use of the Extension following the posting of
          revised Terms means that you accept and agree to the changes.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>2. Description of Service</h2>
        <p className={styles.paragraph}>
          This Is All You Need is an AI-powered Chrome extension designed to
          enhance your browsing productivity. The Extension learns from your
          browsing patterns on whitelisted domains, builds a profile of your
          interests, and uses your configured LLM API to surface relevant
          content recommendations and pre-load pages. All data processing occurs
          locally in your browser. You provide your own LLM API credentials and
          choose your preferred provider (OpenAI, Anthropic, Ollama, or any
          OpenAI-compatible API).
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>3. User Responsibilities</h2>
        <p className={styles.paragraph}>
          You are responsible for:
        </p>
        <ul className={styles.list}>
          <li className={styles.listItem}>
            Providing valid LLM API credentials and maintaining the security of
            your API keys
          </li>
          <li className={styles.listItem}>
            Ensuring you have the right to use the Extension in your
            jurisdiction
          </li>
          <li className={styles.listItem}>
            Complying with the terms of service of your chosen LLM provider
          </li>
          <li className={styles.listItem}>
            Configuring domain whitelists and feature settings according to your
            preferences
          </li>
          <li className={styles.listItem}>
            Not using the Extension for illegal, harmful, or abusive purposes
          </li>
        </ul>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>4. Intellectual Property</h2>
        <p className={styles.paragraph}>
          The Extension, including all code, design, and functionality, is owned
          by This Is All You Need LLC and protected by copyright and other
          intellectual property laws. You are granted a limited, non-exclusive,
          non-transferable license to use the Extension for personal,
          non-commercial purposes. You may not reverse-engineer, decompile,
          modify, or create derivative works of the Extension without explicit
          written permission.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>5. Subscription Terms</h2>
        <p className={styles.paragraph}>
          This Is All You Need offers two subscription plans:
        </p>
        <ul className={styles.list}>
          <li className={styles.listItem}>
            <strong>Monthly Plan:</strong> $7 per month, billed every 30 days
          </li>
          <li className={styles.listItem}>
            <strong>Annual Plan:</strong> $49 per year, billed every 365 days
          </li>
        </ul>
        <p className={styles.paragraph}>
          Billing is recurring. Your subscription will automatically renew at the
          end of each billing period unless you cancel. We reserve the right to
          change subscription prices with 30 days' advance notice. You can cancel
          your subscription at any time through the Stripe billing portal
          accessible from the Extension settings. After cancellation, you will
          retain access to premium features until the end of your current billing
          period. No refunds are provided for partial billing periods.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>6. Free Trial</h2>
        <p className={styles.paragraph}>
          New users receive a 14-day free trial with full access to all premium
          features. No credit card is required to start your trial. When your
          trial expires, your account will automatically downgrade to the free
          tier, which includes four core features: Predictive Navigation, Intent
          Labeling, Content Filter, and Auto-Interactions. Premium features will
          be locked until you subscribe. Each user is limited to one free trial.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>7. Payment Processing</h2>
        <p className={styles.paragraph}>
          All payments are processed by Stripe (
          <a
            href="https://stripe.com"
            target="_blank"
            rel="noopener noreferrer"
            className={styles.link}
          >
            https://stripe.com
          </a>
          ). We never store or have access to your credit card details. Stripe
          may collect additional information in accordance with their privacy
          policy, available at{' '}
          <a
            href="https://stripe.com/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className={styles.link}
          >
            https://stripe.com/privacy
          </a>
          . By subscribing, you also agree to Stripe's terms of service.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>8. Limitation of Liability</h2>
        <p className={styles.paragraph}>
          TO THE MAXIMUM EXTENT PERMITTED BY LAW, THIS IS ALL YOU NEED LLC SHALL
          NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR
          PUNITIVE DAMAGES, INCLUDING LOSS OF PROFITS, DATA, OR USE, EVEN IF
          ADVISED OF THE POSSIBILITY OF SUCH DAMAGES. OUR TOTAL LIABILITY SHALL
          NOT EXCEED THE AMOUNT OF SUBSCRIPTION FEES YOU PAID IN THE 12 MONTHS
          PRECEDING THE CLAIM.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>9. Disclaimer of Warranties</h2>
        <p className={styles.paragraph}>
          THE EXTENSION IS PROVIDED "AS IS" AND "AS AVAILABLE" WITHOUT WARRANTY
          OF ANY KIND, EXPRESS OR IMPLIED. THIS IS ALL YOU NEED LLC DISCLAIMS
          ALL WARRANTIES, INCLUDING MERCHANTABILITY, FITNESS FOR A PARTICULAR
          PURPOSE, AND NON-INFRINGEMENT. WE DO NOT WARRANT THAT THE EXTENSION
          WILL BE ERROR-FREE, UNINTERRUPTED, OR SECURE.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>10. Termination</h2>
        <p className={styles.paragraph}>
          You may terminate your use of the Extension at any time by uninstalling
          it from your browser. This Is All You Need LLC may terminate or suspend
          your access to the Extension at any time, with or without cause, and
          without notice or liability.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>11. Governing Law</h2>
        <p className={styles.paragraph}>
          These Terms shall be governed by and construed in accordance with the
          laws of the United States, without regard to its conflict of law
          provisions. Any legal action or proceeding arising under these Terms
          shall be exclusively brought in the courts located in the United States.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>12. Contact Information</h2>
        <p className={styles.paragraph}>
          If you have any questions about these Terms of Service, please contact
          us at:
        </p>
        <p className={styles.paragraph}>
          <strong>This Is All You Need LLC</strong>
          <br />
          Email: legal@thisisallyouneed.com
        </p>
      </section>
    </div>
  );
}
