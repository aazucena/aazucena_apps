'use client';

import { usePathname } from 'next/navigation';
import { useSelector, useDispatch } from 'react-redux';
import { RootState, toggleLiveMode } from '@/store';
import { Search, ClockCircle, Bell } from '@aazucena/icons';
import { Button, NotificationCenter } from '@aazucena/ui';
import { useNotifications } from '@/hooks/useNotifications';
import { cn } from '@/lib/utils';
import { ThemeToggle } from './ThemeToggle';
import { AdminMenu } from './AdminMenu';
import { RealtimeStatus } from './RealtimeStatus';
import { SYSTEM_NAV, INTELLIGENCE_NAV } from './Sidebar';

function pageName(pathname: string): string {
  const match = [...SYSTEM_NAV, ...INTELLIGENCE_NAV]
    .filter((i) => (i.href === '/' ? pathname === '/' : pathname.startsWith(i.href)))
    .sort((a, b) => b.href.length - a.href.length)[0];
  return (match?.name ?? pathname.replace(/^\//, '') ?? 'NODE')
    .toUpperCase()
    .replace(/[\s/]+/g, '_');
}

export function Header() {
  const dispatch = useDispatch();
  const pathname = usePathname();
  const { isLive, lastUpdated } = useSelector((state: RootState) => state.dashboard.status);
  const { notifications, unreadCount, markRead, markAllRead, dismiss } = useNotifications();

  return (
    <div className="flex h-full flex-1 items-center justify-between gap-4">
      {/* Breadcrumb + search */}
      <div className="flex min-w-0 items-center gap-6">
        <span className="truncate micro-label text-foreground">LYTICS // {pageName(pathname)}</span>
        <button
          type="button"
          onClick={() => {
            window.dispatchEvent(new CustomEvent('open-command-palette'));
          }}
          className="hidden h-8 w-64 items-center gap-2 rounded-control border border-rule px-2 font-mono text-xs text-muted-foreground outline-none hover:border-rule-strong focus-visible:outline-1 focus-visible:outline-signal focus-visible:outline-solid lg:flex"
        >
          <Search className="size-4" />
          <span className="flex-1 text-left micro-label">QUERY_TELEMETRY_STREAM</span>
          <kbd className="rounded-control border border-rule px-1 text-[10px]">⌘K</kbd>
        </button>
      </div>

      {/* Status + actions */}
      <div className="flex h-full items-center gap-4">
        <button
          type="button"
          onClick={() => dispatch(toggleLiveMode())}
          className={cn(
            'flex items-center gap-2 micro-label',
            isLive ? 'text-signal' : 'text-muted-foreground',
          )}
        >
          <span
            aria-hidden
            className={cn(
              'size-1.5 rounded-full',
              isLive ? 'bg-signal motion-safe:animate-pulse' : 'bg-rule-strong',
            )}
          />
          {isLive ? 'CORE_OPERATIONAL' : 'CORE_SUSPENDED'}
        </button>

        <RealtimeStatus />

        <div className="hidden items-center gap-2 text-muted-foreground xl:flex">
          <ClockCircle size={14} />
          <span className="micro-label">
            SYNC:{' '}
            {lastUpdated
              ? new Date(lastUpdated).toLocaleTimeString([], { hour12: false })
              : '00:00:00'}
          </span>
        </div>

        <ThemeToggle size="sm" />

        <NotificationCenter
          notifications={notifications}
          onRead={markRead}
          onDismiss={dismiss}
          onMarkAllRead={markAllRead}
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="relative"
              aria-label={
                unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'
              }
            >
              <Bell size={16} />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex size-3.5 items-center justify-center rounded-full bg-signal font-mono text-[8px] font-bold text-signal-foreground">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </Button>
          }
        />

        <AdminMenu />
      </div>
    </div>
  );
}
