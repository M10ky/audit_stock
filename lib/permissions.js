// ═══════════════════════════════════════════════════════
//  ARGOS — RBAC Permissions
//
//  6 rôles :
//    Administrateur       → dept: both
//    Support IT           → dept: IT
//    Responsable Finance  → dept: Finance
//    Utilisateur IT       → dept: IT
//    Utilisateur Finance  → dept: Finance
//    Lecteur              → dept: both
//
//  Toutes les fonctions acceptent un objet `profile`
//  { role, dept, is_active } et des permissions personnalisées
//  optionnelles `overrides` (table role_permissions).
// ═══════════════════════════════════════════════════════

export const ROLES = {
  ADMIN:    'Administrateur',
  SUP_IT:   'Support IT',
  RES_FIN:  'Responsable Finance',
  USER_IT:  'Utilisateur IT',
  USER_FIN: 'Utilisateur Finance',
  LECTEUR:  'Lecteur',
}

export const PERMISSION_KEYS = [
  'canSeeIT', 'canSeeFin', 'canSeePrix', 'canSeeHist',
  'canManIT', 'canManFin', 'canValidIT', 'canValidFin',
  'canDemIT', 'canDemFin', 'canManUsers', 'canManParams',
]

export const PERMISSION_GROUPS = [
  { title: 'Visibilité', items: [
    { key: 'canSeeIT', label: 'Stock & demandes IT' },
    { key: 'canSeeFin', label: 'Stock & demandes Finance' },
    { key: 'canSeePrix', label: 'Prix et valorisation' },
    { key: 'canSeeHist', label: 'Historique & rapports' },
  ] },
  { title: 'Gestion', items: [
    { key: 'canManIT', label: 'Gérer le stock IT' },
    { key: 'canManFin', label: 'Gérer le stock Finance' },
    { key: 'canValidIT', label: 'Valider demandes IT' },
    { key: 'canValidFin', label: 'Valider demandes Finance' },
  ] },
  { title: 'Demandes', items: [
    { key: 'canDemIT', label: 'Créer une demande IT' },
    { key: 'canDemFin', label: 'Créer une demande Finance' },
  ] },
  { title: 'Administration', items: [
    { key: 'canManUsers', label: 'Gérer les comptes' },
    { key: 'canManParams', label: 'Gérer les paramètres' },
  ] },
]

const AUCUNE_PERMISSION = Object.fromEntries(PERMISSION_KEYS.map(key => [key, false]))
const autorise = (keys = []) => ({
  ...AUCUNE_PERMISSION,
  ...Object.fromEntries(keys.map(key => [key, true])),
})

export const DEFAULT_ROLE_PERMISSIONS = {
  [ROLES.ADMIN]:    autorise(PERMISSION_KEYS),
  [ROLES.SUP_IT]:   autorise(['canSeeIT', 'canSeePrix', 'canSeeHist', 'canManIT', 'canValidIT', 'canDemIT']),
  [ROLES.RES_FIN]:  autorise(['canSeeFin', 'canSeePrix', 'canSeeHist', 'canManFin', 'canValidFin', 'canDemFin']),
  [ROLES.USER_IT]:  autorise(['canSeeIT', 'canDemIT']),
  [ROLES.USER_FIN]: autorise(['canSeeFin', 'canDemFin']),
  [ROLES.LECTEUR]:  autorise(['canSeeIT', 'canSeeFin', 'canSeePrix', 'canSeeHist']),
}

const ROLE_ALIASES = {
  Admin: ROLES.ADMIN,
  Administrateur: ROLES.ADMIN,
  'Support IT': ROLES.SUP_IT,
  'Resp Finance': ROLES.RES_FIN,
  'Responsable Finance': ROLES.RES_FIN,
  'Util IT': ROLES.USER_IT,
  'Utilisateur IT': ROLES.USER_IT,
  'Util Finance': ROLES.USER_FIN,
  'Utilisateur Finance': ROLES.USER_FIN,
  Lecteur: ROLES.LECTEUR,
}

