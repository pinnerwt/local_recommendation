import { useState, useEffect, useRef, useCallback } from 'react';
import { sendMessage } from '../../infra/messaging/rpc.ts';
import { createLogger } from '../../infra/logging/logger.ts';
import type { FeedItem } from '../../features/discovery-feed/feed-loader.ts';
import { toCardViewModel, type CardViewModel } from '../../features/discovery-feed/micro-insight-card.ts';
import { assembleFeed, getPage } from '../../features/discovery-feed/feed-assembly.ts';
import { FeedSignalReporter } from '../../features/discovery-feed/feed-signals.ts';
import { mapRecommendationsToFeedItems } from './feed-mapping.ts';

const log = createLogger('content:newtab');

// ── Signal Reporter ──────────────────────────────────────────────────

const reporter = new FeedSignalReporter({
  reportSignal: async (signal) => {
    await sendMessage('reportSignal', {
      type: signal.type === 'positive' ? 'click' : 'bounce',
      url: signal.url,
      domain: '',
      value: 1,
      timestamp: Date.now(),
    });
  },
});

// ── Insight Card ─────────────────────────────────────────────────────

function InsightCard({
  item,
  vm,
  onScrollPast,
}: {
  item: FeedItem;
  vm: CardViewModel;
  onScrollPast: (item: FeedItem) => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const clickedRef = useRef(false);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting && !clickedRef.current) {
            onScrollPast(item);
          }
        }
      },
      { threshold: 0 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [item, onScrollPast]);

  function handleClick() {
    clickedRef.current = true;
    reporter.reportClick(item);
    void sendMessage('openBackgroundTab', { url: item.url });
  }

  return (
    <div
      ref={cardRef}
      onClick={handleClick}
      style={styles.card}
      role="link"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter') handleClick(); }}
    >
      <h3 style={styles.cardTitle}>{vm.title}</h3>
      <p style={styles.cardInsight}>{vm.insight}</p>
      <div style={styles.cardFooter}>
        <span style={styles.cardMeta}>{vm.domain}</span>
        <span style={styles.cardDot}>&middot;</span>
        <span style={styles.cardMeta}>{vm.date}</span>
        {vm.relevanceTag && (
          <span style={styles.relevanceBadge}>{vm.relevanceTag}</span>
        )}
      </div>
    </div>
  );
}

// ── App ──────────────────────────────────────────────────────────────

type LoadState = 'loading' | 'loaded' | 'error';

