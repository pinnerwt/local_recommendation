import Link from "next/link";
import styles from "./Footer.module.css";

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.links}>
          <Link href="/terms" className={styles.link}>
            Terms
          </Link>
          <Link href="/privacy" className={styles.link}>
            Privacy
          </Link>
          <Link href="/faq" className={styles.link}>
            FAQ
          </Link>
        </div>
        <p className={styles.copyright}>
          &copy; {year} This Is All You Need LLC
        </p>
      </div>
    </footer>
  );
}