export function normalizeRole(profile) {
  const role = typeof profile === 'string' ? profile : profile?.role
  return ROLE_ALIASES[role] || role
}

export function normalizeRolePermissions(role, overrides) {
  const key = normalizeRole(role)
  const base = DEFAULT_ROLE_PERMISSIONS[key]
  if (!base) return { ...DEFAULT_ROLE_PERMISSIONS[ROLES.LECTEUR] }
  const custom = overrides?.[key]
  return Object.fromEntries(PERMISSION_KEYS.map(k => [
    k,
    typeof custom?.[k] === 'boolean' ? custom[k] : base[k],
  ]))
}

export function getAllRolePermissions(overrides) {
  return Object.fromEntries(Object.values(ROLES).map(role => [
    role,
    normalizeRolePermissions(role, overrides),
  ]))
}

export function getRolePermissions(profile, overrides) {
  return normalizeRolePermissions(normalizeRole(profile), overrides)
}

export function sanitizeRolePermissions(input) {
  return Object.fromEntries(Object.values(ROLES).map(role => [
    role,
    normalizeRolePermissions(role, { [role]: input?.[role] }),
  ]))
}

export function rolePermissionsFromRows(rows) {
  const overrides = {}
  for (const row of rows || []) {
    const role = normalizeRole(row?.role)
    if (!DEFAULT_ROLE_PERMISSIONS[role] || !row.permissions || typeof row.permissions !== 'object') continue
    overrides[role] = normalizeRolePermissions(role, { [role]: row.permissions })
  }
  return overrides
}

export function findDuplicateRole(role, overrides) {
  const key = normalizeRole(role)
  const target = normalizeRolePermissions(key, overrides)
  return Object.values(ROLES).find(other =>
    other !== key && PERMISSION_KEYS.every(k => normalizeRolePermissions(other, overrides)[k] === target[k])
  ) || null
}

export function getLandingPath(profile) {
  const role = normalizeRole(profile)
  if (role === ROLES.SUP_IT) return '/stock/IT'
  if (role === ROLES.RES_FIN) return '/stock/Finance'
  if (role === ROLES.USER_IT) return '/demandes/IT'
  if (role === ROLES.USER_FIN) return '/demandes/Finance'
  return '/dashboard'
}

// ── Rôles de base ─────────────────────────────────────────────

export function isAdmin(profile) {
  return normalizeRole(profile) === ROLES.ADMIN
}

export function isSupportIT(profile) {
  return normalizeRole(profile) === ROLES.SUP_IT
}

export function isResFin(profile) {
  return normalizeRole(profile) === ROLES.RES_FIN
}

export function isUserIT(profile) {
  return normalizeRole(profile) === ROLES.USER_IT
}

export function isUserFin(profile) {
  return normalizeRole(profile) === ROLES.USER_FIN
}

export function isLecteur(profile) {
  return normalizeRole(profile) === ROLES.LECTEUR
}

/**
 * Manager = Admin | Support IT | Responsable Finance
 * Mirrors la fonction SQL is_manager()
 */
export function isManager(profile) {
  return [ROLES.ADMIN, ROLES.SUP_IT, ROLES.RES_FIN].includes(normalizeRole(profile))
}

// ── Visibilité département ────────────────────────────────────

export function canSeeIT(profile, overrides) {
  return getRolePermissions(profile, overrides).canSeeIT
}

export function canSeeFin(profile, overrides) {
  return getRolePermissions(profile, overrides).canSeeFin
}

// ── Gestion (écriture stock / mouvements) ─────────────────────
// Mirrors can_write_dept() SQL

export function canManIT(profile, overrides) {
  return getRolePermissions(profile, overrides).canManIT
}

export function canManFin(profile, overrides) {
  return getRolePermissions(profile, overrides).canManFin
}

