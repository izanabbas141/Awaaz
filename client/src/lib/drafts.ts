/** Offline text drafts. They are only stored; sending always needs a person to open and review them. */
export type Draft = {id: string; text: string; lang: string; at: string};
const key = (owner: string) => 'awaaz-drafts:' + owner;
export const drafts = (owner: string): Draft[] => { try { return JSON.parse(localStorage.getItem(key(owner)) || '[]'); } catch { return []; } };
const save = (owner: string, d: Draft[]) => { localStorage.setItem(key(owner), JSON.stringify(d.slice(0, 50))); dispatchEvent(new Event('awaaz-drafts')); };
export const addDraft = (owner: string, d: Draft) => save(owner, [d, ...drafts(owner)]);
export const dropDraft = (owner: string, id: string) => save(owner, drafts(owner).filter(d => d.id !== id));
