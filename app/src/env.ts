import { defineEnvVars } from '@sveltejs/kit/env';

// Built into the app, so only the publishable key belongs here. Never the secret or service_role key.
export const variables = defineEnvVars({
	PUBLIC_SUPABASE_URL: { public: true, static: true, description: 'Supabase project URL' },
	PUBLIC_SUPABASE_PUBLISHABLE_KEY: { public: true, static: true, description: 'Supabase publishable key' }
});
