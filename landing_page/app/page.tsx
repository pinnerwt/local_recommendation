import { FeatureShowcase } from "./components/FeatureShowcase";
import { HowItWorks } from "./components/HowItWorks";
import { PricingSection } from "./components/PricingSection";
import { CtaSection } from "./components/CtaSection";
import styles from "./page.module.css";

const CHROME_STORE_URL = "https://chromewebstore.google.com";

export default function Home() {
  return (
    <>
      <section className={styles.hero}>
        <div className={styles.heroContent}>
          <h1 className={styles.headline}>This Is All You Need</h1>
          <p className={styles.subtitle}>
            An AI-powered browsing copilot that learns your patterns, surfaces
            relevant content, and automates your workflow — without ever stealing
            your focus.
          </p>
          <a
            href={CHROME_STORE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.heroCta}
          >
            Install for Chrome
          </a>
        </div>
      </section>

      <FeatureShowcase />
      <HowItWorks />
      <PricingSection />
      <CtaSection />
    </>
  );
}
