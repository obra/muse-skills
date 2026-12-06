// Browser-side interactive Meta map for generated Muse web artifacts.
//
// The map mounts when this component's own container renders, whatever the
// page rendered before it (a loading screen, a closed panel), and it mounts
// with no places too, showing an empty map until there are some. A map set up
// in a page-level effect keyed on its data does neither: when that effect runs
// while a loading screen hides the container, it finds no element and does not
// run again until the data changes, so a reader opening an empty Space sees no
// map at all.
//
// The two runtime imports below are the artifact map runtime's build output,
// which ts-runtime/build.mjs copies into dist/ beside this module.

import "./hatch-maps.js";
import "./hatch-maps.css";
import {
  createElement,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
} from "react";

export interface MapViewerPlace {
  /** Display label, rendered beside the pin when it survives collision. */
  label: string;
  lat: number;
  lng: number;
}

export interface MapViewerProps {
  /** Pins. Omit or pass none for an empty map. */
  places?: MapViewerPlace[];
  /** Data overlays, passed through to the map control's `overlays`. */
  overlays?: unknown[];
  baseStyle?: "light" | "dark" | "grayscale";
  /** Fixed camera. Omit to frame the places; with no places the map shows the world. */
  center?: { lat: number; lng: number };
  zoom?: number;
  /** Custom pin content. Escape any source text inserted as HTML. */
  marker?: (place: MapViewerPlace, index: number, selected: boolean) => string | HTMLElement;
  /**
   * Hover text for the features under the cursor. Plain text only: the map
   * control renders it with its own copy of React, so a component, and above
   * all one that uses hooks, would fail there.
   */
  tooltip?: (feature: unknown) => string;
  /**
   * Called with a clicked pin's index into `places`, or `null` for a click off
   * the pins. Without it, `selectedIndex` alone decides which pin is
   * highlighted, and clicks on the map do not change it.
   */
  onSelectPlace?: (index: number | null) => void;
  /** The pin to highlight, matching a selected row; `null` clears it. */
  selectedIndex?: number | null;
  /** Shows the page's replacement when the map cannot run: the stored static map and place list, or a table. */
  onUnavailable: () => void;
  /**
   * Size the map itself here, not only a wrapper around it: a map with no
   * resolved height draws nothing, and `onUnavailable` does not run.
   */
  className?: string;
  style?: CSSProperties;
}

interface MapHandle {
  destroy: () => void;
  selectPlace: (index: number | null) => void;
}

interface HatchMapsRuntime {
  isMetaMapSupported: () => { supported: boolean };
  mountMap: (container: HTMLElement, options: Record<string, unknown>) => MapHandle;
}

const EMPTY_CENTER = { lat: 20, lng: 0 };
const EMPTY_ZOOM = 1.5;

function runtime(): HatchMapsRuntime | undefined {
  return (globalThis as { HatchMaps?: HatchMapsRuntime }).HatchMaps;
}

/**
 * Render an interactive Meta map inside a generated Muse web artifact.
 *
 * Render it where the map belongs, from the page's first render: it mounts
 * the map from its own container, so it appears whenever the component
 * renders, and with no places it shows an empty map rather than nothing.
 * Do not mount the map yourself from a page-level effect, which runs before a
 * loading screen's container exists and does not run again until the data
 * changes. The component includes the map control and its stylesheet.
 * Changing a place's `label`, `lat` or `lng`, or `overlays`, `baseStyle`,
 * `center` or `zoom`, redraws it; other fields on the places and new callback
 * functions do not.
 */
export function MapViewer(props: MapViewerProps): ReactElement {
  const { places = [], overlays, baseStyle = "light", center, zoom, selectedIndex = null } = props;
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const handle = useRef<MapHandle | null>(null);
  // Callbacks change identity every render; reading them through a ref keeps
  // them current without remounting the map.
  const callbacks = useRef(props);
  callbacks.current = props;
  const selected = useRef(selectedIndex);
  selected.current = selectedIndex;

  const empty = places.length === 0;
  // Pages pass their own rows as places, so only the fields the map draws
  // count. Overlays can carry megabytes of geometry, so their key is computed
  // once per overlays value rather than on every render.
  const overlaysKey = useMemo(() => JSON.stringify(overlays ?? null), [overlays]);
  const placesKey = JSON.stringify(places.map((p) => [p.label, p.lat, p.lng]));
  const optionsKey = JSON.stringify([
    baseStyle,
    center ?? null,
    zoom ?? null,
    Boolean(props.marker),
    Boolean(props.tooltip),
  ]);
  const dataKey = `${placesKey}\n${optionsKey}\n${overlaysKey}`;

  useEffect(() => {
    if (!container) return;
    let cancelled = false;
    let failed = false;
    let mounted: MapHandle | null = null;
    // A failed map keeps its handle object, and selecting on it throws inside
    // the control, which would take the page down with it. Drop the handle,
    // and destroy the map outside the control's own error handling.
    const unavailable = () => {
      if (cancelled || failed) return;
      failed = true;
      const dead = mounted;
      mounted = null;
      if (handle.current === dead) handle.current = null;
      if (dead) setTimeout(() => dead.destroy(), 0);
      callbacks.current.onUnavailable();
    };
    const mount = () => {
      const maps = runtime();
      if (!maps || !maps.isMetaMapSupported().supported) {
        unavailable();
        return;
      }
      const { marker, tooltip } = callbacks.current;
      try {
        mounted = maps.mountMap(container, {
          clientId: "artifact_web",
          places,
          overlays,
          baseStyle,
          center: center ?? (empty ? EMPTY_CENTER : undefined),
          zoom: zoom ?? (empty && !center ? EMPTY_ZOOM : undefined),
          marker:
            marker &&
            ((place: MapViewerPlace, index: number, isSelected: boolean) =>
              callbacks.current.marker?.(place, index, isSelected) ?? ""),
          tooltip: tooltip && ((feature: unknown) => callbacks.current.tooltip?.(feature) ?? ""),
          // Without the page's callback, a click puts back the page's selection,
          // so the highlight stays the one `selectedIndex` names.
          onSelectPlace: (index: number | null) => {
            const onSelectPlace = callbacks.current.onSelectPlace;
            if (onSelectPlace) onSelectPlace(index);
            else handle.current?.selectPlace(selected.current);
          },
          onFatalError: unavailable,
        });
      } catch {
        unavailable();
        return;
      }
      if (failed) {
        mounted.destroy();
        mounted = null;
        return;
      }
      handle.current = mounted;
      mounted.selectPlace(selected.current);
    };
    mount();
    return () => {
      cancelled = true;
      mounted?.destroy();
      if (handle.current === mounted) handle.current = null;
    };
    // dataKey stands for every input the mount reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [container, dataKey]);

  useEffect(() => {
    handle.current?.selectPlace(selectedIndex);
  }, [selectedIndex]);

  return createElement("div", { ref: setContainer, className: props.className, style: props.style });
}
