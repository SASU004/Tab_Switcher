/** Chrome tab IDs are unique within a browser session (REBUILD_PLAN.md, Section E). */
export type TabId = number;

/** MRU order, index 0 = most recently used. */
export type MruOrder = readonly TabId[];
