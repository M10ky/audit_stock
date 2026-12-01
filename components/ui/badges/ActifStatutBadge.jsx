import { IconCircleCheck, IconArrowsExchange, IconAlertTriangle, IconX, IconArrowUpRight } from '@tabler/icons-react'

const MAP = {
  'En service':   { cls: 'badge-dispo',          Icon: IconCircleCheck },
  'En prêt':      { cls: 'badge-amort-avance',   Icon: IconArrowsExchange },
  'Hors service': { cls: 'badge-critique',       Icon: IconAlertTriangle },
  'Réformé':      { cls: 'badge-rupture',        Icon: IconX },
  'Sorti':        { cls: 'badge-amort-critique', Icon: IconArrowUpRight },
}

export default function ActifStatutBadge({ statut }) {
  const m = MAP[statut] || { cls: 'badge', Icon: null }
  return <span className={`badge ${m.cls}`}>{m.Icon && <m.Icon size={12} />}{statut || '—'}</span>
}