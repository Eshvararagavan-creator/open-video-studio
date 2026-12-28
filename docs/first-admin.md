# First administrator setup

1. Sign up through the app using the email address you control.
2. Confirm the email and sign in once so the profile row is created by the Auth trigger.
3. In Supabase Dashboard → SQL Editor, run the following statement, replacing the address with your own verified account email:

```sql
update public.profiles
set role = 'super_admin', updated_at = now()
where lower(email) = lower('YOUR_VERIFIED_EMAIL');
```

4. Sign out and sign back in, then open `/admin`.

Never put a password, Supabase secret key, service-role key, or provider API key in this file or in GitHub. Admin authorization is based on the database profile role, not editable user metadata.
