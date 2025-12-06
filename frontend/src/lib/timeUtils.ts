/**
 * Format a date to relative time (e.g., "3 days ago") or absolute date (e.g., "17 Nov")
 * @param dateString - ISO date string or date string
 * @returns Formatted time string
 */
export function formatRelativeTime(dateString: string): string {
    if (!dateString) return '';

    // If the string is not a valid date format, return it as-is
    // This handles cases like "Recently", "Updated", etc.
    const date = new Date(dateString);
    if (isNaN(date.getTime())) {
        return dateString;
    }

    const now = new Date();

    // Calculate difference in milliseconds
    const diffMs = now.getTime() - date.getTime();
    const diffSeconds = Math.floor(diffMs / 1000);
    const diffMinutes = Math.floor(diffSeconds / 60);
    const diffHours = Math.floor(diffMinutes / 60);
    const diffDays = Math.floor(diffHours / 24);

    // Less than a minute
    if (diffSeconds < 60) {
        return 'just now';
    }

    // Less than an hour
    if (diffMinutes < 60) {
        return `${diffMinutes} ${diffMinutes === 1 ? 'minute' : 'minutes'} ago`;
    }

    // Less than a day
    if (diffHours < 24) {
        return `${diffHours} ${diffHours === 1 ? 'hour' : 'hours'} ago`;
    }

    // Less than a week (7 days)
    if (diffDays < 7) {
        return `${diffDays} ${diffDays === 1 ? 'day' : 'days'} ago`;
    }

    // More than a week - show absolute date
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const day = date.getDate();
    const month = months[date.getMonth()];

    // Include year if it's not current year
    if (date.getFullYear() !== now.getFullYear()) {
        return `${day} ${month} ${date.getFullYear()}`;
    }

    return `${day} ${month}`;
}
