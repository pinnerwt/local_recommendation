import styles from "./FeatureShowcase.module.css";

const features = [
  {
    icon: "🎯",
    title: "Predictive Navigation",
    description:
      'An "Up Next" bubble anticipates your next page and pre-loads it in the background — ready before you even click.',
    premium: false,
  },
  {
    icon: "🔮",
    title: "Discovery Feed",
    description:
      "A TikTok-style feed of AI-extracted micro-insights from research papers, blogs, and niche sources tailored to your interests.",
    premium: true,
  },
  {
    icon: "📋",
    title: "Web Summaries",
    description:
      "Search results automatically synthesized into a concise brief with citations. Get the gist of the top results in seconds.",
    premium: true,
  },
  {
    icon: "🏷️",
    title: "Intent Labeling",
    description:
      "Color-coded relevance badges appear next to links on Hacker News, Reddit, and search results so you instantly spot what matters.",
    premium: false,
  },
  {
    icon: "🧘",
    title: "Content Filter",
    description:
      "A real-time Attention Score highlights valuable content and dims distractions. Stay focused on what counts.",
    premium: false,
  },
  {
    icon: "🤖",
    title: "Browser Agent",
    description:
      'A chat-powered assistant in the side panel. Tell it what you need in plain English — "Find React release notes and save to Notion."',
    premium: true,
  },
  {
    icon: "⏰",
    title: "Temporal Routines",
    description:
      "Time-based routines that learn your schedule. Your morning workspace pre-loads tabs, dashboards, and feeds before you sit down.",
    premium: true,
  },
  {
    icon: "⚡",
    title: "Auto-Interactions",
    description:
      "Automated form fills, cookie dismissals, and repetitive interactions handled silently so you never waste another click.",
    premium: false,
  },
];

export function FeatureShowcase() {
  return (
    <section className={styles.section}>
      <div className={styles.inner}>
        <h2 className={styles.heading}>Everything you need, built in</h2>
        <p className={styles.subheading}>
          Eight AI-powered capabilities that work together to transform how you
          browse.
        </p>
        <div className={styles.grid}>
          {features.map((feature) => (
            <div key={feature.title} className={styles.card}>
              {feature.premium && (
                <span className={styles.proBadge}>PRO</span>
              )}
              <span className={styles.icon}>{feature.icon}</span>
              <h3 className={styles.cardTitle}>{feature.title}</h3>
              <p className={styles.cardDescription}>{feature.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
