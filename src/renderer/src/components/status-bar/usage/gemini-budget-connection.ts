import { CircleCheck, CirclePause, Clock3, Loader2, TriangleAlert } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
export const getConnectionStatus = createLocalizedCatalog(() => ({
  ready: { label: translate('fork.GeminiBudgetStatus.22965568d2', 'Connected'), icon: CircleCheck },
  connecting: {
    label: translate('fork.GeminiBudgetStatus.72021eb70e', 'Connecting…'),
    icon: Loader2
  },
  waiting: {
    label: translate('fork.GeminiBudgetStatus.22965568d2', 'Connected'),
    icon: CircleCheck
  },
  stale: { label: translate('fork.GeminiBudgetStatus.40c9e59c5e', 'Stale'), icon: Clock3 },
  error: {
    label: translate('fork.GeminiBudgetStatus.be5dff52ee', 'Check connection'),
    icon: TriangleAlert
  },
  off: { label: translate('fork.GeminiBudgetStatus.e159b06187', 'Paused'), icon: CirclePause }
}))
