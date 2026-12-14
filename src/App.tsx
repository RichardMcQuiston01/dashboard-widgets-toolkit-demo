import {
  EMPTY_LAYOUT,
  optionValuesFromLayout,
  farPageWidgetKeys,
  pageList,
  parseDetailLink,
  viewValuesFromLayout,
  withClones,
  withDetailLink,
  type DetailLink,
  type StreamStatus,
  type WidgetDefinition,
} from '@richardmcquiston01/dashboard-widgets-toolkit';
import {
  Dashboard,
  WidgetSettingsProvider,
  useDashboardFilters,
  useStoredLayout,
  useWidgets,
  type CellFormatter,
  type CellFormatterProblem,
  type DetailExportRequest,
  type DetailLoader,
  type UseStoredLayoutResult,
} from '@richardmcquiston01/dashboard-widgets-toolkit/react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
} from 'react';

import { BackToTop } from './components/BackToTop';
import { CollapsingHeader } from './components/CollapsingHeader';
import { DonateCard } from './components/DonateCard';
import { InfoIcon, RefreshIcon } from './components/icons';
import { ToggleSwitch } from './components/ToggleSwitch';
import { ValidationLauncher } from './components/ValidationLauncher';
import { INTRO_DELAY_MS, TAB_INTROS } from './data/intro';
import { Footer } from './components/Footer';
import { statusBadge } from './components/StatusBadge';
import { ThemePicker } from './components/ThemePicker';
import { GearIcon, SettingsDialog } from './components/SettingsDialog';
import { Overview } from './components/Overview';
import { Section } from './components/Section';
import { Transports } from './components/Transports';
import { WidgetBuilder } from './components/WidgetBuilder';
import { TabList, TabPanels, type TabDefinition } from './components/Tabs';
import { LAYOUT_SCOPE, PAGED_LAYOUT, layoutPersistence } from './data/layouts';
import {
  buildTheme,
  readStoredThemeChoice,
  storeThemeChoice,
  type BuiltTheme,
  type ThemeChoice,
} from './data/themes';
import {
  FEED_MESSAGES_PER_SECOND,
  LIVE_MIN_INTERVAL_MS,
  liveStreams,
} from './data/liveFeed';
import {
  ERROR_DEMO_KEY,
  dashboardFilters,
  loadWidgetDetail,
  setSimulatedOutage,
  widgetDefinitions,
  widgetProviders,
  type ShopContext,
} from './data/widgets';

type Theme = 'light' | 'dark';

const FEED_STATUS_TEXT: Readonly<Record<StreamStatus, string>> = {
  connected: 'connected',
  reconnecting: 'connecting or reconnecting',
  closed: 'closed',
};

interface LocaleOption {
  readonly label: string;
  readonly locale: string;
  readonly currency: string;
}

const LOCALES: readonly LocaleOption[] = [
  { label: 'English (US) · USD', locale: 'en-US', currency: 'USD' },
  { label: 'English (UK) · GBP', locale: 'en-GB', currency: 'GBP' },
  { label: 'German · EUR', locale: 'de-DE', currency: 'EUR' },
  { label: 'Japanese · JPY', locale: 'ja-JP', currency: 'JPY' },
];

/** Formatters for `custom` table columns, by the name a column gives. */
const CELL_FORMATTERS: Readonly<Record<string, CellFormatter>> = {
  statusBadge,
};

/** A missing or failing formatter shows the cell's text; this says why. */
function reportFormatterProblem(problem: CellFormatterProblem): void {
  console.warn(problem.message);
}

function reportExportProblem(message: string): void {
  console.warn(message);
}

function initialTheme(): Theme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

const TAB_IDS: readonly string[] = [
  'dashboard',
  'transports',
  'builder',
  'overview',
];

/** Tabs that were merged into another: their old links still work. */
const RETIRED_TABS: Readonly<Record<string, string>> = {
  usage: 'overview',
  validation: 'dashboard',
};

