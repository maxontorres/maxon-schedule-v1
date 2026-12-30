// Invented data for workout.test.ts, standing in for the synced store.
import type { Activity, ExerciseEntry, Iso, Log, Routine, Targets } from '#lib/types.ts';

const gym: Activity = {
	uuid: 'u-gym', id: 'activity-gym', title: 'Gym', sectionTitle: 'Morning', start: 360, end: 420, days: [1, 3], icon: 'dumbbell', color: 'mint',
	optional: false, showEnd: true, training: false, classDaysOnly: false, nowOnly: false, closedDates: [],
	workouts: { monday: { muscleGroup: 'Arms', exercises: [] }, wednesday: { muscleGroup: 'Legs', exercises: [] } },
	workoutPlans: [{
		id: 'p1', title: 'Test plan', startDate: '2030-01-07', notes: ['Plan note'],
		workouts: {
			monday: { muscleGroup: 'Arms', icon: 'flex', warmup: '5 minutes', exercises: [{ name: 'Hammer Curl', load: '10 kg/hand', sets: '3 × 8', tip: 'Slow' }, { name: 'Test Carry', sets: '2 × 20' }] },
			wednesday: { muscleGroup: 'Legs', exercises: [{ name: 'Test Squat', load: '40 kg total', sets: '3 × 5' }] }
		}
	}]
};
const routine: Routine = {
	timezone: 'UTC', timezoneLabel: 'UTC', maidDays: [], holidays: [], plates: [], foodGroups: [], nutrition: [],
	sections: [{ uuid: 's', id: 's', title: 'Morning', items: [gym] }]
};

class Store {
	ready = $state(true);
	routine = $state.raw<Routine | null>(routine);
	log = $state.raw<Log>({});
	targets = $state.raw<Targets>({});
	sync = $state({ state: 'synced', pending: 0, message: '' });
}
export const store = new Store();
export const failing = { value: false };
function check() { if (failing.value) throw new Error('full'); }
// What a finished sync does: every object is new.
export function refresh() {
	store.routine = structuredClone(store.routine);
	store.log = structuredClone(store.log);
	store.targets = structuredClone(store.targets);
}
export function setExerciseLog(iso: Iso, name: string, entry: ExerciseEntry | null) {
	check();
	const exercises = { ...store.log[iso]?.exercises };
	if (entry) exercises[name] = entry; else delete exercises[name];
	store.log = { ...store.log, [iso]: { ...store.log[iso], exercises } };
}
export function saveSession(iso: Iso, note: string, exercises: Record<string, ExerciseEntry>) {
	check();
	store.log = { ...store.log, [iso]: { ...store.log[iso], note, exercises } };
}
export function setTarget(iso: Iso, name: string, load: string | null) {
	check();
	const day = { ...store.targets[iso] };
	if (load) day[name] = load; else delete day[name];
	store.targets = { ...store.targets, [iso]: day };
}
