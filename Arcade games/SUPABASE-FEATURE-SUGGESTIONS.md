# Feature and game suggestions

Suggestions are stored in `public.arcade_feature_suggestions`. There is no email provider or Edge Function: anyone can submit a suggestion, but only signed-in Supabase accounts for `ibaiminayalemonds@gmail.com` or `mina2740@students.mrhschools.net` can read them. Supabase Row Level Security enforces the read restriction; the Dev button is only shown in the page for a matching confirmed account.

## Set up the suggestions table and permissions

Run [`supabase/feature-suggestions.sql`](./supabase/feature-suggestions.sql) in the Supabase SQL Editor. It creates or updates the table, allows public submissions, and grants suggestion reading only to confirmed Supabase Auth users for the two listed email accounts. A restrictive database policy enforces that check even if another permissive read policy is added later. Running the script again is safe.

## Sign in as a developer

1. Make sure the desired email address has a confirmed user account in this Supabase project's Auth users.
2. Open the arcade through its published HTTPS address, choose **Login**, and sign in with that account.
3. After successful sign-in with a confirmed, authorized email, **Dev suggestions** appears in the arcade header. It lists every saved feature and new-game suggestion newest-first and has a refresh button.

There is no notification email. Suggestions will be available in the dashboard the next time you sign in.
