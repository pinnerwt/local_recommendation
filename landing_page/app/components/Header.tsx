"use client";

import { useState } from "react";
import Link from "next/link";
import styles from "./Header.module.css";

const CHROME_STORE_URL = "https://chromewebstore.google.com";

export function Header() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link href="/" className={styles.logo}>
          <svg
            className={styles.logoIcon}
            width="28"
            height="28"
            viewBox="0 0 512 512"
            xmlns="http://www.w3.org/2000/svg"
          >
            <g
              fill="none"
              stroke="#64e1d7"
              strokeWidth="14"
              strokeLinecap="round"
            >
              <rect x="116" y="116" width="280" height="280" rx="60" ry="60" />
              <rect x="144" y="144" width="224" height="224" rx="45" ry="45" />
            </g>
          </svg>
          <span className={styles.logoText}>This Is All You Need</span>
        </Link>

        <button
          className={styles.menuToggle}
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label="Toggle navigation menu"
          aria-expanded={menuOpen}
        >
          <span className={`${styles.bar} ${menuOpen ? styles.barOpen : ""}`} />
          <span className={`${styles.bar} ${menuOpen ? styles.barOpen : ""}`} />
          <span className={`${styles.bar} ${menuOpen ? styles.barOpen : ""}`} />
        </button>

        <nav className={`${styles.nav} ${menuOpen ? styles.navOpen : ""}`}>
          <Link
            href="/"
            className={styles.navLink}
            onClick={() => setMenuOpen(false)}
          >
            Home
          </Link>
          <Link
            href="/faq"
            className={styles.navLink}
            onClick={() => setMenuOpen(false)}
          >
            FAQ
          </Link>
          <a
            href={CHROME_STORE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.ctaButton}
            onClick={() => setMenuOpen(false)}
          >
            Install Extension
          </a>
        </nav>
      </div>
    </header>
  );
}
