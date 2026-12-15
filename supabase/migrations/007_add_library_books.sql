-- Adds many books in one request, for the import. Each item is {"metadata": …, "reading": …}, as add_library_book
-- takes them. Returns one result per item, in order: the added entry, or {"error": message} for an item that
-- couldn't be added (such as a book already in the library). One failure doesn't stop the rest.
create function public.add_library_books(items jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare item jsonb; results jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(items) <> 'array' then raise exception 'Expected a list of books'; end if;
  for item in select value from jsonb_array_elements(items) loop
    begin
      results := results || jsonb_build_array(public.add_library_book(item->'metadata', item->'reading'));
    exception when others then
      results := results || jsonb_build_array(jsonb_build_object('error', sqlerrm));
    end;
  end loop;
  return results;
end;
$$;
revoke execute on function public.add_library_books(jsonb) from public;
grant execute on function public.add_library_books(jsonb) to authenticated;
