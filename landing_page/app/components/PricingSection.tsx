import styles from "./PricingSection.module.css";

const CHROME_STORE_URL = "#";

const features = [
  "Predictive Navigation",
  "Discovery Feed",
  "Web Summaries",
  "Intent Labeling",
  "Content Filter",
  "Browser Agent",
  "Temporal Routines",
  "Auto-Interactions",
];

const plans = [
  {
    name: "Monthly",
    price: "$7",
    period: "/mo",
    highlight: false,
    badge: null,
  },
  {
    name: "Annual",
    price: "$49",
    period: "/yr",
    highlight: true,
    badge: "Save 42%",
  },
];

export function PricingSection() {
  return (
    <section className={styles.section}>
      <div className={styles.inner}>
        <h2 className={styles.heading}>Simple, transparent pricing</h2>
        <p className={styles.subheading}>
          Full access to every feature. Pick the plan that works for you.
        </p>

        <div className={styles.cards}>
          {plans.map((plan) => (
            <div
              key={plan.name}
              className={`${styles.card} ${plan.highlight ? styles.cardHighlight : ""}`}
            >
              {plan.badge && (
                <span className={styles.badge}>{plan.badge}</span>
              )}
              <h3 className={styles.planName}>{plan.name}</h3>
              <div className={styles.priceRow}>
                <span className={styles.price}>{plan.price}</span>
                <span className={styles.period}>{plan.period}</span>
              </div>

              <ul className={styles.featureList}>
                {features.map((feature) => (
                  <li key={feature} className={styles.featureItem}>
                    <span className={styles.checkmark}>✓</span>
                    {feature}
                  </li>
                ))}
              </ul>

              <a
                href={CHROME_STORE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={`${styles.ctaButton} ${plan.highlight ? styles.ctaHighlight : ""}`}
              >
                Start Free Trial
              </a>
            </div>
          ))}
        </div>

        <p className={styles.trialNote}>
          14-day free trial, no credit card required
        </p>
      </div>
    </section>
  );
}
