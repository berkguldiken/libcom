import { compareTwoStrings } from 'string-similarity';
import { searchMangaBySource } from './api';



export interface PotentialMatch {
    source: string;
    url: string;
    title: string;
    similarity: number;
    matchedWith: string; // Which variation matched
}

/**
 * Generates multiple variations of a manga title for searching
 * Example: "Maplestory: The Last Adventurer" → 
 *   ["Maplestory: The Last Adventurer", "The Last Adventurer", "Maplestory", "Last Adventurer", ...]
 */
export function generateTitleVariations(title: string): string[] {
    const variations = new Set<string>();
    const cleaned = title.trim();

    // Original
    variations.add(cleaned);

    // Remove colon-separated prefixes (e.g., "Maplestory: The Last Adventurer")
    const colonMatch = cleaned.match(/^([^:]+):\s*(.+)$/);
    if (colonMatch) {
        variations.add(colonMatch[1].trim()); // "Maplestory"
        variations.add(colonMatch[2].trim()); // "The Last Adventurer"
    }

    // Remove leading "The"
    if (cleaned.toLowerCase().startsWith('the ')) {
        variations.add(cleaned.substring(4).trim());
    }

    // Remove season/part indicators
    const withoutSeason = cleaned.replace(/\s*(season|part|vol\.?|volume)\s*\d+/gi, '').trim();
    if (withoutSeason && withoutSeason !== cleaned) {
        variations.add(withoutSeason);
    }

    // Remove special characters
    const alphanumeric = cleaned.replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
    if (alphanumeric) {
        variations.add(alphanumeric);
    }

    // Remove articles and common words for core matching
    const coreWords = cleaned
        .toLowerCase()
        .replace(/\b(the|a|an|of|and|in|to|from)\b/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (coreWords && coreWords.length > 3) {
        variations.add(coreWords);
    }

    // Filter out very short variations (< 3 chars) and return Array
    return Array.from(variations).filter(v => v.length >= 3);
}

/**
 * Normalizes a title for comparison (lowercase, no special chars, single spaces)
 */
function normalizeForComparison(title: string): string {
    return title
        .toLowerCase()
        .replace(/[^\w\s]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Calculates similarity between two titles (0-1, where 1 is identical)
 */
export function calculateSimilarity(title1: string, title2: string): number {
    const normalized1 = normalizeForComparison(title1);
    const normalized2 = normalizeForComparison(title2);
    return compareTwoStrings(normalized1, normalized2);
}

/**
 * Searches all sources (except current) for potential matches
 * Returns sorted by similarity score (best matches first)
 */
export async function findPotentialMatches(
    mangaTitle: string,
    currentSource: string,
    mangaId?: number
): Promise<PotentialMatch[]> {
    const knownSources = ['asura', 'flamecomics', 'aquamanga', 'thunderscans', 'manhuaus', 'vortexscans'];
    const otherSources = knownSources.filter(s => s !== currentSource);

    const titleVariations = generateTitleVariations(mangaTitle);

    console.log('🔍 Searching with variations:', titleVariations);

    // Search all sources in parallel
    const sourceSearchPromises = otherSources.map(async (src) => {
        const foundInSource = new Map<string, PotentialMatch>(); // Dedupe by URL

        // Search all variations for this source in parallel
        const variationPromises = titleVariations.map(async (variation) => {
            try {
                console.log(`🔎 Searching ${src} for: "${variation}"`);
                const results = await searchMangaBySource(src, variation);
                console.log(`📚 ${src} results for "${variation}":`, results.length, 'manga found');
                return { variation, results };
            } catch (e) {
                console.warn(`Search failed for ${src} with "${variation}":`, e);
                return { variation, results: [] };
            }
        });

        const variationResults = await Promise.all(variationPromises);

        // Process all results from all variations
        for (const { results } of variationResults) {
            for (const result of results) {
                const similarity = calculateSimilarity(mangaTitle, result.title);

                // Only include if similarity > 0.5 (50%)
                if (similarity > 0.5) {
                    // Keep the best match for this URL
                    if (!foundInSource.has(result.url) || foundInSource.get(result.url)!.similarity < similarity) {
                        foundInSource.set(result.url, {
                            source: src,
                            url: result.url,
                            title: result.title,
                            similarity: similarity,
                            matchedWith: mangaTitle
                        });
                    }
                }
            }
        }

        return Array.from(foundInSource.values());
    });

    // Wait for all sources to complete
    const allSourceResults = await Promise.all(sourceSearchPromises);
    const allPotentialMatches = allSourceResults.flat();

    // Sort by similarity (best matches first)
    const sortedMatches = allPotentialMatches.sort((a, b) => b.similarity - a.similarity);

    console.log('📊 Total potential matches:', sortedMatches.length);
    if (sortedMatches.length > 0) {
        console.log('Top matches:', sortedMatches.slice(0, 3).map(m => `${m.title} (${Math.round(m.similarity * 100)}%)`));
    }

    return sortedMatches;
}
