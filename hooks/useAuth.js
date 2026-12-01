'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useAuthStore } from '@/store/authStore'
import { useDataStore } from '@/store/dataStore'
import { useActifsStore } from '@/store/actifsStore'
import { getPermissions } from '@/lib/permissions'

/**
 * Hook principal d'authentification.
 * Initialise la session, charge le profil, écoute onAuthStateChange.
 * À monter une seule fois dans AppLayout.
 */
export function useAuth() {
  const router   = useRouter()
  const supabase = createClient()

  const {
    user, profile, rolePermissions, setUser, setRolePermissions,
    loadProfile, setLoading, reset,
  } = useAuthStore()

  const { resetData } = useDataStore()
  const resetActifs = useActifsStore((s) => s.resetActifs)

  useEffect(() => {
    let mounted = true

    const loadRolePermissions = async () => {
      const res = await fetch('/api/role-permissions', { cache: 'no-store' })
      const data = await res.json().catch(() => ({}))
      if (mounted) setRolePermissions(res.ok && data?.permissions ? data.permissions : {})
    }

    const loadAuthenticatedProfile = async () => {
      const { data: { user: authUser }, error: authError } = await supabase.auth.getUser()
      if (authError || !authUser || !mounted) return false

      setUser(authUser)
      await loadRolePermissions()
      const { error } = await loadProfile(supabase, authUser.id)
      if (!error) return true

      await supabase.auth.signOut()
      reset()
      resetData()
      resetActifs()
      router.push('/login')
      return false
    }

    // Récupération de la session initiale
    const init = async () => {
      setLoading(true)
      await loadAuthenticatedProfile()
      if (mounted) setLoading(false)
    }

    init()

    // Écoute des changements d'état auth
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event) => {
      if (!mounted) return
      if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        await loadAuthenticatedProfile()
      }
      if (event === 'SIGNED_OUT') {
        reset()
        resetData()
        resetActifs()
        router.push('/login')
      }
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const logout = async () => {
    await supabase.auth.signOut()
    // onAuthStateChange SIGNED_OUT gère le reste
  }

  const permissions = getPermissions(profile, rolePermissions)

  return {
    user,
    profile,
    permissions,
    logout,
    supabase,
    isLoaded: !useAuthStore.getState().loading,
  }
}