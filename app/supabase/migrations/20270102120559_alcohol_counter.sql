-- Days without alcohol: the first alcohol-free day, and the days with a drink.
-- Both may be null, because restore_backup writes null for a column an older backup lacks.
alter table public.profiles add column alcohol_free_since date;
alter table public.daily_checks add column alcohol boolean;
