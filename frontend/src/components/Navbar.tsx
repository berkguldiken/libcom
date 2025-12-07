'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useSession, signIn, signOut } from 'next-auth/react';
import SettingsMenu from './SettingsMenu';
import styles from './Navbar.module.css';

interface NavbarProps {
    showLogo?: boolean;
}

export default function Navbar({ showLogo = true }: NavbarProps) {
    const [scrolled, setScrolled] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const pathname = usePathname();
    const router = useRouter();
    const { data: session, status } = useSession();

    useEffect(() => {
        const handleScroll = () => {
            setScrolled(window.scrollY > 50);
        };

        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    // Listen for auth errors and reload to update UI
    useEffect(() => {
        const handleAuthError = () => {
            console.log('Navbar: Auth error detected, reloading page');
            window.location.reload();
        };
        window.addEventListener('auth:error', handleAuthError);
        return () => window.removeEventListener('auth:error', handleAuthError);
    }, []);

    // Close mobile menu when route changes
    useEffect(() => {
        setMobileMenuOpen(false);
    }, [pathname]);

    const handleSearch = (e: React.FormEvent) => {
        e.preventDefault();
        if (searchQuery.trim()) {
            router.push(`/search?q=${encodeURIComponent(searchQuery)}`);
            setMobileMenuOpen(false);
        }
    };

    return (
        <nav className={`${styles.navbar} ${scrolled ? styles.scrolled : ''}`}>
            <div
                className={styles.logo}
                onClick={() => router.push('/')}
                style={{ opacity: showLogo ? 1 : 0, pointerEvents: showLogo ? 'auto' : 'none' }}
            >
                <img src="/logo.png" alt="Libcom Logo" className={styles.logoImage} />
                LIBCOM
            </div>

            <div className={styles.navLinks}>
                <Link href="/" className={styles.link}>Home</Link>
                <Link href="/library" className={styles.link}>Library</Link>
                <Link href="/history" className={styles.link}>History</Link>
            </div>

            <div className={styles.actions}>
                <form onSubmit={handleSearch} className={styles.searchForm}>
                    <input
                        type="text"
                        placeholder="Search..."
                        className={styles.search}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </form>

                <SettingsMenu />

                {status === 'loading' ? (
                    <button className={styles.authButton} disabled>...</button>
                ) : session ? (
                    <button onClick={() => signOut()} className={styles.authButton}>Sign Out</button>
                ) : (
                    <button onClick={() => signIn('google')} className={styles.authButton}>Sign In</button>
                )}

                <button
                    className={styles.hamburger}
                    onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                    aria-label="Toggle menu"
                >
                    <span className={`${styles.bar} ${mobileMenuOpen ? styles.open : ''}`}></span>
                    <span className={`${styles.bar} ${mobileMenuOpen ? styles.open : ''}`}></span>
                    <span className={`${styles.bar} ${mobileMenuOpen ? styles.open : ''}`}></span>
                </button>
            </div>

            {/* Mobile Menu */}
            <div className={`${styles.mobileMenu} ${mobileMenuOpen ? styles.open : ''}`}>
                <div className={styles.mobileLinks}>
                    <Link href="/" className={styles.mobileLink}>Home</Link>
                    <Link href="/library" className={styles.mobileLink}>Library</Link>
                    <Link href="/history" className={styles.mobileLink}>History</Link>

                    {/* Mobile Auth Button */}
                    {status === 'loading' ? (
                        <button className={styles.mobileAuthButton} disabled>...</button>
                    ) : session ? (
                        <button onClick={() => signOut()} className={styles.mobileAuthButton}>Sign Out</button>
                    ) : (
                        <button onClick={() => signIn('google')} className={styles.mobileAuthButton}>Sign In</button>
                    )}
                </div>
            </div>
        </nav>
    );
}
