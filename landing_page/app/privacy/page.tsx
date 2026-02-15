import { Metadata } from 'next';
import styles from '../components/LegalLayout.module.css';

export const metadata: Metadata = {
  title: 'Privacy Policy — This Is All You Need',
  description: 'Privacy Policy for This Is All You Need Chrome extension',
  alternates: {
    canonical: '/privacy',
  },
};

export default function PrivacyPage() {
  return (
    <div className={styles.container}>
      <h1 className={styles.heading}>Privacy Policy</h1>
      <p className={styles.effectiveDate}>Effective Date: February 13, 2026</p>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>1. Information We Collect</h2>
        <p className={styles.paragraph}>
          This Is All You Need collects the following information, but ONLY on
          domains you explicitly whitelist in the Extension settings:
        </p>
        <ul className={styles.list}>
          <li className={styles.listItem}>
            <strong>Browsing Signals:</strong> Dwell time (how long you spend on
            a page), scroll depth (how far down you scroll), and click patterns
            (which elements you interact with)
          </li>
          <li className={styles.listItem}>
            <strong>Page Content:</strong> Text content from whitelisted pages,
            used to build your interest profile and generate recommendations
          </li>
          <li className={styles.listItem}>
            <strong>User Queries:</strong> Text you enter into the Extension's
            interface for content recommendations
          </li>
          <li className={styles.listItem}>
            <strong>Configuration Data:</strong> Your settings, whitelisted
            domains, and feature preferences
          </li>
        </ul>
        <p className={styles.paragraph}>
          <strong>Critical:</strong> We do NOT collect data from domains you have
          not whitelisted. You have full control over which sites the Extension
          monitors.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>2. Account Data</h2>
        <p className={styles.paragraph}>
          When you subscribe to a premium plan, we collect:
        </p>
        <ul className={styles.list}>
          <li className={styles.listItem}>
            <strong>Email Address:</strong> Used for billing receipts, account
            management, and subscription notifications
          </li>
          <li className={styles.listItem}>
            <strong>Extension ID:</strong> A unique identifier that links your
            subscription to your browser installation
          </li>
        </ul>
        <p className={styles.paragraph}>
          This account data is stored on our servers and is separate from your
          browsing data, which remains 100% local in your browser. We use this
          information solely to manage your subscription and provide customer
          support.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>3. Payment Data</h2>
        <p className={styles.paragraph}>
          All payment processing is handled entirely by Stripe (
          <a
            href="https://stripe.com"
            target="_blank"
            rel="noopener noreferrer"
            className={styles.link}
          >
            https://stripe.com
          </a>
          ). We never see, store, or have access to your credit card number or
          payment details. Stripe may collect additional information in accordance
          with their privacy policy, available at{' '}
          <a
            href="https://stripe.com/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className={styles.link}
          >
            https://stripe.com/privacy
          </a>
          . By subscribing, you agree to Stripe's data handling practices.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>4. How We Use Your Information</h2>
        <p className={styles.paragraph}>
          Your data is used exclusively to:
        </p>
        <ul className={styles.list}>
          <li className={styles.listItem}>
            Build a local profile of your interests based on browsing patterns
          </li>
          <li className={styles.listItem}>
            Generate personalized content recommendations
          </li>
          <li className={styles.listItem}>
            Pre-load relevant pages to improve your browsing experience
          </li>
          <li className={styles.listItem}>
            Process your queries through your configured LLM API
          </li>
        </ul>
        <p className={styles.paragraph}>
          <strong>We do NOT:</strong> Sell, share, or transmit your browsing data
          to This Is All You Need LLC servers or any third party. Your browsing
          data never leaves your browser except when you explicitly send queries
          to your own LLM API endpoint.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>5. Data Storage and Security</h2>
        <p className={styles.paragraph}>
          <strong>All browsing data is stored locally in your browser.</strong>{' '}
          The Extension uses:
        </p>
        <ul className={styles.list}>
          <li className={styles.listItem}>
            <strong>chrome.storage.local:</strong> For configuration, settings,
            and whitelisted domains
          </li>
          <li className={styles.listItem}>
            <strong>IndexedDB:</strong> For your interest profile and browsing
            history
          </li>
        </ul>
        <p className={styles.paragraph}>
          This data is encrypted by your browser's storage mechanisms and is only
          accessible to the Extension. When you uninstall the Extension, all
          stored data is automatically deleted.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>6. Data Retention</h2>
        <p className={styles.paragraph}>
          <strong>Browsing Data:</strong> Your browsing data and interest profile
          are retained locally in your browser for as long as the Extension is
          installed. You can manually delete this data at any time through the
          Extension settings. When you uninstall the Extension, all browsing data
          is automatically and permanently deleted. This data never leaves your
          device.
        </p>
        <p className={styles.paragraph}>
          <strong>Account Data:</strong> If you subscribe to a premium plan, your
          account data (email address and extension ID) is retained on our servers
          while your subscription is active. After you cancel your subscription,
          we retain your account data for 90 days to allow for reactivation, after
          which it is deleted upon request. You can request immediate deletion by
          contacting privacy@thisisallyouneed.com.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>7. Third-Party Services</h2>
        <p className={styles.paragraph}>
          The Extension communicates with your chosen LLM API provider (e.g.,
          OpenAI, Anthropic, Ollama) only when you explicitly submit a query or
          request a recommendation. You provide your own API credentials and
          choose your provider. When you send a query:
        </p>
        <ul className={styles.list}>
          <li className={styles.listItem}>
            Your query text and relevant context are sent to your configured LLM
            API endpoint
          </li>
          <li className={styles.listItem}>
            This Is All You Need LLC does NOT receive, store, or process this
            data
          </li>
          <li className={styles.listItem}>
            Your LLM provider's privacy policy governs how they handle your data
          </li>
        </ul>
        <p className={styles.paragraph}>
          You are responsible for reviewing your LLM provider's privacy policy
          and terms of service.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>8. Your Rights</h2>
        <p className={styles.paragraph}>
          You have complete control over your data:
        </p>
        <ul className={styles.list}>
          <li className={styles.listItem}>
            <strong>Access:</strong> All your browsing data is stored locally and
            accessible through the Extension settings
          </li>
          <li className={styles.listItem}>
            <strong>Modify:</strong> Change your whitelisted domains, settings,
            and preferences at any time
          </li>
          <li className={styles.listItem}>
            <strong>Delete:</strong> Clear your browsing history and interest
            profile from the Extension settings
          </li>
          <li className={styles.listItem}>
            <strong>Disable:</strong> Turn off any feature (browsing monitoring,
            recommendations, pre-loading) via settings
          </li>
          <li className={styles.listItem}>
            <strong>Uninstall:</strong> Remove the Extension at any time, which
            automatically deletes all stored data
          </li>
        </ul>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>9. Children's Privacy</h2>
        <p className={styles.paragraph}>
          The Extension is not intended for users under 13 years of age. We do
          not knowingly collect information from children under 13. If we become
          aware that a child under 13 has provided us with information, we will
          take steps to delete such information and terminate the child's use of
          the Extension.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>10. Changes to This Policy</h2>
        <p className={styles.paragraph}>
          This Is All You Need LLC may update this Privacy Policy from time to
          time. We will notify you of any material changes by posting the updated
          policy on our website and updating the "Effective Date" at the top of
          this page. Your continued use of the Extension following the posting of
          revised Privacy Policy means that you accept and agree to the changes.
        </p>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionHeading}>11. Contact Information</h2>
        <p className={styles.paragraph}>
          If you have any questions about this Privacy Policy or our privacy
          practices, please contact us at:
        </p>
        <p className={styles.paragraph}>
          <strong>This Is All You Need LLC</strong>
          <br />
          Email: privacy@thisisallyouneed.com
        </p>
      </section>
    </div>
  );
}
