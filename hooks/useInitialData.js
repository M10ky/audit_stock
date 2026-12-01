'use client'
import { useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useAuthStore } from '@/store/authStore'
import { canSeeIT, canSeeFin, canManUsers } from '@/lib/permissions'
import { useDataStore } from '@/store/dataStore'
import { useActifsStore } from '@/store/actifsStore'
import { usePretsStore } from '@/store/pretsStore'

/**
 * Charge toutes les données initiales une fois le profil disponible.
 * À monter dans AppLayout.
 */
export function useInitialData() {
  const supabase = createClient()
  const profile  = useAuthStore(s => s.profile)
  const rolePermissions = useAuthStore(s => s.rolePermissions)
  const done     = useRef(false)

  const loadProduits           = useDataStore(s => s.loadProduits)
  const loadMouvements         = useDataStore(s => s.loadMouvements)
  const loadDemandes           = useDataStore(s => s.loadDemandes)
  const loadParams             = useDataStore(s => s.loadParams)
  const loadMouvementsEntrees  = useDataStore(s => s.loadMouvementsEntrees)
  const loadAllProfiles        = useAuthStore(s => s.loadAllProfiles)
  const loadActifs             = useActifsStore(s => s.loadActifs)
  const loadPrets               = usePretsStore(s => s.loadPrets)

  useEffect(() => {
    if (!profile || done.current) return
    done.current = true

    const seeIT = canSeeIT(profile, rolePermissions)
    const seeFin = canSeeFin(profile, rolePermissions)
    const dept = seeIT && seeFin ? 'both' : seeIT ? 'IT' : seeFin ? 'Finance' : null

    Promise.all([
      loadProduits(supabase, dept),
      loadMouvements(supabase, dept),
      loadDemandes(supabase, dept),
      loadParams(supabase),
      loadMouvementsEntrees(supabase),
      loadActifs(supabase),
      loadPrets(supabase),
      canManUsers(profile, rolePermissions) ? loadAllProfiles(supabase) : Promise.resolve(),
    ])
  }, [profile?.id]) // eslint-disable-line react-hooks/exhaustive-deps
}