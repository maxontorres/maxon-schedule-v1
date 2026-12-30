// books.ts throws errors that are ready to show; a failed fetch throws a TypeError with the browser's own wording.
export function fileError(error: unknown): string {
	return error instanceof Error && !(error instanceof TypeError) ? error.message : 'Could not open this file. Check your connection.';
}
