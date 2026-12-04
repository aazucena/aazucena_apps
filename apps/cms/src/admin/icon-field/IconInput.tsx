import * as React from 'react';
import {
  Box,
  Button,
  Field,
  Flex,
  Loader,
  Radio,
  TextInput,
  Typography,
} from '@strapi/design-system';
import { getFetchClient } from '@strapi/strapi/admin';
import type { IconEntry, IconManifest } from '../../icon-field/shared/types';
import {
  describeStoredValue,
  entryFor,
  filterTiles,
  groupIcons,
  nameFor,
  nextIndex,
  pickerView,
  summaryState,
  type IconStyle,
  type IconTile,
  type LoadState,
  type SourceFilter,
} from './picker';

const MAIN_PATH = '/icon-field/icons';
const BRAND_PATH = '/icon-field/icons/brands';
const PAGE_SIZE = 120;

type ListPath = typeof MAIN_PATH | typeof BRAND_PATH;

type ListCache = {
  promise: Promise<IconEntry[]> | null;
  icons: IconEntry[] | null;
  tiles: IconTile[];
  byName: Map<string, IconEntry>;
  byGroup: Map<string, IconTile>;
};

function emptyCache(): ListCache {
  return { promise: null, icons: null, tiles: [], byName: new Map(), byGroup: new Map() };
}

// Each list is fetched at most once per admin session and shared by every icon input on the page.
const cache: Record<ListPath, ListCache> = {
  [MAIN_PATH]: emptyCache(),
  [BRAND_PATH]: emptyCache(),
};

function loadList(path: ListPath): Promise<IconEntry[]> {
  const entry = cache[path];
  if (entry.icons) return Promise.resolve(entry.icons);
  if (!entry.promise) {
    // `getFetchClient`, not `useFetchClient`: the hook aborts its requests when its component
    // unmounts, which would fail this shared request for every other input still waiting on it.
    entry.promise = getFetchClient()
      .get<IconManifest>(path)
      .then(({ data }) => {
        if (!data || !Array.isArray(data.icons)) throw new Error('The response has no icon list.');
        entry.icons = data.icons;
        entry.tiles = groupIcons(data.icons);
        entry.byName = new Map(data.icons.map((icon) => [icon.name, icon]));
        entry.byGroup = new Map(entry.tiles.map((tile) => [tile.group, tile]));
        return data.icons;
      })
      .catch((error: unknown) => {
        entry.promise = null; // so Retry fetches again
        throw error;
      });
  }
  return entry.promise;
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'Unknown error';
}

type ListState = { status: 'idle' } | LoadState;

function useIconList(path: ListPath, wanted: boolean): { state: ListState; retry: () => void } {
  const [state, setState] = React.useState<ListState>(() => {
    const icons = cache[path].icons;
    return icons ? { status: 'ready', icons } : { status: 'idle' };
  });
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    if (!wanted) return undefined;
    const ready = cache[path].icons;
    if (ready) {
      setState({ status: 'ready', icons: ready });
      return undefined;
    }
    let active = true;
    setState({ status: 'loading' });
    loadList(path).then(
      (icons) => active && setState({ status: 'ready', icons }),
      (error: unknown) => active && setState({ status: 'error', message: messageOf(error) })
    );
    return () => {
      active = false;
    };
  }, [path, wanted, attempt]);

  const retry = React.useCallback(() => setAttempt((n) => n + 1), []);
  return { state, retry };
}

/**
 * Draws a manifest SVG. Safe to inject: the markup comes from our own generated manifest
 * (rendered from the icon packages at build time and served by an admin-only route), never from
 * editor input. Hidden from assistive tech; the option or summary around it carries the name.
 */
