import { frameLocation, type CodeFrameView } from '@/lib/code-frames';
import { cn } from '@/lib/utils';
import { ChevronRightIcon } from 'lucide-react';

/**
 * Source around the in-app frames of an error, top of the stack first: the frame's
 * line is highlighted, and the first frame is open.
 */
export function CodeFrameList({ frames }: { frames: CodeFrameView[] }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {frames.map((frame, index) => (
        <CodeFrame
          key={`${frame.file}:${frame.line}:${index}`}
          frame={frame}
          marker={
            index === 0 && frame.isTopOfStack ? 'Thrown at' : 'Called from'
          }
          defaultOpen={index === 0}
        />
      ))}
    </div>
  );
}

function CodeFrame({
  frame,
  marker,
  defaultOpen,
}: {
  frame: CodeFrameView;
  marker: string;
  defaultOpen: boolean;
}) {
  const location = frameLocation(frame);
  const lastLine = frame.firstLine + frame.lines.length - 1;
  const gutter = `${String(lastLine).length + 2}ch`;
  return (
    <details
      open={defaultOpen}
      className="group min-w-0 overflow-hidden rounded-xl border bg-background/60"
    >
      <summary className="flex cursor-pointer list-none items-start gap-2 px-4 py-3 select-none hover:bg-foreground/5 [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="font-mono text-[13px] font-semibold break-all">
            {frame.functionName ?? (
              <span className="font-normal text-muted-foreground">
                Unknown function
              </span>
            )}
          </span>
          <span
            className="font-mono text-xs break-all text-muted-foreground"
            title={location}
          >
            {location}
          </span>
        </span>
      </summary>
      <div className="overflow-x-auto border-t py-2 font-mono text-xs leading-relaxed">
        <ol className="w-max min-w-full">
          {frame.lines.map((text, i) => {
            const number = frame.firstLine + i;
            const current = number === frame.line;
            return (
              <li
                key={number}
                aria-current={current ? 'true' : undefined}
                className={cn(
                  'flex',
                  current &&
                    'bg-status-error/10 shadow-[inset_3px_0_0_var(--status-error)]',
                )}
              >
                <span
                  aria-hidden
                  style={{ width: gutter }}
                  className={cn(
                    'shrink-0 pr-3 text-right tabular-nums select-none',
                    current
                      ? 'font-semibold text-status-error'
                      : 'text-muted-foreground/70',
                  )}
                >
                  {number}
                </span>
                <span className="pr-4 whitespace-pre">
                  {text || ' '}
                  {current ? (
                    <span className="ml-4 inline-flex rounded bg-status-error px-1.5 align-middle font-sans text-[10px] leading-4 font-semibold tracking-wide text-white uppercase">
                      {marker}
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </details>
  );
}
