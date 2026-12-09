-- The one-way quick note is replaced by the live chat (0017, 0018), which stores nothing. Notes already sent are gone.
drop function public.send_note(text, text);
drop table public.coach_notes;
