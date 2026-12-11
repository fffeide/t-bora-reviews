-- Remove the unused legacy-shaped overload. Replacements must use the actor-bound
-- RPC that verifies the caller's membership and role inside the transaction.
drop function if exists public.replace_cartel(text,text,text,text,text,text,text,text,text);