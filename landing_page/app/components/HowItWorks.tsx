import styles from "./HowItWorks.module.css";

const steps = [
  {
    number: "01",
    title: "Install the extension",
    description:
      "Add it to Chrome in one click. Configure your LLM provider — use OpenAI, a local model with Ollama, or any OpenAI-compatible API.",
  },
  {
    number: "02",
    title: "Browse normally",
    description:
      "Go about your day. The extension quietly observes your patterns on sites you whitelist — dwell time, scroll depth, and interests.",
  },
  {
    number: "03",
    title: "AI learns your patterns",
    description:
      "Your browsing signals build a local interest profile. Temporal routines emerge. The recommendation engine calibrates to you.",
  },
  {
    number: "04",
    title: "Content surfaces to you",
    description:
      'Relevant links get highlighted. Your workspace pre-loads before your morning routine. The discovery feed fills with micro-insights. It just works.',
  },
];

export function HowItWorks() {
  return (
    <section className={styles.section}>
      <div className={styles.inner}>
        <h2 className={styles.heading}>How it works</h2>
        <div className={styles.steps}>
          {steps.map((step) => (
            <div key={step.number} className={styles.step}>
              <span className={styles.number}>{step.number}</span>
              <div>
                <h3 className={styles.stepTitle}>{step.title}</h3>
                <p className={styles.stepDescription}>{step.description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
