// Artwork by icon name (activities), exercise name and workout icon (muscle maps).
export interface ActivityArt {
	src: string; still?: string; // still replaces an animation when the user prefers reduced motion
	size?: number; // native pixel size, 256 when missing
	kingdom?: string; lockIn?: string; lockInStill?: string; // art for those themes
}
export interface ExerciseArt { src: string; still?: string; alt: string }

export const activityArt: Partial<Record<string, ActivityArt>> = {
	free: {src: "/icons/free-time.png", kingdom: "/icons/kingdom/free-time.png", lockIn: "/icons/lock-in/free-time.png"},
	wake: {src: "/icons/wake-bed.gif", still: "/icons/wake-bed.png", size: 48, kingdom: "/icons/kingdom/wake-up.png", lockIn: "/icons/lock-in/wake-up.png"},
	coffee: {src: "/icons/americano.png", kingdom: "/icons/kingdom/americano.png"},
	shaker: {src: "/icons/black-shaker.png", kingdom: "/icons/kingdom/protein-shake.png"},
	glove: {src: "/icons/muay-lao.png"},
	shower: {src: "/icons/shower-water.gif", still: "/icons/shower-water.png", size: 48, kingdom: "/icons/kingdom/shower.png"},
	care: {src: "/icons/shower-water.gif", still: "/icons/shower-water.png", size: 48, kingdom: "/icons/kingdom/shower.png"},
	briefcase: {src: "/icons/office-avatar.png", kingdom: "/icons/kingdom/office.png", lockIn: "/icons/lock-in/office.gif", lockInStill: "/icons/office-avatar.png"},
	lunch: {src: "/icons/lunch-meal.png"},
	breakfast: {src: "/icons/breakfast-meal.png", kingdom: "/icons/kingdom/breakfast.png"},
	snack: {src: "/icons/almonds-snack.png"},
	book: {src: "/icons/teaching-avatar.png", kingdom: "/icons/kingdom/teaching.png", lockIn: "/icons/lock-in/teaching.png"},
	dinner: {src: "/icons/dinner-meal.png"},
	moon: {src: "/icons/sleep-avatar.png", lockIn: "/icons/lock-in/sleep.png"}
};

// Theme art for activities drawn with a sprite icon, which have no activityArt entry.
const kingdomFallback: Partial<Record<string, string>> = {
	"screens-off": "/icons/kingdom/screens-off.png",
	finish: "/icons/kingdom/finish-class.png",
	bag: "/icons/kingdom/prepare-tomorrow.png"
};
const lockInFallback: Partial<Record<string, string>> = {
	"screens-off": "/icons/lock-in/screens-off.png",
	finish: "/icons/lock-in/finish-class.png",
	bag: "/icons/lock-in/prepare-tomorrow.png"
};
// The gym keeps its own art whatever the day's workout icon is.
export function kingdomFallbackArt(activityId: string | undefined, icon: string): string | undefined {
	return activityId === "activity-gym" ? "/icons/kingdom/gym.png" : kingdomFallback[icon];
}
export function lockInFallbackArt(activityId: string | undefined, icon: string): string | undefined {
	return activityId === "activity-gym" ? "/icons/lock-in/gym.png" : lockInFallback[icon];
}

export const muscleGroupArt: Partial<Record<string, ExerciseArt>> = {
	flex: {src: "/icons/muscles-arms.png", alt: "Front and back views with biceps, triceps, forearms and shoulders highlighted in red"},
	squat: {src: "/icons/muscles-legs-core.png", alt: "Front and back views with abdominal muscles, quadriceps, hamstrings, glutes, calves and lower back highlighted in red"},
	press: {src: "/icons/muscles-chest-shoulders.png", alt: "Front and back views with chest, shoulders and triceps highlighted in red"},
	pulldown: {src: "/icons/muscles-back-biceps.png", alt: "Front and back views with back, rear shoulders, biceps, forearms and hamstrings highlighted in red"}
};

// The red muscles by name, shown beside the map.
export const muscleNames: Partial<Record<string, string>> = {
	flex: "Shoulders, biceps, triceps, forearms",
	squat: "Quads, hamstrings, glutes, calves, abs, lower back",
	press: "Chest, shoulders, triceps",
	pulldown: "Back, rear shoulders, biceps, forearms, hamstrings"
};

// Backrest angle in degrees from the floor, for exercises where the bench setting matters.
export const benchAngles: Partial<Record<string, number>> = {
	"Alternating Incline Dumbbell Curl": 60
};

