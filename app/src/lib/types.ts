// Shared types. Rows mirror supabase/migrations; the rest is the shape version 1's logic works on.

export type Iso = string; // YYYY-MM-DD, a calendar day in the user's time zone
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 is Sunday
export type DayName = 'sunday' | 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday';
export type Effort = 'easy' | 'moderate';
export type ActivityColor = 'amber' | 'mint' | 'blue' | 'lavender';

// ---- Database rows (always complete: every column present, null where empty) ----
type Owned = { user_id: string };
export type ProfileRow = Owned & { timezone: string; timezone_label: string; alcohol_free_since: Iso | null };
export type NutritionRow = Owned & { plates: Plate[]; food_groups: FoodGroup[]; nutrition: NutritionGroup[] };
export type HolidayRow = Owned & { date: Iso; name: string };
export type MaidDayRow = Owned & { date: Iso };
export type PlaceRow = Owned & { id: string; slug: string; name: string };
export type SectionRow = Owned & { id: string; slug: string; title: string; position: number };
export type ActivityRow = Owned & {
	id: string; section_id: string; place_id: string | null; slug: string; title: string;
	start_time: string; end_time: string; // HH:MM or HH:MM:SS
	days: number[]; icon: string; color: ActivityColor; note: string | null; time_label: string | null;
	optional: boolean; show_end: boolean; training: boolean; class_days_only: boolean; now_only: boolean; position: number;
};
export type ActivityClosureRow = Owned & { activity_id: string; date: Iso };
export type BookRow = Owned & { id: string; title: string; file_path: string; audio: AudioCd[] };
export type ClassRow = Owned & {
	id: string; activity_id: string; book_id: string | null; name: string; room: string | null; days: number[];
	start_date: Iso; final_exam_date: Iso | null; position: number;
};
export type ClassLessonRow = Owned & { id: string; class_id: string; date: Iso; title: string };
export type StudentRow = Owned & { id: string; class_id: string; name: string; position: number };
export type AssignmentRow = Owned & { id: string; class_id: string; title: string; date: Iso | null; position: number };
export type MarkRow = Owned & { assignment_id: string; student_id: string; mark: string };
export type ExerciseRow = Owned & { id: string; name: string };
export type WorkoutPlanRow = Owned & { id: string; activity_id: string; title: string; start_date: Iso | null; end_date: Iso | null; notes: string[] };
export type PlanWorkoutRow = Owned & {
	id: string; plan_id: string; weekday: number; name: string; icon: string | null; warmup: string | null;
	duration: string | null; priority: string | null; optional: boolean;
};
export type PlanExerciseRow = Owned & {
	id: string; workout_id: string; exercise_id: string; position: number; load: string | null; change: string | null;
	sets: string | null; rest: string | null; transition: string | null; tip: string | null;
};
export type WorkoutSessionRow = Owned & { id: string; date: Iso; note: string | null };
export type ExerciseLogRow = Owned & { id: string; session_id: string; exercise_id: string; load: string | null; reps: string | null; effort: Effort | null; note: string | null };
export type LoadTargetRow = Owned & { date: Iso; exercise_id: string; load: string };
export type DailyCheckRow = Owned & { date: Iso; weight_kg: number | null; food: boolean; screens: boolean; alcohol: boolean | null };
export type ActivityCompletionRow = Owned & { activity_id: string; date: Iso };

export interface Tables {
	profiles: ProfileRow[]; nutrition_content: NutritionRow[]; holidays: HolidayRow[]; maid_days: MaidDayRow[];
	places: PlaceRow[]; sections: SectionRow[]; activities: ActivityRow[]; activity_closures: ActivityClosureRow[];
	books: BookRow[]; classes: ClassRow[]; class_lessons: ClassLessonRow[]; students: StudentRow[];
	assignments: AssignmentRow[]; marks: MarkRow[]; exercises: ExerciseRow[]; workout_plans: WorkoutPlanRow[];
	plan_workouts: PlanWorkoutRow[]; plan_exercises: PlanExerciseRow[]; workout_sessions: WorkoutSessionRow[];
	exercise_logs: ExerciseLogRow[]; load_targets: LoadTargetRow[]; daily_checks: DailyCheckRow[];
	activity_completions: ActivityCompletionRow[];
}
export type TableName = keyof Tables;

