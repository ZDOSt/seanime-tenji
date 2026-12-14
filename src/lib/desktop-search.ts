/** Case-insensitive title contains; used by the desktop library search. */
export function matchesSearch(title: string | null | undefined, query: string): boolean {
    if (!query) return true
    if (!title) return false
    return title.toLowerCase().includes(query.toLowerCase().trim())
}
