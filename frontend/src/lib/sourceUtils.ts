export function getSourceAlias(name: string): string {
    if (!name) return '';
    const lowerName = name.toLowerCase();
    if (lowerName === 'aquamanga') return 'Aqua';
    if (lowerName === 'flamecomics') return 'Flame';
    if (lowerName === 'asura') return 'Asura';
    if (lowerName === 'thunderscans') return 'Thunder';
    if (lowerName === 'manhuaus') return 'ManhuaUS';
    if (lowerName === 'vortexscans') return 'Vortex';

    // Default: Capitalize first letter
    return name.charAt(0).toUpperCase() + name.slice(1);
}