export const exerciseArt: Partial<Record<string, ExerciseArt>> = {
	"Seated Cable Row": {
		src: "/icons/seated-cable-row.png",
		alt: "Avatar seated with feet braced, rowing a low cable handle toward his abdomen"
	},
	"Chest-Supported Dumbbell Row": {
		src: "/icons/chest-supported-dumbbell-row.gif",
		still: "/icons/chest-supported-dumbbell-row.png",
		alt: "Avatar lying chest-down on an incline bench, rowing two dumbbells with palms facing inward and lowering them under control"
	},
	"Rear Delt Fly": {
		src: "/icons/rear-delt-fly.png",
		alt: "Avatar hinged forward at the hips, lifting dumbbells out to both sides for a rear delt fly"
	},
	"Incline Hammer Curl": {
		src: "/icons/incline-hammer-curl.png",
		alt: "Avatar reclining on an incline bench, curling a dumbbell with palms inward and thumbs up"
	},
	"Cable Biceps Curl": {
		src: "/icons/cable-biceps-curl.png",
		alt: "Avatar curling a straight bar with palms up, connected to a low cable pulley"
	},
	"Leg Curl Machine": {
		src: "/icons/leg-curl-machine.png",
		alt: "Avatar seated with thighs secured, curling a machine roller backward with his lower ankles"
	},
	"Barbell Bench Press": {
		src: "/icons/barbell-bench-press.png",
		alt: "Avatar on a flat bench lowering a barbell toward his chest with feet planted"
	},
	"Incline Dumbbell Press": {
		src: "/icons/incline-dumbbell-press.gif",
		still: "/icons/incline-dumbbell-press.png",
		alt: "Avatar pressing two dumbbells upward from his upper chest on an incline bench"
	},
	"Seated Dumbbell Shoulder Press": {
		src: "/icons/seated-dumbbell-shoulder-press.gif",
		still: "/icons/seated-dumbbell-shoulder-press.png",
		alt: "Avatar seated upright pressing two dumbbells from shoulder height overhead"
	},
	"Dumbbell Lateral Raise": {
		src: "/icons/dumbbell-lateral-raise-v4.gif",
		still: "/icons/dumbbell-lateral-raise-v4.png",
		alt: "Avatar raising dumbbells from his sides to shoulder height and lowering them with neutral wrists"
	},
	"Pectoral Fly Machine": {
		src: "/icons/pectoral-fly-machine.png",
		alt: "Avatar seated in a chest fly machine with arms open and hands on its handles"
	},
	"Push-ups": {
		src: "/icons/push-ups.png",
		alt: "Avatar lowered into a push-up with bent elbows and a straight body supported on palms and toes"
	},
	"Smith Machine Squat": {
		src: "/icons/smith-machine-squat.png",
		alt: "Avatar squatting with a bar on his upper back attached to Smith machine guide rails"
	},
	"Romanian Deadlift": {
		src: "/icons/romanian-deadlift.png",
		alt: "Avatar hinging at the hips with a barbell close to his shins and arms straight"
	},
	"Bulgarian Split Squat": {
		src: "/icons/bulgarian-split-squat.png",
		alt: "Avatar lowering into a split squat with his rear foot elevated on a bench and dumbbells at his sides"
	},
	"Seated Leg Press": {
		src: "/icons/seated-leg-press.png",
		alt: "Avatar seated in a leg press machine with both feet on the footplate in front of him"
	},
	"Standing Calf Raise": {
		src: "/icons/standing-calf-raise.png",
		alt: "Avatar raising his heels on a low step while holding dumbbells beside his thighs"
	},
	"Hanging Knee Raise": {
		src: "/icons/hanging-knee-raise.png",
		alt: "Avatar hanging from an overhead bar with straight arms and both bent knees lifted"
	},
	"Forearm Plank": {
		src: "/icons/forearm-plank.png",
		alt: "Avatar holding a straight-body plank supported on his forearms and toes"
	},
	"EZ-Bar Biceps Curl": {
		src: "/icons/ez-bar-biceps-curl.gif",
		still: "/icons/ez-bar-biceps-curl.png",
		alt: "Avatar performing a standing EZ-bar biceps curl with both arms and an underhand grip"
	},
	"Alternating Incline Dumbbell Curl": {
		src: "/icons/incline-dumbbell-curl.gif",
		still: "/icons/incline-dumbbell-curl.png",
		alt: "Avatar reclining on an incline bench, alternating palms-up dumbbell curls one arm at a time"
	},
	"Hammer Curl": {
		src: "/icons/hammer-curl.gif",
		still: "/icons/hammer-curl.png",
		alt: "Avatar alternating standing dumbbell hammer curls with palms facing inward and thumbs up"
	},
	"Wrist Curl": {
		src: "/icons/wrist-curl.png",
		alt: "Seated avatar with forearms supported on thighs, curling dumbbells with palms up"
	},
	"Reverse Wrist Curl": {
		src: "/icons/reverse-wrist-curl.png",
		alt: "Seated avatar with forearms supported on thighs, lifting dumbbells with palms down"
	},
	"Rope Triceps Pushdown": {
		src: "/icons/rope-triceps-pushdown.png",
		alt: "Avatar extending his elbows down beside his torso with a high-pulley rope attachment"
	},
	"Overhead Cable Triceps Extension": {
		src: "/icons/overhead-cable-triceps-extension.gif",
		still: "/icons/overhead-cable-triceps-extension.png",
		alt: "Avatar bending and straightening both elbows overhead with a cable rope for a triceps extension"
	},
	"Farmer's Carry": {
		src: "/icons/farmers-carry.png",
		alt: "Avatar walking upright with a heavy dumbbell hanging at each side"
	},
	"Neutral-Grip Dead Hang": {
		src: "/icons/dead-hang.png",
		alt: "Avatar hanging with straight arms, palms facing each other on parallel handles"
	},
	"Lat Pulldown": {
		src: "/icons/lat-pulldown.gif",
		still: "/icons/lat-pulldown.png",
		alt: "Avatar in a teal tank top performing a seated wide-grip lat pulldown, lowering the bar to the upper chest"
	}
};
