import { cn } from '@/lib/utils';

/** Official NestJS mark, shared with the favicon and served locally. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <img
      src={`${import.meta.env.BASE_URL}favicon.svg?v=nestjs`}
      alt=""
      aria-hidden="true"
      width={28}
      height={28}
      className={cn('size-7 shrink-0 object-contain', className)}
    />
  );
}
