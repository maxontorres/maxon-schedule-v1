import type { Iso } from '#lib/types.ts';

export type LogField = 'load' | 'reps' | 'note';
export interface LogDraft { note: string; exercises: Record<string, Record<LogField, string>> }

// Unsaved session logs by date. They live outside the page so changing day or leaving it keeps them.
export const drafts: Record<Iso, LogDraft> = $state({});
