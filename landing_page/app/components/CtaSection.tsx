import styles from "./CtaSection.module.css";

const CHROME_STORE_URL = "https://chromewebstore.google.com";

export function CtaSection() {
  return (
    <section className={styles.section}>
      <div className={styles.inner}>
        <h2 className={styles.heading}>Ready to browse smarter?</h2>
        <p className={styles.subtext}>
          Install the extension, connect your LLM, and let AI handle the
          noise. Your focus is all you need.
        </p>
        <a
          href={CHROME_STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={styles.ctaButton}
        >
          Install Now — It&apos;s Free
        </a>
      </div>
    </section>
  );
}
