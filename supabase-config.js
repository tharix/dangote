/*
 * Runtime configuration. The browser-visible key is public; database access
 * must remain protected by the Row Level Security policies in supabase/schema.sql.
 *
 * Cloud accounts are currently DISABLED (blank values select the tested
 * offline-only mode). As of 2026-12-10 the previously configured project
 * host no longer resolves in DNS (NXDOMAIN), so keeping its values only
 * produced broken sign-in attempts. To reactivate: restore or create a
 * Supabase project, apply supabase/schema.sql (verify RLS on a test
 * project first), then paste that project's URL and public anon key here.
 * Never place a service-role key in this file.
 */
window.DANGOTE_SUPABASE_CONFIG = Object.freeze({
  url: '',
  anonKey: ''
});
