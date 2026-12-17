#!/usr/bin/env node
/**
 * Create or promote the hub owner account for Node Gaming Hub.
 *
 * Uses the Supabase service-role key, so run it only from a trusted machine or CI
 * secret store — never in a browser or public build.
 *
 * Usage:
 *   SUPABASE_URL=https://xxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=... \
 *     npm run seed:owner -- --email owner@example.com --password 'StrongPass123!' --name 'Hub Owner'
 *
 * Inputs (flags take precedence over environment variables):
 *   --email     / OWNER_EMAIL     (required) Owner sign-in email
 *   --password  / OWNER_PASSWORD  (required for a new account, optional for existing)
 *   --name      / OWNER_NAME      (optional, defaults to "Hub Owner")
 */

import { createClient } from '@supabase/supabase-js';

const OWNER_ROLE = 'owner';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      args[key] = next;
      i += 1;
    } else {
      args[key] = 'true';
    }
  }
  return args;
}

function fail(message) {
  console.error(`\n[seed-owner] ${message}\n`);
  process.exit(1);
}

function normaliseEmail(value) {
  return String(value ?? '').trim().toLowerCase();
}

async function findUserByEmail(supabase, email) {
  const perPage = 1000;
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`Could not list auth users: ${error.message}`);
    const users = data?.users ?? [];
    const match = users.find((user) => normaliseEmail(user.email) === email);
    if (match) return match;
    if (users.length < perPage) return null;
  }
  return null;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const email = normaliseEmail(args.email ?? process.env.OWNER_EMAIL);
  const password = args.password ?? process.env.OWNER_PASSWORD ?? '';
  const fullName = String(args.name ?? process.env.OWNER_NAME ?? 'Hub Owner').trim() || 'Hub Owner';

  if (!supabaseUrl) fail('SUPABASE_URL is required.');
  if (!serviceRoleKey) fail('SUPABASE_SERVICE_ROLE_KEY is required (keep it secret, server-side only).');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fail('Provide a valid owner email with --email / OWNER_EMAIL.');
  }
  if (password && password.length < 8) {
    fail('OWNER_PASSWORD / --password must be at least 8 characters.');
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  let user = null;
  if (password) {
    const { data: created, error: createError } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (!createError && created?.user) {
      user = created.user;
      console.log(`[seed-owner] Created auth user ${email} (${user.id}).`);
    } else {
      const existing = await findUserByEmail(supabase, email);
      if (!existing) {
        fail(
          `Could not create or find owner account: ${createError?.message ?? 'unknown error'}. ` +
            'Check the password strength and SUPABASE_URL / service-role key permissions.',
        );
      }
      user = existing;
      const { error: updateError } = await supabase.auth.admin.updateUserById(user.id, {
        password,
        email_confirm: true,
        user_metadata: { ...(user.user_metadata ?? {}), full_name: fullName },
      });
      if (updateError) fail(`Could not update existing auth user: ${updateError.message}`);
      console.log(`[seed-owner] Updated password for existing auth user ${email} (${user.id}).`);
    }
  } else {
    user = await findUserByEmail(supabase, email);
    if (!user) {
      fail('OWNER_PASSWORD / --password is required to create a new owner account (minimum 8 characters).');
    }
    console.log(`[seed-owner] Found existing auth user ${email} (${user.id}); password left unchanged.`);
  }

  // The on_auth_user_created trigger creates a staff profile; promote it to owner
  // (or create it via upsert if this project was provisioned without the trigger).
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .upsert(
      {
        id: user.id,
        email,
        full_name: fullName,
        role: OWNER_ROLE,
        is_active: true,
      },
      { onConflict: 'id' },
    )
    .select('id, email, full_name, role, is_active')
    .single();

  if (profileError) fail(`Could not set owner profile: ${profileError.message}`);

  if (profile.role !== OWNER_ROLE || !profile.is_active) {
    fail('Profile update did not result in an active owner account.');
  }

  console.log(`[seed-owner] Owner ready: ${profile.email} (${profile.full_name}), role=${profile.role}.`);
  console.log('[seed-owner] Sign in at /admin/login. Create staff accounts from Admin → Staff.');
}

main().catch((error) => {
  console.error('\n[seed-owner] Unexpected error:', error instanceof Error ? error.message : error);
  process.exit(1);
});