function IconSvg({ svg }: { svg: string }) {
  return (
    <span
      aria-hidden="true"
      style={{ display: 'inline-flex', width: 24, height: 24, flexShrink: 0 }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

function ErrorPanel({
  what,
  message,
  onRetry,
}: {
  what: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <Box
      role="alert"
      background="danger100"
      borderColor="danger200"
      borderStyle="solid"
      borderWidth="1px"
      hasRadius
      padding={3}
    >
      <Flex gap={3} justifyContent="space-between" wrap="wrap">
        <Typography textColor="danger700">
          Could not load the {what}: {message}
        </Typography>
        <Button variant="secondary" size="S" onClick={onRetry}>
          Retry
        </Button>
      </Flex>
    </Box>
  );
}

function Loading({ what }: { what: string }) {
  return (
    <Flex gap={2} padding={2}>
      <Loader small>Loading</Loader>
      <Typography textColor="neutral600">Loading {what}…</Typography>
    </Flex>
  );
}

type IconInputProps = {
  name: string;
  value?: unknown;
  onChange: (event: { target: { name: string; value: string | null; type: string } }) => void;
  label?: React.ReactNode;
  labelAction?: React.ReactNode;
  hint?: React.ReactNode;
  required?: boolean;
  disabled?: boolean;
  error?: string;
};

const SOURCES: { value: SourceFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'mynaui', label: 'Mynaui' },
  { value: 'custom', label: 'Custom' },
  { value: 'simple-icons', label: 'Brands' },
];

function IconInput({
  name,
  value,
  onChange,
  label,
  labelAction,
  hint,
  required,
  disabled,
  error,
}: IconInputProps) {
  const uid = React.useId();
  const panelId = `${uid}-panel`;
  // Field.Root gives the label `id="${fieldId}-label"` and `htmlFor={fieldId}`, which targets the trigger.
  const fieldId = `${uid}-field`;
  const labelId = `${fieldId}-label`;
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const listRef = React.useRef<HTMLDivElement>(null);

  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [source, setSource] = React.useState<SourceFilter>('all');
  const [style, setStyle] = React.useState<IconStyle>('regular');
  const [limit, setLimit] = React.useState(PAGE_SIZE);
  const [activeIndex, setActiveIndex] = React.useState(-1);
  const deferredQuery = React.useDeferredValue(query);

  const main = useIconList(MAIN_PATH, true);
  const storedName = typeof value === 'string' ? value.trim() : '';
  const looksLikeName =
    storedName !== '' && !storedName.startsWith('<') && !storedName.startsWith('{');
  // A stored brand name (`SiGithub`) is only in the brand list, so load it to describe the value.
  const valueNeedsBrands =
    main.state.status === 'ready' && looksLikeName && !cache[MAIN_PATH].byName.has(storedName);
  const brandsWanted =
    source === 'simple-icons' ||
    (source === 'all' && deferredQuery.trim() !== '') ||
    valueNeedsBrands;
  const brands = useIconList(BRAND_PATH, brandsWanted);

  const names = React.useMemo(
    () => new Set([...cache[MAIN_PATH].byName.keys(), ...cache[BRAND_PATH].byName.keys()]),
    [main.state.status, brands.state.status]
  );
  const stored = describeStoredValue(value, names);
  const storedEntry =
    stored.kind === 'known'
      ? (cache[MAIN_PATH].byName.get(stored.name) ?? cache[BRAND_PATH].byName.get(stored.name))
      : undefined;

  const tiles = React.useMemo(() => {
    const mainTiles = main.state.status === 'ready' ? cache[MAIN_PATH].tiles : [];
    const brandTiles = brands.state.status === 'ready' ? cache[BRAND_PATH].tiles : [];
    const pool =
      source === 'simple-icons'
        ? brandTiles
        : source === 'all'
          ? [...mainTiles, ...brandTiles]
          : mainTiles;
    return filterTiles(pool, { query: deferredQuery, source });
  }, [main.state.status, brands.state.status, source, deferredQuery]);
  const visible = tiles.slice(0, limit);

  React.useEffect(() => {
    setLimit(PAGE_SIZE);
    setActiveIndex(-1);
  }, [deferredQuery, source]);

  React.useEffect(() => {
    if (activeIndex < 0) return;
    document.getElementById(`${uid}-opt-${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, uid]);

  const emit = (next: string | null) => onChange({ target: { name, value: next, type: 'text' } });

  const tileOf = (entry: IconEntry | undefined) =>
    entry &&
    (cache[MAIN_PATH].byGroup.get(entry.group) ?? cache[BRAND_PATH].byGroup.get(entry.group));

  const isSelected = (tile: IconTile) =>
    storedName !== '' && (tile.regular?.name === storedName || tile.solid?.name === storedName);

  const openPanel = () => {
    if (storedEntry) setStyle(storedEntry.style);
    setOpen(true);
  };

  const closePanel = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const select = (tile: IconTile, index: number) => {
    setActiveIndex(index);
    emit(nameFor(tile, style));
  };

  // The style switch also moves the current value to the other style of its shape, when it has one.
  const changeStyle = (next: IconStyle) => {
    setStyle(next);
    const tile = tileOf(storedEntry);
    if (tile?.regular && tile.solid && storedName !== nameFor(tile, next))
      emit(nameFor(tile, next));
  };

  const columns = () => {
    const items = listRef.current?.querySelectorAll<HTMLElement>('[role="option"]');
    if (!items || items.length === 0) return 1;
    const top = items[0]!.offsetTop;
    let count = 0;
    while (count < items.length && items[count]!.offsetTop === top) count++;
    return count;
  };

  const onListKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if ((event.key === 'Enter' || event.key === ' ') && activeIndex >= 0) {
      event.preventDefault();
      const tile = visible[activeIndex];
      if (tile) select(tile, activeIndex);
      return;
    }
    const next = nextIndex(activeIndex, event.key, visible.length, columns());
    if (next !== null) {
      event.preventDefault();
      setActiveIndex(next);
    }
  };

  const onListFocus = () => {
    if (activeIndex >= 0 || visible.length === 0) return;
    const selected = visible.findIndex(isSelected);
    setActiveIndex(selected >= 0 ? selected : 0);
  };

  const onPanelKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closePanel();
    }
  };

  const onSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && visible.length > 0) {
      event.preventDefault();
      listRef.current?.focus();
    }
  };

  const mainView = main.state.status === 'idle' ? 'loading' : pickerView(main.state);
  const brandView = brands.state.status === 'idle' ? null : pickerView(brands.state);
  const brandsShown = source === 'simple-icons' || (source === 'all' && brandsWanted);
  const gridReady = source === 'simple-icons' ? brandView === 'grid' : mainView === 'grid';

  const summaryKind = summaryState(value, { mainView, brandView, names });
  const retryCheck = mainView === 'error' ? main.retry : brands.retry;
  const rawText = typeof value === 'string' ? value : String(value ?? '');

  let summary: React.ReactNode;
  if (summaryKind === 'empty') {
    summary = <Typography textColor="neutral600">No icon selected</Typography>;
  } else if (summaryKind === 'legacy') {
    summary = <Typography textColor="warning700">legacy icon, please re-pick</Typography>;
  } else if (summaryKind === 'known' && stored.kind === 'known') {
    summary = (
      <Flex gap={2}>
        {storedEntry && <IconSvg svg={storedEntry.svg} />}
        <Typography fontWeight="bold">{stored.name}</Typography>
      </Flex>
    );
  } else if (summaryKind === 'checking') {
    summary = <Typography textColor="neutral600">{rawText} (checking…)</Typography>;
  } else if (summaryKind === 'unverified') {
    summary = (
      <Flex gap={2} wrap="wrap">
        <Typography textColor="warning700">{rawText} (could not check the icon list)</Typography>
        <Button variant="secondary" size="S" onClick={retryCheck}>
          Retry
        </Button>
      </Flex>
    );
  } else {
    summary = <Typography textColor="danger600">unknown icon: {rawText}</Typography>;
  }

  return (
    <Field.Root name={name} id={fieldId} error={error} hint={hint} required={required}>
      <Flex direction="column" alignItems="stretch" gap={1}>
        <Field.Label action={labelAction}>{label}</Field.Label>
        <Box
          background="neutral0"
          borderColor="neutral200"
          borderStyle="solid"
          borderWidth="1px"
          hasRadius
          padding={3}
        >
          <Flex gap={3} justifyContent="space-between" wrap="wrap">
            <Box aria-live="polite">{summary}</Box>
            <Flex gap={2}>
              {stored.kind !== 'empty' && !disabled && (
                <Button
                  variant="ghost"
                  size="S"
                  onClick={() => emit(null)}
                  aria-labelledby={`${uid}-clear-text ${labelId}`}
                >
                  <span id={`${uid}-clear-text`}>Clear</span>
                </Button>
              )}
              <Button
                ref={triggerRef}
                id={fieldId}
                // Name: the button text plus the field label ("Change icon Icon"), so several icon
                // fields in one entry stay distinguishable.
                aria-labelledby={`${uid}-trigger-text ${labelId}`}
                aria-describedby={
                  typeof error === 'string' && error
                    ? `${fieldId}-error`
                    : hint
                      ? `${fieldId}-hint`
                      : undefined
                }
                variant="tertiary"
                size="S"
                disabled={disabled}
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => (open ? closePanel() : openPanel())}
              >
                <span id={`${uid}-trigger-text`}>
                  {open ? 'Close' : stored.kind === 'empty' ? 'Choose icon' : 'Change icon'}
                </span>
              </Button>
            </Flex>
          </Flex>
        </Box>

        {open && (
          <Box
            id={panelId}
            onKeyDown={onPanelKeyDown}
            background="neutral0"
            borderColor="neutral200"
            borderStyle="solid"
            borderWidth="1px"
            hasRadius
            padding={3}
          >
            <Flex direction="column" alignItems="stretch" gap={3}>
              <Flex gap={4} wrap="wrap" alignItems="center">
                <Box grow={1}>
                  <Field.Root name={`${name}-icon-search`} id={`${uid}-search`}>
                    <TextInput
                      aria-label="Search icons"
                      placeholder="Search icons"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      onKeyDown={onSearchKeyDown}
                      autoFocus
                    />
                  </Field.Root>
                </Box>
                <Flex gap={2}>
                  <Typography variant="pi" textColor="neutral600" id={`${uid}-style`}>
                    Style
                  </Typography>
                  <Radio.Group
                    aria-labelledby={`${uid}-style`}
                    orientation="horizontal"
                    value={style}
                    onValueChange={(next) => changeStyle(next as IconStyle)}
                    style={{ flexDirection: 'row' }}
                  >
                    <Radio.Item value="regular">Regular</Radio.Item>
                    <Radio.Item value="solid">Solid</Radio.Item>
                  </Radio.Group>
                </Flex>
              </Flex>
              <Flex gap={2} wrap="wrap">
                <Typography variant="pi" textColor="neutral600" id={`${uid}-source`}>
                  Source
                </Typography>
                <Radio.Group
                  aria-labelledby={`${uid}-source`}
                  orientation="horizontal"
                  value={source}
                  onValueChange={(next) => setSource(next as SourceFilter)}
                  style={{ flexDirection: 'row', flexWrap: 'wrap' }}
                >
                  {SOURCES.map((option) => (
                    <Radio.Item key={option.value} value={option.value}>
                      {option.label}
                    </Radio.Item>
                  ))}
                </Radio.Group>
              </Flex>

              {source !== 'simple-icons' && main.state.status === 'error' && (
                <ErrorPanel what="icon list" message={main.state.message} onRetry={main.retry} />
              )}
              {brandsShown && brandView === 'error' && brands.state.status === 'error' && (
                <ErrorPanel
                  what="brand list"
                  message={brands.state.message}
                  onRetry={brands.retry}
                />
              )}
              {mainView === 'loading' && source !== 'simple-icons' && <Loading what="icons" />}
              {brandsShown && brandView === 'loading' && <Loading what="brands" />}

              {gridReady && (
                <>
                  <Typography variant="pi" textColor="neutral600" aria-live="polite">
                    {tiles.length === 0
                      ? deferredQuery.trim()
                        ? `No icons match “${deferredQuery.trim()}”`
                        : 'No icons'
                      : `Showing ${visible.length.toLocaleString()} of ${tiles.length.toLocaleString()}`}
                  </Typography>
                  {visible.length > 0 && (
                    <div
                      ref={listRef}
                      role="listbox"
                      aria-label="Icons"
                      tabIndex={0}
                      aria-activedescendant={
                        activeIndex >= 0 ? `${uid}-opt-${activeIndex}` : undefined
                      }
                      onKeyDown={onListKeyDown}
                      onFocus={onListFocus}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(88px, 1fr))',
                        gap: 8,
                        maxHeight: 360,
                        overflowY: 'auto',
                        padding: 2,
                      }}
                    >
                      {visible.map((tile, index) => {
                        const tileName = nameFor(tile, style);
                        const selected = isSelected(tile);
                        const active = index === activeIndex;
                        return (
                          <Box
                            key={`${tile.source}:${tile.group}`}
                            id={`${uid}-opt-${index}`}
                            role="option"
                            aria-selected={selected}
                            aria-label={tileName}
                            title={tileName}
                            onClick={() => select(tile, index)}
                            background={selected ? 'primary100' : 'neutral0'}
                            borderColor={
                              active ? 'primary600' : selected ? 'primary200' : 'neutral150'
                            }
                            borderStyle="solid"
                            borderWidth={active ? '2px' : '1px'}
                            hasRadius
                            padding={2}
                            cursor="pointer"
                            color="neutral800"
                          >
                            <Flex direction="column" gap={1} alignItems="center">
                              <IconSvg svg={entryFor(tile, style).svg} />
                              <Typography
                                variant="pi"
                                textColor="neutral600"
                                ellipsis
                                style={{ maxWidth: '100%' }}
                              >
                                {tileName}
                              </Typography>
                            </Flex>
                          </Box>
                        );
                      })}
                    </div>
                  )}
                  {visible.length < tiles.length && (
                    <Box>
                      <Button
                        variant="secondary"
                        size="S"
                        onClick={() => setLimit((n) => n + PAGE_SIZE)}
                      >
                        Show more
                      </Button>
                    </Box>
                  )}
                </>
              )}
            </Flex>
          </Box>
        )}
        <Field.Hint />
        <Field.Error />
      </Flex>
    </Field.Root>
  );
}

export default IconInput;
