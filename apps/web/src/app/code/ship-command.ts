import type { CodeReleases } from '@wilco/contracts';
import type { CommandVerb } from '../commands/command-registry';
import type { ShipRelease } from './ship-dialog';

/** The project command "Ship 2.5…" (by Done) or "Cut 2.5…" (by environments), on Releases and a release (release planning design, "The command menu"): offered while the button would show; it opens the same dialog. */
export function shipCommand(
  key: string,
  list: CodeReleases | null | undefined,
  mayPlan: boolean,
  shipper: ShipRelease,
  customerService = false,
): CommandVerb | null {
  if (!list || !mayPlan || !list.takes || list.open !== null) return null;
  const name = list.next.name;
  return {
    id: 'ship-release',
    label: list.mode === 'done' ? $localize`Ship ${name}:name:…` : $localize`Cut ${name}:name:…`,
    synonyms: $localize`ship, cut, release`.split(',').map((word) => word.trim()),
    icon: 'release',
    open: ({ returnTo }) => void shipper.ask(key, returnTo ?? undefined, customerService),
  };
}
