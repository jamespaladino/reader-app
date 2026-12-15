-- Where a book's filled-in metadata came from, such as {"description": "googlebooks", "cover_url": "openlibrary"},
-- and when Google Books was last asked (googlebooks_checked_at). See src/google-books.ts.
alter table public.books add column metadata_sources jsonb not null default '{}';

-- add_library_book names its columns, so it is replaced to save the new one. Otherwise unchanged from 001_library.sql.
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
  values (metadata_id,reading->>'status',(reading->>'rating')::smallint,coalesce(reading->>'notes',''),
    (reading->>'started_at')::date,(reading->>'finished_at')::date,(reading->>'finished_year')::integer)
  returning id into entry_id;
  return (
    select to_jsonb(r) || jsonb_build_object('book', to_jsonb(b))
    from public.user_books r join public.books b on b.id = r.book_id
    where r.id = entry_id
  );
end;
$$;
