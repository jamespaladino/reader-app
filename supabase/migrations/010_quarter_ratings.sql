-- Ratings in quarter stars, from 0.25 to 5. Whole ratings already saved stay as they are, and earlier versions of
-- Holster keep working.
alter table public.user_books drop constraint user_books_rating_check;
alter table public.user_books alter column rating type numeric(3,2);
alter table public.user_books add constraint user_books_rating_check check (rating between 0.25 and 5 and rating * 4 = trunc(rating * 4));

-- add_library_book casts the rating, so it is replaced. Otherwise unchanged from 006_metadata_sources.sql.
create or replace function public.add_library_book(metadata jsonb, reading jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare metadata_id uuid; entry_id uuid; owner uuid := auth.uid();
begin
  if owner is null then raise exception 'Sign in to add books'; end if;
  perform pg_advisory_xact_lock(hashtextextended(owner::text, 0));
  if exists (
    select 1 from public.books b where b.owner_id = owner and (
      (b.external_source = metadata->>'external_source' and b.external_id = metadata->>'external_id')
      or (b.isbn is not null and regexp_replace(b.isbn,'[^0-9Xx]','','g') = regexp_replace(metadata->>'isbn','[^0-9Xx]','','g'))
      or (lower(regexp_replace(b.title,'[^[:alnum:]]','','g')) = lower(regexp_replace(metadata->>'title','[^[:alnum:]]','','g'))
          and (cardinality(b.authors) = 0 or jsonb_array_length(metadata->'authors') = 0
            or lower(regexp_replace(b.authors[1],'[^[:alnum:]]','','g')) = lower(regexp_replace(metadata->'authors'->>0,'[^[:alnum:]]','','g'))))
    )
  ) then raise exception 'This book is already in your library'; end if;
  insert into public.books(external_source,external_id,title,subtitle,authors,description,cover_url,publication_year,isbn,page_count,genres,subjects,metadata_sources)
  select x.external_source,x.external_id,x.title,x.subtitle,x.authors,x.description,x.cover_url,x.publication_year,x.isbn,x.page_count,x.genres,x.subjects,
    coalesce(metadata->'metadata_sources', '{}'::jsonb)
  from jsonb_populate_record(null::public.books, metadata) x returning id into metadata_id;
  insert into public.user_books(book_id,status,rating,notes,started_at,finished_at,finished_year)
  values (metadata_id,reading->>'status',(reading->>'rating')::numeric,coalesce(reading->>'notes',''),
    (reading->>'started_at')::date,(reading->>'finished_at')::date,(reading->>'finished_year')::integer)
  returning id into entry_id;
  return (
    select to_jsonb(r) || jsonb_build_object('book', to_jsonb(b))
    from public.user_books r join public.books b on b.id = r.book_id
    where r.id = entry_id
  );
end;
$$;
