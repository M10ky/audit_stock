'use client'
import { useEffect, useState } from 'react'
import {
  IconUsers, IconShieldCheck, IconDownload, IconTrash,
  IconMail, IconUserPlus, IconCheck, IconPencil, IconDeviceFloppy,
  IconX, IconAlertTriangle,
} from '@tabler/icons-react'
import { useAuthStore } from '@/store/authStore'
import { useUiStore } from '@/store/uiStore'
import { useInlineFilter } from '@/hooks/useInlineFilter'
import { createClient } from '@/lib/supabase/client'
import { fmtDT } from '@/lib/helpers'
import { exportToCSV, todayFileDate } from '@/lib/csv'
import {
  PERMISSION_GROUPS, PERMISSION_KEYS, ROLES,
  findDuplicateRole, getAllRolePermissions, getPermissions, getRolePermissions,
} from '@/lib/permissions'
import Button from '@/components/ui/Button'
import KpiCard from '@/components/ui/KpiCard'
import Modal from '@/components/ui/Modal'
import InlineSearchBar from '@/components/search/InlineSearchBar'

// Rôles référencés par les KPI, les filtres, les selects et la matrice RBAC.
const ROLE_DEFS = [
  { role: 'Administrateur',      dept: 'both',    label: 'Admin',         color: '#6d28d9', description: 'Accès complet, gestion des comptes et paramètres.' },
  { role: 'Support IT',          dept: 'IT',      label: 'Support IT',    color: '#3730a3', description: 'Gestion du stock et des demandes IT.' },
  { role: 'Responsable Finance', dept: 'Finance', label: 'Resp. Finance', color: '#065f46', description: 'Gestion du stock et des demandes Finance.' },
  { role: 'Utilisateur IT',      dept: 'IT',      label: 'Util. IT',      color: '#1e40af', description: 'Demandes IT et consultation du stock.' },
  { role: 'Utilisateur Finance', dept: 'Finance', label: 'Util. Finance', color: '#064e3b', description: 'Demandes Finance et consultation du stock.' },
  { role: 'Lecteur',             dept: 'both',    label: 'Lecteur',       color: '#7c3aed', description: 'Consultation sans modification.' },
]

const ROLES_OPTIONS = ROLE_DEFS.map(r => r.role)
const DEPT_OPTIONS = [
  { value: 'IT', label: 'IT' },
  { value: 'Finance', label: 'Finance' },
  { value: 'both', label: 'IT + Finance' },
]

