import { z } from 'zod';
import { ApiError, json, readJsonBody, withHandler, methodNotAllowed } from '../../_lib/http';
import { getServiceClient } from '../../_lib/server';
import type { Handler } from '../../_lib/types';

const emailSchema = z.string().trim().email('Enter a valid email address').max(200);
const passwordSchema = z.string().min(8, 'Password must be at least 8 characters').max(72);
const roleSchema = z.enum(['owner', 'staff']);

const schema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create'),
    email: emailSchema,
    password: passwordSchema,
    full_name: z.string().trim().min(1, 'Enter a name').max(120),
    role: roleSchema,
  }),
  z.object({
    action: z.literal('update'),
    user_id: z.string().uuid(),
    full_name: z.string().trim().min(1).max(120),
    role: roleSchema,
    is_active: z.boolean(),
  }),
  z.object({
    action: z.literal('reset_password'),
    user_id: z.string().uuid(),
    password: passwordSchema,
  }),
]);

export const onRequest: Handler = async (context) => {
  if (context.request.method !== 'POST') return methodNotAllowed();
  return withHandler(async () => {
    const authHeader = context.request.headers.get('authorization') ?? '';
    if (!authHeader.toLowerCase().startsWith('bearer ')) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in again.');
    }
    const token = authHeader.slice(7).trim();
    const supabase = getServiceClient(context.env);

    const { data: userData, error: userError } = await supabase.auth.getUser(token);
    if (userError || !userData?.user) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Your session has expired. Please sign in again.');
    }

    const { data: actor, error: actorError } = await supabase
      .from('profiles')
      .select('id, email, role, is_active')
      .eq('id', userData.user.id)
      .maybeSingle();
    if (actorError) throw actorError;
    if (!actor || !actor.is_active || actor.role !== 'owner') {
      throw new ApiError(403, 'FORBIDDEN', 'Only the owner can manage staff accounts.');
    }

    const body = await readJsonBody(context.request);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new ApiError(400, 'INVALID_INPUT', parsed.error.issues[0]?.message ?? 'Invalid request.');
    }
    const input = parsed.data;

    if (input.action === 'create') {
      const { data: created, error: createError } = await supabase.auth.admin.createUser({
        email: input.email.toLowerCase(),
        password: input.password,
        email_confirm: true,
        user_metadata: { full_name: input.full_name },
      });
      if (createError || !created.user) {
        const message = createError?.message ?? '';
        if (/already|registered|exists/i.test(message)) {
          throw new ApiError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
        }
        console.error('Staff create error:', message);
        throw new ApiError(400, 'STAFF_CREATE_FAILED', 'Could not create the staff account. Check the email and password.');
      }
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .update({ email: input.email.toLowerCase(), full_name: input.full_name, role: input.role, is_active: true })
        .eq('id', created.user.id)
        .select('id, email, full_name, role, is_active, created_at')
        .single();
      if (profileError) throw profileError;

      await supabase.from('audit_logs').insert({
        actor_id: actor.id,
        actor_email: actor.email,
        action: 'staff.created',
        entity_type: 'profile',
        entity_id: profile.id,
        details: { email: profile.email, role: profile.role, full_name: profile.full_name },
      });
      return json({ profile }, 201);
    }

    const { data: target, error: targetError } = await supabase
      .from('profiles')
      .select('id, email, role, is_active')
      .eq('id', input.user_id)
      .maybeSingle();
    if (targetError) throw targetError;
    if (!target) throw new ApiError(404, 'NOT_FOUND', 'Staff member not found.');

    if (input.action === 'update') {
      if (target.id === actor.id && (input.role !== 'owner' || !input.is_active)) {
        throw new ApiError(400, 'INVALID_OPERATION', 'You cannot remove your own owner access.');
      }
      if (target.role === 'owner' && target.is_active && (input.role !== 'owner' || !input.is_active)) {
        const { count, error: countError } = await supabase
          .from('profiles')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'owner')
          .eq('is_active', true)
          .neq('id', target.id);
        if (countError) throw countError;
        if (!count) throw new ApiError(400, 'INVALID_OPERATION', 'At least one active owner is required.');
      }

      const { data: profile, error: updateError } = await supabase
        .from('profiles')
        .update({ full_name: input.full_name, role: input.role, is_active: input.is_active })
        .eq('id', target.id)
        .select('id, email, full_name, role, is_active, created_at')
        .single();
      if (updateError) throw updateError;

      await supabase.from('audit_logs').insert({
        actor_id: actor.id,
        actor_email: actor.email,
        action: 'staff.updated',
        entity_type: 'profile',
        entity_id: profile.id,
        details: {
          email: profile.email,
          role_from: target.role,
          role_to: profile.role,
          active_from: target.is_active,
          active_to: profile.is_active,
        },
      });
      return json({ profile });
    }

    // reset_password
    const { error: resetError } = await supabase.auth.admin.updateUserById(target.id, {
      password: input.password,
    });
    if (resetError) {
      console.error('Password reset error:', resetError.message);
      throw new ApiError(400, 'PASSWORD_RESET_FAILED', 'Could not reset the password.');
    }
    await supabase.from('audit_logs').insert({
      actor_id: actor.id,
      actor_email: actor.email,
      action: 'staff.password_reset',
      entity_type: 'profile',
      entity_id: target.id,
      details: { email: target.email },
    });
    return json({ success: true });
  })(context);
};