function readTabFromHash(): string {
  const hashValue: string = window.location.hash.replace('#', '');
  const tab: string = RETIRED_TABS[hashValue] ?? hashValue;
  return TAB_IDS.includes(tab) ? tab : 'dashboard';
}

/** Tabs whose introduction has opened since this page loaded. */
const introsShown = new Set<string>();

const noticeButtonClass: string =
  'rounded-md border border-brand-200 bg-white px-2 py-0.5 text-sm font-medium text-brand-700 hover:bg-brand-50 dark:border-brand-700 dark:bg-brand-900 dark:text-brand-100 dark:hover:bg-brand-800';

const STATUS_TEXT: Readonly<Record<UseStoredLayoutResult['status'], string>> = {
  loading: 'Loading your layout…',
  ready: 'Layout saved in this browser.',
  saving: 'Saving your layout…',
  error: 'Layout not saved.',
  conflict: 'Layout changed elsewhere.',
};

/** Shows what useStoredLayout reports: status, errors and other-tab changes. */
function StorageNotice({
  stored,
}: {
  readonly stored: UseStoredLayoutResult;
}): ReactElement {
  return (
    <div className="mb-4 space-y-2 text-sm" role="status" aria-live="polite">
      <p className="text-slate-600 dark:text-slate-400">
        {STATUS_TEXT[stored.status]}
        {stored.error !== null && (
          <span className="ml-1 text-rose-700 dark:text-rose-300">
            {stored.error} The dashboard keeps working with the layout in
            memory.
          </span>
        )}
      </p>
      {stored.remoteLayout !== null && (
        <p className="flex flex-wrap items-center gap-2">
          Layout changed in another tab. Use that version?
          <button
            type="button"
            className={noticeButtonClass}
            aria-label="Use the other tab's layout"
            onClick={() => stored.resolveRemote('use')}
          >
            ✓
          </button>
          <button
            type="button"
            className={noticeButtonClass}
            aria-label="Keep this tab's layout"
            onClick={() => stored.resolveRemote('ignore')}
          >
            X
          </button>
        </p>
      )}
      {stored.conflict !== null && (
        <p className="flex flex-wrap items-center gap-2">
          Someone else saved a different layout. Keep yours?
          <button
            type="button"
            className={noticeButtonClass}
            onClick={() => stored.resolveConflict('mine')}
          >
            Keep mine
          </button>
          <button
            type="button"
            className={noticeButtonClass}
            onClick={() => stored.resolveConflict('theirs')}
          >
            Use theirs
          </button>
        </p>
      )}
    </div>
  );
}

