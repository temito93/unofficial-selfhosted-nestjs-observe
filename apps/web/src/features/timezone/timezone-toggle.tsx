import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { GlobeIcon } from 'lucide-react';
import {
  formatUtcOffset,
  useTimezone,
  type TimezoneMode,
} from './timezone-context';

export function TimezoneToggle() {
  const {
    state: { mode, offsetLabel, localZone },
    actions: { setMode },
  } = useTimezone();
  const localOffset = formatUtcOffset(undefined);
  const activeTitle =
    mode === 'utc' ? 'UTC (UTC+0)' : `${localZone} (${localOffset})`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 gap-1.5 px-2.5 font-mono text-xs text-muted-foreground hover:text-foreground"
          aria-label="Change timezone"
          title={`Display timezone: ${activeTitle}`}
        >
          <GlobeIcon className="size-3.5" />
          <span>{mode === 'utc' ? 'UTC' : offsetLabel}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <DropdownMenuRadioGroup
          value={mode}
          onValueChange={(value) => setMode(value as TimezoneMode)}
        >
          <DropdownMenuRadioItem value="local">
            <div className="flex flex-1 items-center justify-between gap-4">
              <span>Local</span>
              <span className="font-mono text-[11px] text-muted-foreground">
                {localZone} ({localOffset})
              </span>
            </div>
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="utc">
            <div className="flex flex-1 items-center justify-between gap-4">
              <span>UTC</span>
              <span className="font-mono text-[11px] text-muted-foreground">
                UTC+0
              </span>
            </div>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
