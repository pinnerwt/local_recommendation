import styles from "./CtaSection.module.css";

const CHROME_STORE_URL = "https://chromewebstore.google.com";

export function CtaSection() {
  return (
    <section className={styles.section}>
      <div className={styles.inner}>
        <h2 className={styles.heading}>Ready to browse smarter?</h2>
        <p className={styles.subtext}>
          Get full access to all eight AI-powered features free for 14 days.
          No credit card required.
        </p>
        <a
          href={CHROME_STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={styles.ctaButton}
        >
          Start Your Free Trial
        </a>
      </div>
    </section>
  );
}
