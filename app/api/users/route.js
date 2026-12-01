import { NextResponse } from 'next/server'
import { createAdminClient, requireManUsers } from '@/lib/supabase/server'
import { ROLES } from '@/lib/permissions'
import { getAuthRedirectUrl } from '@/lib/site'

const ROLES_DISPONIBLES = Object.values(ROLES)
const DEPARTEMENTS = ['IT', 'Finance', 'both']

export async function POST(request) {
  const guard = await requireManUsers()
  if (guard.error) return guard.error

  const body = await request.json().catch(() => null)
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const role = body?.role
  const dept = body?.dept
  const isActive = body?.is_active !== false

  if (name.length < 2) {
    return NextResponse.json({ error: 'Le nom doit contenir au moins 2 caractères' }, { status: 400 })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Adresse email invalide' }, { status: 400 })
  }
  if (!ROLES_DISPONIBLES.includes(role)) {
    return NextResponse.json({ error: 'Rôle invalide' }, { status: 400 })
  }
  if (!DEPARTEMENTS.includes(dept)) {
    return NextResponse.json({ error: 'Département invalide' }, { status: 400 })
  }

  const redirectTo = getAuthRedirectUrl()
  if (!redirectTo) {
    return NextResponse.json({ error: 'NEXT_PUBLIC_SITE_URL manquant' }, { status: 500 })
  }

  const supabase = createAdminClient()

  const { data: existing } = await supabase
    .from('profiles')
    .select('id')
    .eq('email', email)
    .maybeSingle()
  if (existing) {
    return NextResponse.json({ error: 'Un compte existe déjà avec cette adresse email' }, { status: 409 })
  }

  const { data: invited, error: inviteErr } = await supabase.auth.admin.inviteUserByEmail(email, {
    data: { name },
    redirectTo,
  })
  if (inviteErr) {
    const dejaEnregistre = /already registered|already exists|utilisateur existe|user already/i.test(inviteErr.message || '')
    return NextResponse.json({
      error: dejaEnregistre ? 'Un compte existe déjà avec cette adresse email' : inviteErr.message,
    }, { status: dejaEnregistre ? 409 : 500 })
  }

  if (!invited?.user?.id) {
    return NextResponse.json({ error: 'Invitation créée, mais identifiant utilisateur introuvable' }, { status: 500 })
  }

  const profile = {
    id: invited.user.id,
    name,
    email,
    role,
    dept,
    is_active: isActive,
  }
  const { error: profileErr } = await supabase.from('profiles').insert(profile)
  if (profileErr) {
    await supabase.auth.admin.deleteUser(invited.user.id)
    return NextResponse.json({ error: profileErr.message }, { status: 500 })
  }

  return NextResponse.json({ ok: true, user: profile }, { status: 201 })
}
