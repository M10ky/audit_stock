import { NextResponse } from 'next/server'
import { createAdminClient, requireManUsers } from '@/lib/supabase/server'
import { getAuthRedirectUrl } from '@/lib/site'

/**
 * Réinitialisation du mot de passe (admin).
 *
 * Mirrors js/settings.js resetUserPassword() : envoie un e-mail de
 * réinitialisation à l'utilisateur (authentification sécurisée par lien de
 * récupération — jamais d'écriture directe d'un mot de passe provisoire).
 * `redirectTo` cible l'origine publique de l'application (NEXT_PUBLIC_SITE_URL)
 * et jamais l'origine du navigateur admin.
 */
export async function POST(request) {
  // Garde serveur : session authentifiée + rôle Admin (canManUsers) — évite
  // que n'importe quel utilisateur authentifié déclenche des e-mails de reset.
  const guard = await requireManUsers()
  if (guard.error) return guard.error

  const body = await request.json().catch(() => null)
  const email = body?.email
  if (!email || typeof email !== 'string' || !email.includes('@')) {
    return NextResponse.json({ error: 'Email invalide' }, { status: 400 })
  }

  const redirectTo = getAuthRedirectUrl()
  if (!redirectTo) {
    return NextResponse.json({ error: 'NEXT_PUBLIC_SITE_URL manquant' }, { status: 500 })
  }

  const supabase = createAdminClient()
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}