export default function UtilisateursTable() {
  const supabase = createClient()
  const user             = useAuthStore(s => s.user)
  const profile          = useAuthStore(s => s.profile)
  const allProfiles       = useAuthStore(s => s.allProfiles)
  const loadAllProfiles   = useAuthStore(s => s.loadAllProfiles)
  const toggleUserActive  = useAuthStore(s => s.toggleUserActive)
  const updateUserRole    = useAuthStore(s => s.updateUserRole)
  const rolePermissions   = useAuthStore(s => s.rolePermissions)
  const setRolePermissions = useAuthStore(s => s.setRolePermissions)
  const { showToast, openConfirm, withSubmitLock } = useUiStore()

  // Ligne en cours de mutation : feedback loading par ligne + anti-double-clic
  // (les <Button loading> de la ligne sont désactivés pendant le fetch)
  const [busyRowId, setBusyRowId] = useState(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [selectedRole, setSelectedRole] = useState(ROLE_DEFS[0].role)
  const [permEdit, setPermEdit] = useState(false)
  const [permDraft, setPermDraft] = useState(null)
  const [savingPerms, setSavingPerms] = useState(false)
  const [form, setForm] = useState({
    name: '', email: '', role: ROLES_OPTIONS[1], dept: 'IT', is_active: true,
  })

  useEffect(() => {
    // Toast d'erreur si le chargement échoue (RLS / réseau) — sinon la liste
    // reste silencieusement vide et on croit à un bug de filtre.
    loadAllProfiles(supabase).then(({ error }) => {
      if (error) showToast('Erreur chargement des profils : ' + error.message, 'error')
    })
  }, []) // eslint-disable-line

  // Mirrors js/settings.js renderUtilisateurs() : recherche inline (query, rôle,
  // statut) sur la même liste de profils — clé 'utilisateur' de useInlineFilter.
  const { filterState, setFilterState, applyFilters } = useInlineFilter('users')
  const filtered = applyFilters(allProfiles, 'utilisateur')

  // ── KPIs (miroir js/settings.js renderUtilisateurs) ──────────
  // Total (avec répartition actifs/inactifs), Actifs, Inactifs, puis un KPI par
  // rôle peuplé — raccourcis « Resp. » / « Util. » comme dans le Vanilla.
  const total    = allProfiles.length
  const actifs   = allProfiles.filter(u => u.is_active).length
  const inactifs = total - actifs
  const kpis = [
    { lbl: 'Total comptes', val: total,    s: `${actifs} actif(s) · ${inactifs} inactif(s)`, c: '#4f46e5' },
    { lbl: 'Actifs',        val: actifs,   s: 'comptes actifs',     c: '#10b981' },
    { lbl: 'Inactifs',      val: inactifs, s: 'comptes désactivés', c: '#94a3b8' },
    ...ROLE_DEFS
      .map(r => ({ r, n: allProfiles.filter(u => u.role === r.role).length }))
      .filter(({ n }) => n > 0)
      .map(({ r, n }) => ({ lbl: r.label, val: n, s: 'utilisateur(s)', c: r.color })),
  ].slice(0, 8)

  const canManageUsers = getPermissions(profile, rolePermissions).canManUsers

  // Auto-protection : on ne permet jamais à un admin de modifier son propre
  // rôle/département/statut depuis ce tableau — un mauvais clic sur sa
  // propre ligne pourrait le verrouiller hors de la page qui permet de
  // se corriger. La seule voie de sortie reste Supabase directement.
  const handleRoleChange = async (p, newRole) => {
    if (newRole === p.role) return
    // Mirrors js/settings.js changeUserRole() : confirmation avant tout
    // changement de rôle — en cas d'annulation, le sélecteur contrôlé ne bouge
    // pas (on ne met à jour le store qu'après confirmation).
    openConfirm({
      title: `Changer le rôle de « ${p.name} » ?`,
      message: `${p.role} → ${newRole}. Ce changement prend effet immédiatement à la prochaine connexion de l'utilisateur.`,
      onConfirm: () => withSubmitLock(async () => {
        setBusyRowId(p.id)
        try {
          const { error } = await updateUserRole(supabase, p.id, { role: newRole })
          if (error) return showToast('Erreur : ' + error.message, 'error')
          showToast(`Rôle de « ${p.name} » → ${newRole}`)
        } finally {
          setBusyRowId(null)
        }
      }),
    })
  }

  const handleDeptChange = (p, newDept) => {
    if (newDept === p.dept) return
    openConfirm({
      title: `Changer le département de « ${p.name} » ?`,
      message: `${p.dept} → ${newDept}. La visibilité des stocks et demandes change immédiatement pour cet utilisateur.`,
      tone: 'warning',
      onConfirm: () => withSubmitLock(async () => {
        setBusyRowId(p.id)
        try {
          const { error } = await updateUserRole(supabase, p.id, { dept: newDept })
          if (error) return showToast('Erreur : ' + error.message, 'error')
          showToast(`Département de ${p.name} mis à jour → ${newDept}`)
        } finally {
          setBusyRowId(null)
        }
      }),
    })
  }

  const handleToggleActive = (p) => {
    withSubmitLock(async () => {
      setBusyRowId(p.id)
      try {
        const { error } = await toggleUserActive(supabase, p.id, !p.is_active)
        if (error) return showToast('Erreur : ' + error.message, 'error')
        showToast(p.is_active ? `${p.name} désactivé` : `${p.name} activé`)
      } finally {
        setBusyRowId(null)
      }
    })
  }

  // Mirrors js/settings.js resetUserPassword() : envoi d'un e-mail de
  // récupération via le Route Handler /api/users/reset-password (jamais
  // d'écriture directe d'un mot de passe provisoire côté client).
  const handleResetPassword = (p) => {
    if (!p.email) return
    openConfirm({
      title: `Réinitialiser le mot de passe de ${p.email} ?`,
      message: "Un e-mail avec un lien de réinitialisation sera envoyé. L'utilisateur devra cliquer sur le lien pour définir un nouveau mot de passe.",
      onConfirm: () => withSubmitLock(async () => {
        setBusyRowId(p.id)
        try {
          const res = await fetch('/api/users/reset-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: p.email, redirectTo: window.location.origin }),
          })
          const data = await res.json()
          if (!res.ok || data?.error) return showToast('Erreur: ' + (data?.error || 'échec envoi'), 'error')
          showToast(`Lien de réinitialisation envoyé à ${p.email}`)
        } catch (e) {
          showToast('Erreur réseau : ' + (e?.message || 'échec envoi'), 'error')
        } finally {
          setBusyRowId(null)
        }
      }),
    })
  }

  // Mirrors js/settings.js deleteUserProfile() (garde « compte actuel » incluse)
  // — suppression via Route Handler service_role : profil + compte Supabase Auth
  // (le Vanilla exigeait de supprimer l'auth séparément dans le dashboard).
  const handleDelete = (p) => {
    if (p.id === user?.id) return showToast('Impossible de supprimer votre propre compte', 'error')
    openConfirm({
      title: `Supprimer le profil de « ${p.name} » ?`,
      message: 'Le compte sera retiré de l’application et l’accès sera révoqué. Cette action est irréversible.',
      danger: true,
      onConfirm: () => withSubmitLock(async () => {
        setBusyRowId(p.id)
        try {
          const res = await fetch(`/api/users/${p.id}`, { method: 'DELETE' })
          const data = await res.json()
          if (!res.ok || data?.error) return showToast('Erreur: ' + (data?.error || 'échec suppression'), 'error')
          showToast(`Profil de « ${p.name} » supprimé`)
          await loadAllProfiles(supabase)
        } catch (e) {
          showToast('Erreur réseau : ' + (e?.message || 'échec suppression'), 'error')
        } finally {
          setBusyRowId(null)
        }
      }),
    })
  }

  const setCreateField = (key, value) => setForm(s => ({
    ...s,
    [key]: value,
    ...(key === 'role' ? { dept: ROLE_DEFS.find(r => r.role === value)?.dept || s.dept } : {}),
  }))

  const handleCreate = () => withSubmitLock(async () => {
    if (form.name.trim().length < 2) return showToast('Le nom doit contenir au moins 2 caractères', 'error')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      return showToast('Adresse email invalide', 'error')
    }
    setCreating(true)
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data?.error) {
        return showToast('Erreur : ' + (data?.error || 'création impossible'), 'error')
      }
      showToast(`Compte créé pour ${data.user?.name || form.name} — invitation envoyée`)
      await loadAllProfiles(supabase)
      setForm({ name: '', email: '', role: ROLES_OPTIONS[1], dept: 'IT', is_active: true })
      setCreateOpen(false)
    } catch (e) {
      showToast('Erreur réseau : ' + (e?.message || 'création impossible'), 'error')
    } finally {
      setCreating(false)
    }
  })

  // Règle métier (js/export.js exportUtilisateursCSV) : export sans filtre de
  // la liste complète des profils ; ouverture réservée à l'administrateur
  // (gating page canManUsers). Département 'both' → « IT + Finance » ;
  // is_active traduit en Actif/Inactif.
  const handleExport = () => {
    const headers = ['Nom', 'Email', 'Rôle', 'Département', 'Statut', 'Créé le']
    const rows = allProfiles.map(u => [
      u.name,
      u.email || '',
      u.role,
      u.dept === 'both' ? 'IT + Finance' : u.dept,
      u.is_active ? 'Actif' : 'Inactif',
      fmtDT(u.created_at),
    ])
    exportToCSV(rows, headers, `utilisateurs_${todayFileDate()}.csv`)
  }

  const savedPermissions = getAllRolePermissions(rolePermissions)
  const roleDef = ROLE_DEFS.find(r => r.role === selectedRole) || ROLE_DEFS[0]
  const roleFlags = permEdit && permDraft ? permDraft[roleDef.role] : getRolePermissions(roleDef, rolePermissions)
  const roleCount = allProfiles.filter(u => u.role === roleDef.role).length
  const duplicateRole = findDuplicateRole(roleDef.role, permEdit ? permDraft : rolePermissions)
  const permissionsDirty = !!permDraft && Object.values(ROLES).some(role =>
    PERMISSION_KEYS.some(key => permDraft[role]?.[key] !== savedPermissions[role]?.[key])
  )

  const handleStartPermissionEdit = () => {
    if (!canManageUsers) return
    setPermDraft(getAllRolePermissions(rolePermissions))
    setPermEdit(true)
  }

  const handleCancelPermissionEdit = () => {
    setPermDraft(null)
    setPermEdit(false)
  }

  const handleTogglePermission = (key, nextValue) => {
    if (!permEdit || !permDraft) return
    const nextFlags = { ...permDraft[roleDef.role], [key]: nextValue }
    if (roleDef.role === ROLES.ADMIN && !Object.values(nextFlags).some(Boolean)) {
      openConfirm({
        title: 'Retirer toutes les permissions à l’Administrateur ?',
        message: 'Ce rôle perdra tous les accès. La gestion des comptes et des paramètres peut devenir inaccessible.',
        danger: true,
        onConfirm: () => setPermDraft(d => ({ ...d, [roleDef.role]: nextFlags })),
      })
      return
    }
    setPermDraft(d => ({ ...d, [roleDef.role]: nextFlags }))
  }

  const handleSavePermissions = () => withSubmitLock(async () => {
    if (!permDraft) return
    setSavingPerms(true)
    try {
      const res = await fetch('/api/role-permissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ permissions: permDraft }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data?.error) {
        return showToast('Erreur : ' + (data?.error || 'enregistrement impossible'), 'error')
      }
      setRolePermissions(data.permissions || permDraft)
      setPermDraft(null)
      setPermEdit(false)
      showToast('Permissions enregistrées')
    } catch (e) {
      showToast('Erreur réseau : ' + (e?.message || 'enregistrement impossible'), 'error')
    } finally {
      setSavingPerms(false)
    }
  })

  const showRoleAccounts = () => {
    setFilterState(s => ({ ...s, role: roleDef.role }))
    document.getElementById('annuaire-comptes')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <>
      <div className="kpi-grid">
        {/* Règle métier : KPI unifiés sur KpiCard — même ordre partout (valeur, label, sub), fin des classes kpi-lbl/kpi-s maisonnes */}
        {kpis.map((k, i) => (
          <KpiCard key={i} index={i} value={k.val} label={k.lbl} sub={k.s} accent={k.c} />
        ))}
      </div>

      <div className="card">
        <div className="card-header">
          <div className="card-header-title">
            <IconUserPlus size={16} /> Création de compte
          </div>
          <Button icon={IconUserPlus} disabled={!canManageUsers} onClick={() => setCreateOpen(true)}>
            Nouveau compte
          </Button>
        </div>
        <div className="card-body">
          <div className="info-banner">
            <IconShieldCheck size={16} />
            <div>Créez un compte, définissez son rôle et ses départements. Une invitation est envoyée par email.</div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div className="card-header-title">
            <IconShieldCheck size={16} /> Rôles et permissions
          </div>
          <div className="perm-actions">
            {permEdit ? (
              <>
                {permissionsDirty && <span className="badge perm-dirty">Non enregistré</span>}
                <Button size="sm" variant="outline" icon={IconX} disabled={savingPerms} onClick={handleCancelPermissionEdit}>
                  Annuler
                </Button>
                <Button size="sm" icon={IconDeviceFloppy} loading={savingPerms} disabled={savingPerms || !permissionsDirty} onClick={handleSavePermissions}>
                  Enregistrer
                </Button>
              </>
            ) : (
              <>
                <span className="badge">{ROLE_DEFS.length} profils</span>
                {canManageUsers && (
                  <Button size="sm" variant="outline" icon={IconPencil} onClick={handleStartPermissionEdit}>
                    Modifier les permissions
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
        <div className="card-body">
          <div className="role-tabs">
            {ROLE_DEFS.map(r => (
              <button
                key={r.role}
                type="button"
                className={`role-tab${r.role === roleDef.role ? ' on' : ''}`}
                style={r.role === roleDef.role ? { borderColor: r.color, color: r.color } : undefined}
                disabled={savingPerms}
                onClick={() => setSelectedRole(r.role)}
              >
                <span className="role-tab-dot" style={{ background: r.color }} />
                {r.label}
              </button>
            ))}
          </div>

          <div className="role-summary">
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{roleDef.role}</div>
              <div style={{ fontSize: 12, color: 'var(--text2)' }}>{roleDef.description}</div>
            </div>
            <span className="badge">{roleCount} compte{roleCount !== 1 ? 's' : ''}</span>
            <Button variant="outline" size="sm" icon={IconUsers} onClick={showRoleAccounts}>
              Voir les comptes
            </Button>
          </div>

          {duplicateRole && (
            <div className="perm-warning">
              <IconAlertTriangle size={14} />
              <span>Ce rôle a maintenant les mêmes permissions que <strong>{duplicateRole}</strong>.</span>
            </div>
          )}

          <div className="perm-grid">
            {PERMISSION_GROUPS.map(group => (
              <div key={group.title} className="perm-group">
                <div className="perm-group-title">{group.title}</div>
                {group.items.map(item => {
                  const allowed = !!roleFlags[item.key]
                  return (
                    <button
                      key={item.key}
                      type="button"
                      className={`perm-row${permEdit ? ' clickable' : ''}`}
                      disabled={!permEdit || savingPerms}
                      aria-pressed={allowed}
                      onClick={() => handleTogglePermission(item.key, !allowed)}
                    >
                      <span className={`perm-icon ${allowed ? 'allowed' : 'denied'}`}>
                        {allowed ? <IconCheck size={12} /> : <IconX size={12} />}
                      </span>
                      {item.label}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div style={{ marginBottom: 12 }}>
        <InlineSearchBar
          state={filterState}
          onChange={setFilterState}
          options={{
            showUserStat: true,
            showRoles: true,
            roles: ROLE_DEFS.map(r => ({ label: r.label, value: r.role, color: r.color })),
          }}
          count={allProfiles.length}
          filteredCount={filtered.length}
          placeholder="Rechercher par nom, email, rôle, département…"
        />
      </div>

      <div className="card" id="annuaire-comptes">
        <div className="card-header">
          <div className="card-header-title">
            <IconUsers size={16} /> Annuaire des comptes — {filtered.length} / {allProfiles.length}
          </div>
          <Button variant="outline" icon={IconDownload} onClick={handleExport}>CSV</Button>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead>
              <tr>
                <th>Utilisateur</th><th>Rôle</th><th>Département</th><th>Statut</th><th>Créé le</th><th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={6}><div className="empty-state"><p>Aucun utilisateur trouvé — réinitialisez les filtres</p></div></td></tr>
              )}
              {filtered.map(p => {
                const isSelf = p.id === user?.id
                return (
                  <tr key={p.id} className={!p.is_active ? 'row-inactif' : undefined}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{
                          width: 30, height: 30, borderRadius: '50%', background: p.color || 'var(--teal)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: 12, fontWeight: 700, color: '#fff', flexShrink: 0,
                        }}>
                          {(p.name || '?').charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 12.5 }}>{p.name}{isSelf ? ' (vous)' : ''}</div>
                           <div style={{ fontSize: 10, color: 'var(--text3)' }}>{p.email || 'Email manquant'}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <select
                        className="form-select" style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
                        value={p.role} disabled={isSelf || busyRowId === p.id}
                        onChange={e => handleRoleChange(p, e.target.value)}
                      >
                        {ROLES_OPTIONS.map(r => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </td>
                    <td>
                      <select
                        className="form-select" style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
                        value={p.dept} disabled={isSelf || busyRowId === p.id}
                        onChange={e => handleDeptChange(p, e.target.value)}
                      >
                        {DEPT_OPTIONS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
                      </select>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                         <span className="status-dot" style={{ background: p.is_active ? 'var(--green)' : 'var(--text3)' }} />
                         <span style={{ fontSize: 11.5, color: p.is_active ? 'var(--green)' : 'var(--text3)', fontWeight: 600 }}>
                          {p.is_active ? 'Actif' : 'Inactif'}
                        </span>
                      </div>
                    </td>
                    <td className="text-muted">{fmtDT(p.created_at)}</td>
                    <td>
                      {isSelf
                        ? <span className="text-muted" style={{ fontSize: 11 }}>Compte actuel</span>
                        : (
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                            <Button size="sm" variant={p.is_active ? 'danger' : 'outline'}
                              style={p.is_active ? undefined : { borderColor: 'var(--green)', color: 'var(--green)' }}
                              loading={busyRowId === p.id}
                              onClick={() => handleToggleActive(p)}>
                              {p.is_active ? 'Désactiver' : 'Activer'}
                            </Button>
                            {p.email && (
                              <Button size="sm" variant="outline" icon={IconMail}
                                loading={busyRowId === p.id}
                                onClick={() => handleResetPassword(p)}>
                                Réinit. mdp
                              </Button>
                            )}
                            <Button size="icon" variant="outline" icon={IconTrash}
                              loading={busyRowId === p.id}
                              onClick={() => handleDelete(p)} title="Supprimer le profil" />
                          </div>
                        )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {createOpen && (
        <Modal
          title={<><IconUserPlus size={16} /> Nouveau compte</>}
          subtitle="Créez un accès et envoyez une invitation"
          onClose={() => setCreateOpen(false)}
          footer={
            <>
              <Button variant="outline" onClick={() => setCreateOpen(false)}>Annuler</Button>
              <Button icon={IconCheck} loading={creating} disabled={creating} onClick={handleCreate}>
                Créer le compte
              </Button>
            </>
          }
        >
          <div className="form-row">
            <div className="form-group">
              <label className="form-label" htmlFor="new-user-name">Nom complet <span className="req">*</span></label>
              <input
                id="new-user-name" className="form-input" value={form.name}
                onChange={e => setCreateField('name', e.target.value)}
                placeholder="Nom et prénom" autoComplete="name"
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="new-user-email">Email <span className="req">*</span></label>
              <input
                id="new-user-email" className="form-input" type="email" value={form.email}
                onChange={e => setCreateField('email', e.target.value)}
                placeholder="prenom.nom@entreprise.fr" autoComplete="email"
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label" htmlFor="new-user-role">Rôle <span className="req">*</span></label>
              <select
                id="new-user-role" className="form-select" value={form.role}
                onChange={e => setCreateField('role', e.target.value)}
              >
                {ROLES_OPTIONS.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
              <div className="form-hint">{ROLE_DEFS.find(r => r.role === form.role)?.description}</div>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="new-user-dept">Département <span className="req">*</span></label>
              <select
                id="new-user-dept" className="form-select" value={form.dept}
                onChange={e => setCreateField('dept', e.target.value)}
              >
                {DEPT_OPTIONS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
              </select>
            </div>
          </div>

          <label className="form-check-row">
            <input
              type="checkbox" checked={form.is_active}
              onChange={e => setCreateField('is_active', e.target.checked)}
            />
            <span>Activer le compte immédiatement</span>
          </label>

          <div className="info-banner" style={{ marginTop: 12 }}>
            <IconMail size={16} />
            <div>Un email d’invitation sera envoyé à l’adresse renseignée pour définir le mot de passe.</div>
          </div>
        </Modal>
      )}
    </>
  )
}