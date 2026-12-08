/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
// The glyphs the components draw themselves, copied at weight 400 from
// spaces/icons/icons.json.gz (XMDS Outline), the same icons and weight the Muse
// web app draws for these controls. Geometry only: builder-chosen icons arrive
// as props from `@space/icons`, resolved by the artifact build.
import type { IconGlyph } from "@hatch/space-sdk/icons";

export const CloseGlyph: IconGlyph<"x", 400> = {
  name: "x",
  weight: 400,
  viewBox: "0 0 24 24",
  paths: [
    {
      d: "M17.75 5.02C18.09 4.68 18.64 4.68 18.98 5.02C19.32 5.36 19.32 5.91 18.98 6.26L13.24 12L18.98 17.75C19.32 18.09 19.32 18.64 18.98 18.98C18.64 19.32 18.09 19.32 17.75 18.98L12 13.24L6.26 18.98C5.91 19.32 5.36 19.32 5.02 18.98C4.68 18.64 4.68 18.09 5.02 17.75L10.76 12L5.02 6.26C4.68 5.91 4.68 5.36 5.02 5.02C5.36 4.68 5.91 4.68 6.26 5.02L12 10.76L17.75 5.02Z",
      fill: "currentColor"
    }
  ],
};

export const CheckGlyph: IconGlyph<"check", 400> = {
  name: "check",
  weight: 400,
  viewBox: "0 0 24 24",
  paths: [
    {
      d: "M19.8 3.98C20.09 3.59 20.63 3.51 21.02 3.8C21.41 4.08 21.49 4.63 21.2 5.02L9.7 20.52C9.55 20.74 9.3 20.86 9.03 20.87C8.77 20.88 8.51 20.77 8.34 20.57L2.34 13.57C2.02 13.2 2.06 12.65 2.43 12.34C2.8 12.02 3.35 12.06 3.66 12.43L8.95 18.6L19.8 3.98Z",
      fill: "currentColor"
    }
  ],
};

// Toolbar.Back; Hatch back buttons use the same chevron.
export const BackGlyph: IconGlyph<"chevronLeft", 400> = {
  name: "chevronLeft",
  weight: 400,
  viewBox: "0 0 24 24",
  paths: [
    {
      d: "M14.38 3.38C14.72 3.04 15.28 3.04 15.62 3.38C15.96 3.72 15.96 4.28 15.62 4.62L8.24 12L15.62 19.38C15.96 19.72 15.96 20.28 15.62 20.62C15.28 20.96 14.72 20.96 14.38 20.62L6.38 12.62C6.04 12.28 6.04 11.72 6.38 11.38L14.38 3.38Z",
      fill: "currentColor"
    }
  ],
};

// Sidebar.Toggle; Hatch's menu button uses navicon.
export const MenuGlyph: IconGlyph<"navicon", 400> = {
  name: "navicon",
  weight: 400,
  viewBox: "0 0 24 24",
  paths: [
    {
      d: "M21.5 17.13C21.98 17.13 22.38 17.52 22.38 18C22.38 18.48 21.98 18.88 21.5 18.88H2.5C2.02 18.88 1.63 18.48 1.63 18C1.63 17.52 2.02 17.13 2.5 17.13H21.5Z",
      fill: "currentColor"
    },
    {
      d: "M21.5 11.13C21.98 11.13 22.38 11.52 22.38 12C22.38 12.48 21.98 12.88 21.5 12.88H2.5C2.02 12.88 1.63 12.48 1.63 12C1.63 11.52 2.02 11.13 2.5 11.13H21.5Z",
      fill: "currentColor"
    },
    {
      d: "M21.5 5.13C21.98 5.13 22.38 5.52 22.38 6C22.38 6.48 21.98 6.88 21.5 6.88H2.5C2.02 6.88 1.63 6.48 1.63 6C1.63 5.52 2.02 5.13 2.5 5.13H21.5Z",
      fill: "currentColor"
    }
  ],
};

// Sidebar.Search; as in Hatch's sidebar search field.
export const SearchGlyph: IconGlyph<"search", 400> = {
  name: "search",
  weight: 400,
  viewBox: "0 0 24 24",
  paths: [
    {
      d: "M10 1.13C14.9 1.13 18.88 5.1 18.88 10C18.88 12.14 18.12 14.09 16.86 15.63L21.62 20.38C21.96 20.72 21.96 21.28 21.62 21.62C21.28 21.96 20.72 21.96 20.38 21.62L15.63 16.86C14.09 18.12 12.14 18.88 10 18.88C5.1 18.88 1.13 14.9 1.13 10C1.13 5.1 5.1 1.13 10 1.13ZM10 2.88C6.06 2.88 2.88 6.06 2.88 10C2.88 13.94 6.06 17.13 10 17.13C13.94 17.13 17.13 13.94 17.13 10C17.13 6.06 13.94 2.88 10 2.88Z",
      fill: "currentColor"
    }
  ],
};

