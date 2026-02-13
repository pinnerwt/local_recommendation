'use client';

import { useState } from 'react';
import styles from './FaqAccordion.module.css';

interface FaqItem {
  question: string;
  answer: string;
}

interface FaqAccordionProps {
  items: FaqItem[];
}

export default function FaqAccordion({ items }: FaqAccordionProps) {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const toggleItem = (index: number) => {
    setExpandedIndex(expandedIndex === index ? null : index);
  };

  return (
    <div className={styles.accordion}>
      {items.map((item, index) => (
        <div key={index} className={styles.item}>
          <button
            className={styles.question}
            onClick={() => toggleItem(index)}
            type="button"
          >
            <span className={styles.questionText}>{item.question}</span>
            <div
              className={`${styles.chevron} ${
                expandedIndex === index ? styles.chevronOpen : ''
              }`}
            >
              ▼
            </div>
          </button>
          {expandedIndex === index && (
            <div className={styles.answer}>{item.answer}</div>
          )}
        </div>
      ))}
    </div>
  );
}
