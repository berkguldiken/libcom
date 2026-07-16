export function getSourceKey(name: string): string {
    if (!name) return '';
    const compactName = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    const aliases: Record<string, string> = {
        aqua: 'aquamanga',
        aquamanga: 'aquamanga',
        asura: 'asura',
        asurascans: 'asura',
        flame: 'flamecomics',
        flamecomics: 'flamecomics',
        manhua: 'manhuaus',
        manhuaus: 'manhuaus',
        thunder: 'thunderscans',
        thunderscans: 'thunderscans',
        vortex: 'vortexscans',
        vortexscans: 'vortexscans',
    };
    return aliases[compactName] || compactName;
}

export function getSourceAlias(name: string): string {
    if (!name) return '';
    const sourceKey = getSourceKey(name);
    if (sourceKey === 'aquamanga') return 'Aqua';
    if (sourceKey === 'flamecomics') return 'Flame';
    if (sourceKey === 'asura') return 'Asura';
    if (sourceKey === 'thunderscans') return 'Thunder';
    if (sourceKey === 'manhuaus') return 'ManhuaUS';
    if (sourceKey === 'vortexscans') return 'Vortex';

    // Default: Capitalize first letter
    return name.charAt(0).toUpperCase() + name.slice(1);
}