// Select and Accordion carets.
export const ChevronDownGlyph: IconGlyph<"chevronDown", 400> = {
  name: "chevronDown",
  weight: 400,
  viewBox: "0 0 24 24",
  paths: [
    {
      d: "M19.38 8.38C19.72 8.04 20.28 8.04 20.62 8.38C20.96 8.72 20.96 9.28 20.62 9.62L12.62 17.62C12.28 17.96 11.72 17.96 11.38 17.62L3.38 9.62C3.04 9.28 3.04 8.72 3.38 8.38C3.72 8.04 4.28 8.04 4.62 8.38L12 15.76L19.38 8.38Z",
      fill: "currentColor"
    }
  ],
};

// List.Item disclosure; mirrored in right-to-left layouts.
export const ChevronRightGlyph: IconGlyph<"chevronRight", 400> = {
  name: "chevronRight",
  weight: 400,
  viewBox: "0 0 24 24",
  paths: [
    {
      d: "M8.38 3.38C8.72 3.04 9.28 3.04 9.62 3.38L17.62 11.38C17.96 11.72 17.96 12.28 17.62 12.62L9.62 20.62C9.28 20.96 8.72 20.96 8.38 20.62C8.04 20.28 8.04 19.72 8.38 19.38L15.76 12L8.38 4.62C8.04 4.28 8.04 3.72 8.38 3.38Z",
      fill: "currentColor"
    }
  ],
};

// NumberField increment.
export const PlusGlyph: IconGlyph<"plus", 400> = {
  name: "plus",
  weight: 400,
  viewBox: "0 0 24 24",
  paths: [
    {
      d: "M12 3.13C12.48 3.13 12.88 3.52 12.88 4V11.12H20C20.48 11.12 20.87 11.51 20.88 12C20.88 12.48 20.48 12.87 20 12.87H12.88V20C12.88 20.48 12.48 20.88 12 20.88C11.52 20.87 11.13 20.48 11.13 20V12.87H4C3.52 12.87 3.13 12.48 3.13 12C3.13 11.51 3.52 11.12 4 11.12H11.13V4C11.13 3.52 11.52 3.13 12 3.13Z",
      fill: "currentColor"
    }
  ],
};

// NumberField decrement.
export const MinusGlyph: IconGlyph<"minus", 400> = {
  name: "minus",
  weight: 400,
  viewBox: "0 0 24 24",
  paths: [
    {
      d: "M20 11.13C20.48 11.13 20.88 11.52 20.88 12C20.88 12.48 20.48 12.88 20 12.88H4C3.52 12.88 3.13 12.48 3.13 12C3.13 11.52 3.52 11.13 4 11.13H20Z",
      fill: "currentColor"
    }
  ],
};

// Toast type "success".
export const CircleCheckGlyph: IconGlyph<"circleCheck", 400> = {
  name: "circleCheck",
  weight: 400,
  viewBox: "0 0 24 24",
  paths: [
    {
      d: "M15.79 7.66C16.08 7.27 16.63 7.18 17.02 7.47C17.41 7.75 17.49 8.3 17.21 8.69L11.13 17.02C10.97 17.23 10.72 17.36 10.45 17.37C10.18 17.38 9.93 17.27 9.75 17.06L6.58 13.3C6.27 12.94 6.32 12.38 6.69 12.07C7.05 11.76 7.61 11.81 7.92 12.18L10.37 15.08L15.79 7.66Z",
      fill: "currentColor"
    },
    {
      d: "M12 1.13C18.01 1.13 22.88 5.99 22.88 12C22.88 18.01 18.01 22.88 12 22.88C5.99 22.88 1.13 18.01 1.13 12C1.13 5.99 5.99 1.13 12 1.13ZM12 2.88C6.96 2.88 2.88 6.96 2.88 12C2.88 17.04 6.96 21.13 12 21.13C17.04 21.13 21.13 17.04 21.13 12C21.13 6.96 17.04 2.88 12 2.88Z",
      fill: "currentColor",
      fillRule: "evenodd",
      clipRule: "evenodd"
    }
  ],
};