// Parents before children: insert in this order, delete in reverse.
export const primaryKeys: { [T in TableName]: (keyof Tables[T][number] & string)[] } = {
	profiles: ['user_id'], nutrition_content: ['user_id'], holidays: ['user_id', 'date'], maid_days: ['user_id', 'date'],
	places: ['id'], sections: ['id'], activities: ['id'], activity_closures: ['activity_id', 'date'], books: ['id'],
	classes: ['id'], class_lessons: ['id'], students: ['id'], assignments: ['id'], marks: ['assignment_id', 'student_id'],
	exercises: ['id'], workout_plans: ['id'], plan_workouts: ['id'], plan_exercises: ['id'], workout_sessions: ['id'],
	exercise_logs: ['id'], load_targets: ['user_id', 'date', 'exercise_id'], daily_checks: ['user_id', 'date'],
	activity_completions: ['activity_id', 'date']
};
export const tableNames = Object.keys(primaryKeys) as TableName[];

// One queued change. Rows may leave out user_id: the store fills it in. Deletes need only the primary key.
export type Op = { [T in TableName]:
	| { table: T; kind: 'upsert'; rows: Omit<Tables[T][number], 'user_id'>[] }
	| { table: T; kind: 'delete'; rows: Partial<Tables[T][number]>[] }
}[TableName];

// ---- Domain shape (what version 1 calls the normalized routine) ----
export interface PlatePart { name: string; amount: string; grams: number; color: 'veg' | 'grain' | 'protein' | 'fat'; swaps?: string }
export interface Plate { title: string; total?: string; parts: PlatePart[] }
export interface Food { name: string; amount?: string; kcal?: string; protein?: string; note?: string }
export interface FoodGroup { id: string; title: string; note?: string; items: Food[] }
export interface NutritionGroup { title: string; items: string[] }
export interface AudioTrack { file: string; page?: string }
export interface AudioCd { title: string; tracks: AudioTrack[] }

export interface Exercise { name: string; load?: string; change?: string; sets?: string; rest?: string; transition?: string; tip?: string }
export interface Workout {
	muscleGroup: string; icon?: string; warmup?: string; duration?: string; priority?: string; optional?: boolean; exercises: Exercise[];
}
export type Workouts = Partial<Record<DayName, Workout>>;
export interface WorkoutPlan { id: string; title: string; startDate: Iso; endDate?: Iso; notes?: string[]; workouts: Workouts }
export interface Assignment { id: string; title: string; date?: Iso; marks: Record<string, string> } // marks by student id
export interface Student { id: string; name: string }
export interface Course {
	id: string; name: string; room?: string; days: number[]; startDate: Iso; finalExamDate?: Iso;
	lessons: { id: string; date: Iso; title: string }[];
	students: Student[]; assignments: Assignment[]; book?: { id: string; title: string; file: string; audio: AudioCd[] };
}
export interface Activity {
	uuid: string; // row id
	id: string; // slug, such as "activity-gym"
	title: string; sectionTitle: string;
	start: number; end: number; // minutes from midnight; end is over 1440 when it runs into the next day
	days: number[]; icon: string; color: ActivityColor; note?: string; timeLabel?: string;
	optional: boolean; showEnd: boolean; training: boolean; classDaysOnly: boolean; nowOnly: boolean;
	place?: { id: string; name: string }; closedDates: Iso[];
	workouts?: Workouts; // the undated reference routine; present only on gym activities
	workoutPlans?: WorkoutPlan[]; // sorted, never overlapping, endDate filled in when a later plan starts
	classes?: Course[]; // present on teaching activities
}
export interface Section { uuid: string; id: string; title: string; items: Activity[] }
export interface Routine {
	timezone: string; timezoneLabel: string; alcoholFreeSince?: Iso; maidDays: Iso[]; holidays: { date: Iso; name: string }[];
	plates: Plate[]; foodGroups: FoodGroup[]; nutrition: NutritionGroup[]; sections: Section[];
}

// The log keeps version 1's shape, keyed by date and then by exercise name or activity slug.
export interface ExerciseEntry { load?: string; reps?: string; effort?: Effort; note?: string }
export interface DayLog {
	note?: string; exercises?: Record<string, ExerciseEntry>; training?: Record<string, true>;
	daily?: { food?: boolean; screens?: boolean; weight?: number; alcohol?: boolean }; // alcohol: had a drink
}
export type Log = Record<Iso, DayLog>;
export type Targets = Record<Iso, Record<string, string>>;
