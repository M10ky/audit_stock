import { NextResponse } from 'next/server'
import { createAdminClient, createClient, requireManUsers } from '@/lib/supabase/server'
import { rolePermissionsFromRows, sanitizeRolePermissions } from '@/lib/permissions'

export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
  }

  const { data, error } = await supabase
    .from('role_permissions')
    .select('role, permissions')
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ permissions: rolePermissionsFromRows(data) })
}

export async function POST(request) {
  const guard = await requireManUsers()
  if (guard.error) return guard.error

  const body = await request.json().catch(() => null)
  if (!body?.permissions || typeof body.permissions !== 'object') {
    return NextResponse.json({ error: 'Payload invalide' }, { status: 400 })
  }

  const permissions = sanitizeRolePermissions(body.permissions)
  const rows = Object.entries(permissions).map(([role, flags]) => ({
    role,
    permissions: flags,
    updated_by: guard.profile?.id || null,
    updated_at: new Date().toISOString(),
  }))

  const admin = createAdminClient()
  const { error } = await admin
    .from('role_permissions')
    .upsert(rows, { onConflict: 'role' })
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ ok: true, permissions })
}