// Règle métier v1 (js/stock.js) : correction prix/valeur par l'auteur ou Admin —
// qty/produit/type intouchables. L'auteur doit avoir le droit de gestion du dept.
export function canEditMvt(m, user, profile, perm, overrides) {
  if (!m) return false
  const p = perm || getPermissions(profile, overrides)
  const deptAllowed = m.dept === 'IT'
    ? !!p.canManIT
    : m.dept === 'Finance' ? !!p.canManFin : true
  if (p.isAdmin) return deptAllowed
  const isAuthor = (!!user?.id && !!m.user_id && user.id === m.user_id)
    || (!!profile?.name && !!m.user_name && profile.name === m.user_name)
  if (!isAuthor) return false
  return deptAllowed
}

// ── Demandes ──────────────────────────────────────────────────

export function canDemIT(profile, overrides) {
  return getRolePermissions(profile, overrides).canDemIT
}

export function canDemFin(profile, overrides) {
  return getRolePermissions(profile, overrides).canDemFin
}

// ── Validation demandes ────────────────────────────────────────

export function canValidIT(profile, overrides) {
  return getRolePermissions(profile, overrides).canValidIT
}

export function canValidFin(profile, overrides) {
  return getRolePermissions(profile, overrides).canValidFin
}

// ── Données financières ────────────────────────────────────────

export function canSeePrix(profile, overrides) {
  return getRolePermissions(profile, overrides).canSeePrix
}

// ── Historique & rapports ──────────────────────────────────────

export function canSeeHist(profile, overrides) {
  return getRolePermissions(profile, overrides).canSeeHist
}

// ── Accès utilisateurs (admin uniquement) ─────────────────────

export function canManUsers(profile, overrides) {
  return getRolePermissions(profile, overrides).canManUsers
}

// ── Accès paramètres ──────────────────────────────────────────

export function canManParams(profile, overrides) {
  return getRolePermissions(profile, overrides).canManParams
}

// ── Regroupement complet (pour le store / hook) ───────────────

export function getPermissions(profile, overrides) {
  const p = getRolePermissions(profile, overrides)
  return {
    // Rôles
    isAdmin:     isAdmin(profile),
    isSupportIT: isSupportIT(profile),
    isResFin:    isResFin(profile),
    isUserIT:    isUserIT(profile),
    isUserFin:   isUserFin(profile),
    isLecteur:   isLecteur(profile),
    isManager:   isManager(profile),
    // Vues
    canSeeIT:    p.canSeeIT,
    canSeeFin:   p.canSeeFin,
    // Écriture
    canManIT:    p.canManIT,
    canManFin:   p.canManFin,
    // Demandes
    canDemIT:    p.canDemIT,
    canDemFin:   p.canDemFin,
    canValidIT:  p.canValidIT,
    canValidFin: p.canValidFin,
    // Financier
    canSeePrix:  p.canSeePrix,
    canSeeHist:  p.canSeeHist,
    // Admin
    canManUsers:  p.canManUsers,
    canManParams: p.canManParams,
    // Actifs / Prêts — lecture seule incluant le Lecteur (mirrors canManX() || isLecteur() du Vanilla)
    // Préparé ici pour être consommé tel quel par les Étapes E/F (modules Actifs/Prêts).
    canSeeActifsIT:  p.canSeeIT && (p.canManIT || isLecteur(profile)),
    canSeeActifsFin: p.canSeeFin && (p.canManFin || isLecteur(profile)),
    canSeePretsIT:   p.canSeeIT && (p.canManIT || isLecteur(profile)),
    canSeePretsFin:  p.canSeeFin && (p.canManFin || isLecteur(profile)),
    // Miroir canSeeActifsRapports() du Vanilla : IT/Fin + gestion ou Lecteur.
    canSeeActifsRapports:
      (p.canSeeIT && (p.canManIT || isLecteur(profile))) ||
      (p.canSeeFin && (p.canManFin || isLecteur(profile))),
  }
}
