import { useCallback, useEffect, useState, type ReactElement } from 'react';

import type { StreamStatus } from '@richardmcquiston01/dashboard-widgets-toolkit';
import {
  WidgetGrid,
  WidgetSettingsProvider,
  useWidgets,
} from '@richardmcquiston01/dashboard-widgets-toolkit/react';

import {
  setTransportServerDown,
  transportProviders,
  transportStreams,
  transportWidgetDefinitions,
} from '../data/transports';
import type { ShopContext } from '../data/widgets';
import { ToggleSwitch } from './ToggleSwitch';

interface TransportsProps {
  readonly context: ShopContext;
}

const TRANSPORT_LABELS: Readonly<Record<string, string>> = {
  'transport-websocket': 'WebSocket',
  'transport-sse': 'Server-Sent Events',
  'transport-polling': 'HTTP polling',
};

const STATUS_TEXT: Readonly<Record<StreamStatus, string>> = {
  connected: 'connected',
  reconnecting: 'connecting or reconnecting',
  closed: 'closed',
};

const STATUS_CLASSES: Readonly<Record<StreamStatus, string>> = {
  connected:
    'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100',
  reconnecting:
    'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100',
  closed: 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100',
};

/**
 * The transports page: three live cards, each fed by a transport from
 * `@richardmcquiston01/dashboard-widgets-sources`, and one loaded through its
 * HTTP source. "Server down" drops every connection and refuses new ones, so
 * the cards keep their last data, say the refresh failed and reconnect on
 * their own with backoff once the server is back.
 */
export function Transports({ context }: TransportsProps): ReactElement {
  const [serverDown, setServerDown] = useState<boolean>(false);
  const [statuses, setStatuses] = useState<
    Readonly<Record<string, StreamStatus>>
  >({});
  // Stable, so it never restarts a feed.
  const handleStreamStatus = useCallback(
    (key: string, status: StreamStatus): void => {
      setStatuses((current) => ({ ...current, [key]: status }));
    },
    []
  );
  const { widgets, refresh } = useWidgets(
    transportWidgetDefinitions,
    transportProviders,
    context,
    { streams: transportStreams, onStreamStatus: handleStreamStatus }
  );

  useEffect(() => {
    setTransportServerDown(serverDown);
  }, [serverDown]);
  // Leaving the tab ends the feeds (useWidgets unmounts); bring the server up
  // again so the next visit starts clean.
  useEffect(() => () => setTransportServerDown(false), []);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3">
        <ToggleSwitch
          label="Server down"
          checked={serverDown}
          onChange={setServerDown}
          hint="Drops every connection and answers HTTP with 503."
        />
        <button
          type="button"
          className="rounded-md border border-brand-200 bg-white px-3 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-50 dark:border-brand-700 dark:bg-brand-900 dark:text-brand-100 dark:hover:bg-brand-800"
          onClick={() => refresh()}
        >
          Refresh all
        </button>
      </div>
      <ul className="mb-4 flex flex-wrap gap-2 text-sm" aria-label="Status">
        {Object.entries(TRANSPORT_LABELS).map(([key, label]) => {
          const status: StreamStatus = statuses[key] ?? 'reconnecting';
          return (
            <li
              key={key}
              className={`rounded-full px-3 py-1 font-medium ${STATUS_CLASSES[status]}`}
            >
              {label}: {STATUS_TEXT[status]}
            </li>
          );
        })}
      </ul>
      <WidgetSettingsProvider locale={context.locale} linkTarget="_blank">
        <WidgetGrid
          widgets={widgets}
          freshness
          onRefresh={refresh}
          onRetry={refresh}
        />
      </WidgetSettingsProvider>
    </div>
  );
}
