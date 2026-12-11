const paths = {
  home: "M3 10.5 12 3l9 7.5 M5 9v12h5v-7h4v7h5V9",
  order: "M6 3h12v18l-3-2-3 2-3-2-3 2V3z M9 8h6 M9 12h6",
  list: "M5 5h14v14H5z M8 9h8 M8 13h8",
  box: "M3 7l9-5 9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10",
  settings: "M4 6h16 M4 12h16 M4 18h16 M8 4v4 M16 10v4 M9 16v4",
  person:
    "M15.5 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0z M4 21v-2a8 8 0 0 1 16 0v2",
  ship: "M2 6h12v11H2z M14 10h4l4 4v3h-8 M8 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M20 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0z",
  calendar: "M4 5h16v16H4z M4 10h16 M8 3v4 M16 3v4",
  arrow: "M4 12h15 M14 7l5 5-5 5",
  plus: "M12 5v14 M5 12h14",
  message: "M3 4h18v13H9l-6 4z M7 9h10 M7 13h6",
} as const;
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
