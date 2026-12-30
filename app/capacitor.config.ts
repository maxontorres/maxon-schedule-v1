import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
	appId: 'com.maxontorres.agenda',
	appName: 'Maxon Agenda',
	webDir: 'build',
	plugins: {
		// The page uses viewport-fit=cover, so say so up front and avoid a layout jump at launch.
		SystemBars: { initialViewportFitValueHint: 'cover', style: 'DARK' },
		LocalNotifications: { smallIcon: 'ic_notification', iconColor: '#008080' }
	}
};

export default config;
