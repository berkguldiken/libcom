/**
 * Format a chapter string into a crisp short form (e.g. "Chapter 52" -> "Ch. 52", "52" -> "Ch. 52")
 */
export function formatChapterShort(raw?: string | null): string {
    if (!raw) return 'Updated';
    const trimmed = raw.trim();
    if (!trimmed) return 'Updated';
    const match = trimmed.match(/^(?:chapter|ch\.?)\s*(.+)$/i);
    if (match) {
        return `Ch. ${match[1].trim()}`;
    }
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
        return `Ch. ${trimmed}`;
    }
    return trimmed;
}

/**
 * Format a date to crisp relative time (e.g., "3d ago", "2h ago") or short date (e.g., "1 Sep 2025")
 * @param dateString - ISO date string or human date string
 * @returns Formatted time string
 */
export function formatRelativeTime(dateString?: string | null): string {
    if (!dateString) return '';

    const raw = dateString.trim();
    if (!raw) return '';

    const date = new Date(raw);
    if (isNaN(date.getTime())) {
        // Compact common scraper strings like "2 hours ago" -> "2h ago"
        return raw
            .replace(/\b(\d+)\s+seconds?\s+ago\b/i, '$1s ago')
            .replace(/\b(\d+)\s+minutes?\s+ago\b/i, '$1m ago')
            .replace(/\b(\d+)\s+hours?\s+ago\b/i, '$1h ago')
            .replace(/\b(\d+)\s+days?\s+ago\b/i, '$1d ago')
            .replace(/\b(\d+)\s+weeks?\s+ago\b/i, '$1w ago')
            .replace(/\b(\d+)\s+months?\s+ago\b/i, '$1mo ago')
            .replace(/\b(\d+)\s+years?\s+ago\b/i, '$1y ago');
    }

    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffSeconds = Math.floor(diffMs / 1000);
    const diffMinutes = Math.floor(diffSeconds / 60);
    const diffHours = Math.floor(diffMinutes / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffSeconds < 60) return 'just now';
    if (diffMinutes < 60) return `${diffMinutes}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;

    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const day = date.getDate();
    const month = months[date.getMonth()];

    if (date.getFullYear() !== now.getFullYear()) {
        return `${day} ${month} ${date.getFullYear()}`;
    }

    return `${day} ${month}`;
}
