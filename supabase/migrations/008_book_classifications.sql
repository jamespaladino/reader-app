-- What each book can develop in a reader, for the Suggestions page: one row per Open Library work, shared by every
-- account so a book is classified only once. Signed-in users can read rows and add missing ones. Nobody can change or
-- delete a row from the app; to revise one, edit it in the Supabase dashboard.
create table public.book_classifications (
  work_id text primary key check (work_id ~ '^OL[0-9]+W$'),
  artist smallint not null check (artist between 0 and 100 and artist % 5 = 0),
  warrior smallint not null check (warrior between 0 and 100 and warrior % 5 = 0),
  philosopher smallint not null check (philosopher between 0 and 100 and philosopher % 5 = 0),
  benefits text[] not null check (cardinality(benefits) between 3 and 6 and array_position(benefits, null) is null
    and '' <> all (benefits) and length(array_to_string(benefits, '')) <= 360),
  rationale text not null check (length(rationale) between 1 and 600),
  model text not null check (length(model) between 1 and 100),
  created_at timestamptz not null default now(),
  check (artist + warrior + philosopher = 100)
);
alter table public.book_classifications enable row level security;
create policy "Read classifications" on public.book_classifications for select to authenticated using (true);
create policy "Add classifications" on public.book_classifications for insert to authenticated with check (true);
revoke all on public.book_classifications from anon, authenticated;
grant select, insert on public.book_classifications to authenticated;