export function App(): ReactElement {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [localeIndex, setLocaleIndex] = useState<number>(0);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(
    readStoredThemeChoice
  );
  const [editMode, setEditMode] = useState<'toggle' | 'always'>('toggle');
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const stored: UseStoredLayoutResult = useStoredLayout({
    persistence: layoutPersistence,
    scope: LAYOUT_SCOPE,
    definitions: widgetDefinitions,
    defaultLayout: PAGED_LAYOUT,
  });
  const hasPages: boolean = (stored.layout.pages?.length ?? 0) > 1;
  const [activeTab, setActiveTab] = useState<string>(readTabFromHash);
  const [isFilled, setIsFilled] = useState<boolean>(true);
  const [showErrorDemo, setShowErrorDemo] = useState<boolean>(false);
  const [refreshCount, setRefreshCount] = useState<number>(0);
  const [outage, setOutage] = useState<boolean>(false);
  // What the live feed's first card last reported through `onStreamStatus`.
  const [feedStatus, setFeedStatus] = useState<StreamStatus | null>(null);
  const [introTab, setIntroTab] = useState<string | null>(null);
  const activeDefinitions: readonly WidgetDefinition[] = useMemo(
    () =>
      widgetDefinitions
        .filter(({ key }) => showErrorDemo || key !== ERROR_DEMO_KEY)
        // Each definition sets `fill`; dropping it shows the default layout.
        .map(({ fill, ...rest }) => (isFilled ? { ...rest, fill } : rest)),
    [isFilled, showErrorDemo]
  );
  const builtTheme: BuiltTheme = useMemo(
    () => buildTheme(themeChoice),
    [themeChoice]
  );
  const localeOption: LocaleOption = LOCALES[localeIndex] ?? LOCALES[0]!;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Keep the context stable: a new value restarts loading. Each widget then
  // loads independently after the first render, so cards fill in one by one.
  const shopContext: ShopContext = useMemo(
    () => ({
      shopName: 'Demo Shop',
      currency: localeOption.currency,
      locale: localeOption.locale,
      refreshCount,
    }),
    [localeOption.currency, localeOption.locale, refreshCount]
  );
  // The option values each viewer chose live in the layout; this hands them
  // to the providers (and sends the defaults back after a Reset).
  // Clones are widgets too: add them to the definitions so they load (through
  // their original's provider) and get their own option values.
  const allDefinitions: readonly WidgetDefinition[] = useMemo(
    () =>
      withClones(activeDefinitions, stored.layout, { overrideLocks: isAdmin }),
    [activeDefinitions, stored.layout.clones, isAdmin]
  );
  const optionValues = useMemo(
    () =>
      optionValuesFromLayout(allDefinitions, stored.layout, {
        overrideLocks: isAdmin,
      }),
    [allDefinitions, stored.layout, isAdmin]
  );
  // Views the provider supplies (Revenue's Trend) are loaded when chosen.
  const viewValues = useMemo(
    () =>
      viewValuesFromLayout(allDefinitions, stored.layout, {
        overrideLocks: isAdmin,
      }),
    [allDefinitions, stored.layout, isAdmin]
  );
  // Dashboard-level filters belong to the app (here: state). Only the widgets
  // that name a filter reload when it changes.
  const filterState = useDashboardFilters(dashboardFilters);
  // Stable, so it never restarts anything; one card stands for the feed.
  const handleStreamStatus = useCallback(
    (key: string, status: StreamStatus): void => {
      if (key === 'live-orders') setFeedStatus(status);
    },
    []
  );
  // loadWhen 'visible': a widget loads the first time its card is on screen,
  // so the other pages cost nothing until they are shown, and `release` can
  // drop the data of pages the viewer left far behind (see below).
  const { widgets, refresh, release, gridRef } = useWidgets(
    allDefinitions,
    widgetProviders,
    shopContext,
    {
      loadWhen: 'visible',
      // The Live feed page's cards are fed by streams (a key with a stream
      // never calls its provider). The feed pushes ten messages a second;
      // minIntervalMs shows at most one per second per card.
      streams: liveStreams,
      minIntervalMs: LIVE_MIN_INTERVAL_MS,
      onStreamStatus: handleStreamStatus,
      optionValues,
      viewValues,
      filters: dashboardFilters,
      filterValues: filterState.values,
    }
  );
  // With five pages, a page two away from the one in view is released: its
  // payloads are dropped and it loads again when the viewer returns to it.
  const pageInView: string | undefined =
    stored.activePage ?? pageList(stored.layout)[0]?.key;
  useEffect(() => {
    if (pageInView === undefined) return;
    release(farPageWidgetKeys(allDefinitions, stored.layout, pageInView, 1));
  }, [release, allDefinitions, stored.layout, pageInView]);

  // The open detail view lives in the URL (?widget=recent-orders&sort=c2:desc),
  // beside the tab in the hash. The query string is the state: it is parsed
  // against all the widgets, clones included, so a link to a clone works once
  // the layout has loaded. Opening and closing add history entries (Back
  // closes the dialog); searching, sorting and paging replace the entry.
  const [search, setSearch] = useState<string>(window.location.search);
  const detail: DetailLink | null = useMemo(() => {
    const parsed = parseDetailLink(search, allDefinitions);
    if (!parsed.ok) {
      console.warn(parsed.error);
      return null;
    }
    return parsed.value ?? null;
  }, [search, allDefinitions]);
  function handleDetailChange(
    next: DetailLink | null,
    reason: 'open' | 'query' | 'close'
  ): void {
    const query: string = withDetailLink(window.location.search, next);
    const url = `${window.location.pathname}${query === '' ? '' : `?${query}`}${window.location.hash}`;
    if (reason === 'query') window.history.replaceState(null, '', url);
    else window.history.pushState(null, '', url);
    setSearch(window.location.search);
  }
  useEffect(() => {
    function handlePopState(): void {
      setSearch(window.location.search);
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // The data behind each card's "View" button, loaded only when it is opened.
  const loadDetail: DetailLoader = useCallback(
    (definition, { signal, query }) =>
      loadWidgetDetail(
        definition.sourceKey ?? definition.key,
        localeOption,
        signal,
        query
      ),
    [localeOption]
  );

  // Server-mode detail views hold one page, so their Download CSV button asks
  // for every row that matches the search and filters instead.
  const exportDetail = useCallback(
    (request: DetailExportRequest) =>
      loadWidgetDetail(
        request.widgetKey,
        localeOption,
        new AbortController().signal,
        request.query
      ),
    [localeOption]
  );

  function handleTabChange(tabId: string): void {
    setActiveTab(tabId);
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}#${tabId}`
    );
  }

  useEffect(() => {
    function handleHashChange(): void {
      setActiveTab(readTabFromHash());
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // A tab's introduction opens shortly after the tab first shows, once per page
  // load. Closing it keeps it closed until the page is loaded again; the info
  // button opens it on demand.
  useEffect(() => {
    if (TAB_INTROS[activeTab] === undefined || introsShown.has(activeTab)) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      introsShown.add(activeTab);
      setIntroTab(activeTab);
    }, INTRO_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [activeTab]);

  function handleRefresh(): void {
    setRefreshCount((count) => count + 1);
  }

  function handleToggleOutage(): void {
    setSimulatedOutage(!outage);
    setOutage(!outage);
  }

  function handleThemeChange(next: ThemeChoice): void {
    setThemeChoice(next);
    storeThemeChoice(next);
  }

  function handleTogglePages(): void {
    stored.setLayout(hasPages ? EMPTY_LAYOUT : PAGED_LAYOUT);
  }

  const iconButtonClass: string =
    'flex size-9 items-center justify-center rounded-md border border-brand-200 bg-white text-brand-700 shadow-sm hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 dark:border-brand-700 dark:bg-brand-900 dark:text-brand-100 dark:hover:bg-brand-800';

  const tabs: readonly TabDefinition[] = [
    {
      id: 'dashboard',
      label: 'Interactive dashboard',
      panel: (
        <Section
          id="dashboard"
          title={TAB_INTROS['dashboard']?.title ?? 'Interactive dashboard'}
          hideHeading
        >
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className={iconButtonClass}
              aria-haspopup="dialog"
              aria-label="Settings"
              title="Settings"
              onClick={() => setSettingsOpen(true)}
            >
              <GearIcon />
            </button>
            <button
              type="button"
              className={iconButtonClass}
              aria-label="Refresh data"
              title="Refresh data"
              onClick={handleRefresh}
            >
              <RefreshIcon />
            </button>
            <button
              type="button"
              className={iconButtonClass}
              aria-haspopup="dialog"
              aria-label="About this page"
              title="About this page"
              onClick={() => setIntroTab('dashboard')}
            >
              <InfoIcon />
            </button>
            <ToggleSwitch
              label="Administrator"
              title="Administrator: may change locked widgets"
              checked={isAdmin}
              onChange={setIsAdmin}
            />
          </div>
          <StorageNotice stored={stored} />
          <SettingsDialog
            open={settingsOpen}
            title="Settings"
            onClose={() => setSettingsOpen(false)}
          >
            <fieldset className="mb-5">
              <legend className="mb-2 text-sm font-semibold text-brand-700 dark:text-brand-200">
                Demo options
              </legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <ToggleSwitch
                  label="Pages"
                  hint="Five pages with a page bar, or one page."
                  checked={hasPages}
                  onChange={handleTogglePages}
                />
                <ToggleSwitch
                  label="Fill widgets"
                  hint="Cards stretch to fill free space in their row."
                  checked={isFilled}
                  onChange={setIsFilled}
                />
                <ToggleSwitch
                  label="Error demo"
                  hint="Adds a widget whose provider fails."
                  checked={showErrorDemo}
                  onChange={setShowErrorDemo}
                />
                <ToggleSwitch
                  label="Simulate outage"
                  hint="Refreshing Revenue, Refund rate, Revenue by month or an API adapter card fails, and the live feed drops."
                  checked={outage}
                  onChange={handleToggleOutage}
                />
              </div>
              <label className="mt-4 flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">Edit controls</span>
                <select
                  value={editMode}
                  onChange={(event) =>
                    setEditMode(
                      event.target.value === 'toggle' ? 'toggle' : 'always'
                    )
                  }
                  className="rounded-md border border-brand-200 bg-white px-2 py-1.5 dark:border-brand-700 dark:bg-brand-900"
                >
                  <option value="toggle">Behind Customize</option>
                  <option value="always">Always shown</option>
                </select>
              </label>
            </fieldset>
            <fieldset className="mb-5">
              <legend className="mb-2 text-sm font-semibold text-brand-700 dark:text-brand-200">
                Mode
              </legend>
              <div className="flex gap-4 text-sm">
                {(['light', 'dark'] as const).map((mode) => (
                  <label key={mode} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="color-mode"
                      value={mode}
                      checked={theme === mode}
                      onChange={() => setTheme(mode)}
                    />
                    {mode === 'light' ? 'Light' : 'Dark'}
                  </label>
                ))}
              </div>
            </fieldset>
            <ThemePicker
              choice={themeChoice}
              error={builtTheme.ok ? null : builtTheme.error}
              warnings={builtTheme.ok ? builtTheme.warnings : []}
              onChange={handleThemeChange}
            />
            <label className="mb-5 flex items-center gap-2 text-sm">
              Locale
              <select
                value={localeIndex}
                onChange={(event) => setLocaleIndex(Number(event.target.value))}
                className="rounded-md border border-brand-200 bg-white px-2 py-1.5 dark:border-brand-700 dark:bg-brand-900"
              >
                {LOCALES.map((option, index) => (
                  <option key={option.locale} value={index}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </SettingsDialog>
          {pageInView === 'live' && feedStatus !== null ? (
            <p role="status" className="mb-3 text-sm">
              Live feed: {FEED_STATUS_TEXT[feedStatus]} (
              {FEED_MESSAGES_PER_SECOND} messages a second, shown once a
              second).
            </p>
          ) : null}
          <div ref={gridRef}>
            <WidgetSettingsProvider
              locale={localeOption.locale}
              linkTarget="_blank"
              formatters={CELL_FORMATTERS}
              onFormatterError={reportFormatterProblem}
            >
              <Dashboard
                widgets={widgets}
                layout={stored.layout}
                onLayoutChange={stored.setLayout}
                defaultLayout={PAGED_LAYOUT}
                {...(stored.activePage === undefined
                  ? {}
                  : { activePage: stored.activePage })}
                onActivePageChange={stored.setActivePage}
                backup={stored.backup}
                onBackup={stored.setBackup}
                editMode={editMode}
                draggable
                filters={dashboardFilters}
                filterValues={filterState.values}
                onFilterChange={filterState.setValues}
                {...(builtTheme.ok && builtTheme.styles !== null
                  ? { theme: builtTheme.styles }
                  : {})}
                overrideLocks={isAdmin}
                onRetry={refresh}
                freshness
                onRefresh={refresh}
                exportFormats={['csv', 'svg', 'png']}
                onExportError={reportExportProblem}
                loadDetail={loadDetail}
                onExportDetail={exportDetail}
                detail={detail}
                onDetailChange={handleDetailChange}
              />
            </WidgetSettingsProvider>
          </div>
        </Section>
      ),
    },
    {
      id: 'transports',
      label: 'Transports',
      panel: (
        <Section
          id="transports"
          title={TAB_INTROS['transports']?.title ?? 'Transports'}
          hideHeading
        >
          <div className="mb-4 flex items-center gap-3">
            <button
              type="button"
              className={iconButtonClass}
              aria-haspopup="dialog"
              aria-label="About this page"
              title="About this page"
              onClick={() => setIntroTab('transports')}
            >
              <InfoIcon />
            </button>
          </div>
          <Transports context={shopContext} />
        </Section>
      ),
    },
    {
      id: 'builder',
      label: 'Widget Builder',
      panel: (
        <Section
          id="builder"
          title={TAB_INTROS['builder']?.title ?? 'Widget Builder'}
          hideHeading
        >
          <div className="mb-4 flex items-center gap-3">
            <button
              type="button"
              className={iconButtonClass}
              aria-haspopup="dialog"
              aria-label="About this page"
              title="About this page"
              onClick={() => setIntroTab('builder')}
            >
              <InfoIcon />
            </button>
          </div>
          <WidgetBuilder
            context={shopContext}
            theme={
              builtTheme.ok && builtTheme.styles !== null
                ? builtTheme.styles
                : undefined
            }
          />
        </Section>
      ),
    },
    { id: 'overview', label: 'Overview', panel: <Overview /> },
  ];

  return (
    <div>
      <CollapsingHeader
        title="Dashboard Widgets Toolkit"
        details={
          <div className="mt-1 flex flex-col gap-x-6 gap-y-1 text-sm sm:flex-row sm:items-baseline sm:justify-between">
            <p className="text-brand-100">
              Typed widgets, validated JSON payloads and accessible React
              renderers.
            </p>
            <p className="flex shrink-0 gap-4">
              <a
                className="font-medium text-accent-400 underline"
                href="https://github.com/RichardMcQuiston01/dashboard-widgets-toolkit"
                target="_blank"
                rel="noopener noreferrer"
              >
                Package on GitHub
              </a>
              <a
                className="font-medium text-accent-400 underline"
                href="https://github.com/RichardMcQuiston01/dashboard-widgets-toolkit-demo"
                target="_blank"
                rel="noopener noreferrer"
              >
                Demo source
              </a>
            </p>
          </div>
        }
        nav={
          <TabList
            tabs={tabs}
            activeId={activeTab}
            onChange={handleTabChange}
          />
        }
      />

      <main className="mx-auto max-w-6xl px-4 pt-8 pb-16 sm:px-6">
        <TabPanels tabs={tabs} activeId={activeTab} />
      </main>

      <Footer />
      <BackToTop />
      <ValidationLauncher />
      <DonateCard />
      <SettingsDialog
        open={introTab !== null}
        title={introTab === null ? '' : (TAB_INTROS[introTab]?.title ?? '')}
        closeLabel="Close introduction"
        onClose={() => setIntroTab(null)}
      >
        {introTab === null || TAB_INTROS[introTab] === undefined ? null : (
          <div className="max-w-3xl space-y-4 text-sm text-slate-700 dark:text-slate-300">
            <p className="text-base">{TAB_INTROS[introTab].lead}</p>
            {TAB_INTROS[introTab].sections.map((section) => (
              <section key={section.heading}>
                <h3 className="mb-1 text-sm font-semibold text-brand-700 dark:text-brand-200">
                  {section.heading}
                </h3>
                <ul className="list-disc space-y-1 pl-5 marker:text-brand-400">
                  {section.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </SettingsDialog>
    </div>
  );
}