// Toast type "error".
export const CircleXGlyph: IconGlyph<"circleX", 400> = {
  name: "circleX",
  weight: 400,
  viewBox: "0 0 24 24",
  paths: [
    {
      d: "M14.92 7.85C15.26 7.5 15.81 7.5 16.15 7.85C16.5 8.19 16.5 8.74 16.15 9.08L13.24 12L16.15 14.92C16.5 15.26 16.5 15.81 16.15 16.15C15.81 16.5 15.26 16.5 14.92 16.15L12 13.24L9.08 16.15C8.74 16.5 8.19 16.5 7.85 16.15C7.5 15.81 7.5 15.26 7.85 14.92L10.76 12L7.85 9.08C7.5 8.74 7.5 8.19 7.85 7.85C8.19 7.5 8.74 7.5 9.08 7.85L12 10.76L14.92 7.85Z",
      fill: "currentColor"
    },
    {
      d: "M12 1.13C18.01 1.13 22.88 5.99 22.88 12C22.88 18.01 18.01 22.88 12 22.88C5.99 22.88 1.13 18.01 1.13 12C1.13 5.99 5.99 1.13 12 1.13ZM12 2.88C6.96 2.88 2.88 6.96 2.88 12C2.88 17.04 6.96 21.13 12 21.13C17.04 21.13 21.13 17.04 21.13 12C21.13 6.96 17.04 2.88 12 2.88Z",
      fill: "currentColor",
      fillRule: "evenodd",
      clipRule: "evenodd"
    }
  ],
};

// Toast type "warning".
export const CircleAlertGlyph: IconGlyph<"circleAlert", 400> = {
  name: "circleAlert",
  weight: 400,
  viewBox: "0 0 24 24",
  paths: [
    {
      d: "M12 15.47C12.41 15.47 12.75 15.59 13 15.82C13.26 16.05 13.39 16.36 13.39 16.74C13.39 17.12 13.26 17.42 13 17.65C12.75 17.88 12.41 18 12 18C11.59 18 11.25 17.88 11 17.65C10.74 17.42 10.62 17.12 10.62 16.74C10.62 16.36 10.74 16.05 11 15.82C11.25 15.59 11.59 15.47 12 15.47Z",
      fill: "currentColor"
    },
    {
      d: "M12 6C12.65 6 13.16 6.53 13.14 7.17L12.95 13.28C12.93 13.79 12.51 14.19 12 14.19C11.49 14.19 11.07 13.79 11.06 13.28L10.86 7.17C10.84 6.53 11.36 6 12 6Z",
      fill: "currentColor"
    },
    {
      d: "M12 1.13C18.01 1.13 22.88 5.99 22.88 12C22.88 18.01 18.01 22.88 12 22.88C5.99 22.88 1.13 18.01 1.13 12C1.13 5.99 5.99 1.13 12 1.13ZM12 2.88C6.96 2.88 2.88 6.96 2.88 12C2.88 17.04 6.96 21.13 12 21.13C17.04 21.13 21.13 17.04 21.13 12C21.13 6.96 17.04 2.88 12 2.88Z",
      fill: "currentColor",
      fillRule: "evenodd",
      clipRule: "evenodd"
    }
  ],
};

// Toast type "info".
export const CircleInfoGlyph: IconGlyph<"circleInfo", 400> = {
  name: "circleInfo",
  weight: 400,
  viewBox: "0 0 24 24",
  paths: [
    {
      d: "M12 9.22C12.69 9.22 13.25 9.78 13.25 10.48V17.24C13.25 17.94 12.69 18.5 12 18.5C11.3 18.5 10.74 17.94 10.74 17.24V10.48C10.74 9.78 11.3 9.22 12 9.22Z",
      fill: "currentColor"
    },
    {
      d: "M12 5.21C12.42 5.21 12.77 5.35 13.05 5.62C13.34 5.9 13.48 6.24 13.48 6.65C13.48 7.06 13.34 7.41 13.05 7.68C12.77 7.96 12.42 8.1 12 8.1C11.58 8.1 11.23 7.96 10.95 7.68C10.66 7.41 10.52 7.06 10.52 6.65C10.52 6.24 10.66 5.9 10.95 5.62C11.23 5.35 11.58 5.21 12 5.21Z",
      fill: "currentColor"
    },
    {
      d: "M12 1.13C18.01 1.13 22.88 5.99 22.88 12C22.88 18.01 18.01 22.88 12 22.88C5.99 22.88 1.13 18.01 1.13 12C1.13 5.99 5.99 1.13 12 1.13ZM12 2.88C6.96 2.88 2.88 6.96 2.88 12C2.88 17.04 6.96 21.13 12 21.13C17.04 21.13 21.13 17.04 21.13 12C21.13 6.96 17.04 2.88 12 2.88Z",
      fill: "currentColor",
      fillRule: "evenodd",
      clipRule: "evenodd"
    }
  ],
};
