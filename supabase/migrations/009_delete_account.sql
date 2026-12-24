-- Lets a signed-in reader delete their own account, from Settings. Every table's rows go with the account, and so do its
-- sign-ins and connected apps. Photo files don't, so the app removes those first (src/delete-account.ts).
-- Without `confirmed` it only checks that the account can be deleted, so nothing is removed before that's known.
create function public.delete_account(confirmed boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := auth.uid();
begin
  if reader is null then raise exception 'Sign in to delete your account.'; end if;
  -- Tokens held by connected apps, such as Claude, carry a client_id. They act for the reader but must never do this.
  if auth.jwt() ->> 'client_id' is not null then raise exception 'Connected apps can’t delete an account.'; end if;
  if confirmed then delete from auth.users where id = reader; end if;
end;
$$;
revoke execute on function public.delete_account(boolean) from public, anon;
grant execute on function public.delete_account(boolean) to authenticated;
