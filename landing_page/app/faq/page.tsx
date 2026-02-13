import { Metadata } from 'next';
import FaqAccordion from '../components/FaqAccordion';
import styles from '../components/LegalLayout.module.css';

export const metadata: Metadata = {
  title: 'FAQ — This Is All You Need',
  description: 'Frequently Asked Questions about This Is All You Need Chrome extension',
  alternates: {
    canonical: '/faq',
  },
};

const faqItems = [
  {
    question: 'What is This Is All You Need?',
    answer:
      'This Is All You Need is an AI-powered Chrome extension that learns your browsing patterns to surface relevant content. It monitors your activity on whitelisted domains, builds a profile of your interests, and uses your configured LLM API to generate personalized recommendations and pre-load pages that match your interests.',
  },
  {
    question: 'How does it work?',
    answer:
      'The Extension tracks browsing signals (dwell time, scroll depth, click patterns) on domains you whitelist. It analyzes page content to understand your interests and builds a local profile. When you request a recommendation, it sends your query to your configured LLM API endpoint, which generates suggestions based on your profile. All processing happens locally in your browser.',
  },
  {
    question: 'Is my data private?',
    answer:
      'Yes, completely. All your data is stored locally in your browser using chrome.storage.local and IndexedDB. We never see your browsing history, interests, or queries. The only data that leaves your browser is when you explicitly send a query to your own LLM API endpoint. This Is All You Need LLC servers never receive your browsing data.',
  },
  {
    question: 'What LLM providers are supported?',
    answer:
      'The Extension supports any OpenAI-compatible API. This includes OpenAI, Anthropic (via proxy), Ollama for local models, and any other service that implements the OpenAI API format. You provide your own API credentials and choose your preferred provider.',
  },
  {
    question: 'Is it free?',
    answer:
      'The extension offers a generous free tier with four core features: Predictive Navigation, Intent Labeling, Content Filter, and Auto-Interactions. Premium features — including Discovery Feed, Web Summaries, Browser Agent, and Temporal Routines — are available for $7/month or $49/year after a 14-day free trial. No credit card required to start. You always bring your own LLM API key.',
  },
  {
    question: 'How do I configure features?',
    answer:
      'Open the Extension popup from your browser toolbar to access the settings page. From there, you can whitelist domains, configure your LLM API credentials, toggle features on/off (browsing monitoring, recommendations, pre-loading), and manage your interest profile.',
  },
  {
    question: 'What browsers are supported?',
    answer:
      'This Is All You Need is available for Google Chrome and all Chromium-based browsers, including Microsoft Edge, Brave, Arc, and others. It requires Chrome/Chromium version 90 or later.',
  },
  {
    question: 'How do I uninstall the Extension?',
    answer:
      'Right-click the Extension icon in your browser toolbar and select "Remove from Chrome" (or equivalent for your browser). Alternatively, go to chrome://extensions, find This Is All You Need, and click the "Remove" button. All your data is automatically deleted when you uninstall.',
  },
  {
    question: 'What\'s included in the free trial?',
    answer:
      'The 14-day free trial gives you full access to all eight features — both free and premium. No credit card is required to start. When the trial ends, you\'ll keep access to the four free features, and premium features will be locked until you subscribe.',
  },
  {
    question: 'How do I cancel my subscription?',
    answer:
      'You can cancel anytime from the extension settings page. Click "Manage Subscription" to open the Stripe billing portal, where you can cancel, change plans, or update payment details. After cancellation, you\'ll keep premium access until the end of your current billing period.',
  },
  {
    question: 'What happens when my trial expires?',
    answer:
      'When your 14-day trial ends, you\'ll automatically switch to the free tier. The four free features (Predictive Navigation, Intent Labeling, Content Filter, Auto-Interactions) continue working. Premium features (Discovery Feed, Web Summaries, Browser Agent, Temporal Routines) will show a lock icon in settings until you subscribe.',
  },
];

export default function FaqPage() {
  return (
    <div className={styles.container}>
      <h1 className={styles.heading}>Frequently Asked Questions</h1>
      <p className={styles.paragraph} style={{ marginBottom: '40px' }}>
        Find answers to common questions about This Is All You Need and how to
        get the most out of your browsing experience.
      </p>

      <FaqAccordion items={faqItems} />

      <div className={styles.cta}>
        <h2 className={styles.ctaHeading}>Ready to get started?</h2>
        <a href="#install" className={styles.ctaButton}>
          Install Extension
        </a>
      </div>
    </div>
  );
}
