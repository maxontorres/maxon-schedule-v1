import { redirect } from '@sveltejs/kit';
import { isIso } from '#lib/domain/dates.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params }) => {
	if (!isIso(params.date)) redirect(307, '/');
};