export default function App() {
  const [assembled, setAssembled] = useState<FeedItem[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchFeed() {
      try {
        const recs = await sendMessage('getRecommendations', {
          url: '',
          domain: '',
          title: 'New Tab',
          topics: [],
        });

        if (cancelled) return;

        const items = mapRecommendationsToFeedItems(recs);
        const feed = await assembleFeed(items, {
          embedTexts: async (texts) => sendMessage('embedTexts', { texts }),
        });
        setAssembled(feed);
        setLoadState('loaded');
      } catch (error) {
        log.error('feed load failed', error);
        if (!cancelled) setLoadState('error');
      }
    }

    void fetchFeed();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setCurrentPage((prev) => prev + 1);
          }
        }
      },
      { rootMargin: '200px' },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [assembled]);

  const handleScrollPast = useCallback((item: FeedItem) => {
    reporter.reportScrollPast(item);
  }, []);

  const allVisible: FeedItem[] = [];
  for (let p = 1; p <= currentPage; p++) {
    const page = getPage(assembled, p);
    allVisible.push(...page);
  }
  const hasMore = allVisible.length < assembled.length;

  // ── Loading State ──────────────────────────────────────────────────
  if (loadState === 'loading') {
    return (
      <div style={styles.page}>
        <div style={styles.centerMessage}>
          <div style={styles.spinner} />
          <p style={styles.loadingText}>Loading insights...</p>
        </div>
      </div>
    );
  }

  // ── Error State ────────────────────────────────────────────────────
  if (loadState === 'error') {
    return (
      <div style={styles.page}>
        <div style={styles.centerMessage}>
          <p style={styles.emptyText}>Failed to load feed. Try again later.</p>
          <button
            onClick={() => { setLoadState('loading'); window.location.reload(); }}
            style={styles.retryButton}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  // ── Empty State ────────────────────────────────────────────────────
  if (assembled.length === 0) {
    return (
      <div style={styles.page}>
        <div style={styles.centerMessage}>
          <p style={styles.emptyIcon}>&#128269;</p>
          <p style={styles.emptyText}>
            No insights yet. Browse the web and check back!
          </p>
        </div>
      </div>
    );
  }

  // ── Feed ───────────────────────────────────────────────────────────
  return (
    <div style={styles.page}>
      <header style={styles.header}>
        <h1 style={styles.headerTitle}>Discovery Feed</h1>
        <p style={styles.headerSubtitle}>
          {assembled.length} insight{assembled.length !== 1 ? 's' : ''} curated for you
        </p>
      </header>

      <main style={styles.feedContainer}>
        {allVisible.map((item) => {
          const vm = toCardViewModel(item);
          return (
            <InsightCard
              key={item.url}
              item={item}
              vm={vm}
              onScrollPast={handleScrollPast}
            />
          );
        })}

        {hasMore && (
          <div ref={sentinelRef} style={styles.sentinel}>
            <p style={styles.loadingMore}>Loading more...</p>
          </div>
        )}
      </main>
    </div>
  );
}

// ── Styles ───────────────────────────────────────────────────────────

const FONT_STACK =
  '"DM Sans", "Instrument Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: '100vh',
    backgroundColor: '#f9fafb',
    fontFamily: FONT_STACK,
    padding: '32px 16px',
  },
  header: {
    maxWidth: 640,
    margin: '0 auto 24px',
    padding: '0 0 16px',
    borderBottom: '1px solid #e5e7eb',
  },
  headerTitle: {
    margin: 0,
    fontSize: 22,
    fontWeight: 700,
    color: '#111827',
    letterSpacing: '-0.02em',
  },
  headerSubtitle: {
    margin: '4px 0 0',
    fontSize: 13,
    color: '#9ca3af',
    fontWeight: 400,
  },
  feedContainer: {
    maxWidth: 640,
    margin: '0 auto',
  },
  card: {
    backgroundColor: '#fff',
    boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
    borderRadius: 8,
    padding: 16,
    marginBottom: 12,
    cursor: 'pointer',
    transition: 'box-shadow 0.15s ease, transform 0.15s ease',
  },
  cardTitle: {
    margin: '0 0 6px',
    fontSize: 16,
    fontWeight: 600,
    color: '#111827',
    lineHeight: 1.35,
  },
  cardInsight: {
    margin: '0 0 10px',
    fontSize: 14,
    color: '#4b5563',
    lineHeight: 1.5,
    display: '-webkit-box',
    WebkitLineClamp: 3,
    WebkitBoxOrient: 'vertical' as const,
    overflow: 'hidden',
  },
  cardFooter: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap' as const,
  },
  cardMeta: {
    fontSize: 12,
    color: '#9ca3af',
    fontWeight: 400,
  },
  cardDot: {
    fontSize: 12,
    color: '#d1d5db',
  },
  relevanceBadge: {
    display: 'inline-block',
    fontSize: 11,
    fontWeight: 600,
    backgroundColor: '#e0f2fe',
    color: '#0369a1',
    borderRadius: 12,
    padding: '2px 8px',
    marginLeft: 'auto',
  },
  centerMessage: {
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '60vh',
    textAlign: 'center' as const,
  },
  spinner: {
    width: 32,
    height: 32,
    border: '3px solid #e5e7eb',
    borderTopColor: '#3b82f6',
    borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: '#9ca3af',
  },
  emptyIcon: {
    fontSize: 40,
    margin: '0 0 8px',
  },
  emptyText: {
    fontSize: 15,
    color: '#6b7280',
    maxWidth: 300,
    lineHeight: 1.5,
  },
  retryButton: {
    marginTop: 12,
    padding: '8px 20px',
    border: 'none',
    borderRadius: 6,
    backgroundColor: '#3b82f6',
    color: '#fff',
    fontSize: 13,
    fontWeight: 500,
    cursor: 'pointer',
  },
  sentinel: {
    padding: '16px 0',
    textAlign: 'center' as const,
  },
  loadingMore: {
    fontSize: 13,
    color: '#9ca3af',
  },
};
