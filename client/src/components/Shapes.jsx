// Геометрические фигуры списков GTD: у каждого списка — своя фигура и цвет.
// SVG с чернильным контуром: масштабируется без потери контура, в отличие от CSS-бордеров.
const C = {
  today: 'var(--list-today)',
  inbox: 'var(--list-inbox)',
  next: 'var(--list-next)',
  scheduled: 'var(--list-scheduled)',
  waiting: 'var(--list-waiting)',
  someday: 'var(--list-someday)',
  done: 'var(--list-done)',
  all: 'var(--list-all)',
  contexts: 'var(--paper)',
  projects: 'var(--blue-soft)',
  review: 'var(--violet-soft)',
  users: 'var(--orange-soft)',
};

const FIGURES = {
  today: (fill) => <rect x="1" y="1" width="14" height="14" fill={fill} />,
  inbox: (fill) => <circle cx="8" cy="8" r="7" fill={fill} />,
  next: (fill) => <rect x="1" y="1" width="14" height="14" fill={fill} />,
  scheduled: (fill) => <path d="M8 1.4 14.6 14.6H1.4z" fill={fill} />,
  waiting: (fill) => <path d="M8 1 15 8 8 15 1 8z" fill={fill} />,
  someday: (fill) => <path d="M3.5 3.5h9a3 3 0 0 1 3 3v9h-9a3 3 0 0 1-3-3z" fill={fill} transform="rotate(45 8 8)" />,
  done: (fill) => <path d="M1 8a7 7 0 0 1 14 0v7H1z" fill={fill} />,
  contexts: (fill) => <circle cx="8" cy="8" r="6.2" fill={fill} strokeDasharray="3 2.4" />,
  projects: (fill) => <path d="M15 1v10a4 4 0 0 1-4 4H1V1z" fill={fill} />,
  review: (fill) => <path d="M1 1h10a4 4 0 0 1 4 4v10H1z" fill={fill} />,
  users: (fill) => <path d="M8 1.6 14.4 8 8 14.4 1.6 8z" fill={fill} />,
};

let hatchCounter = 0;

/** Фигура списка. `list` — today | inbox | next | scheduled | waiting | someday | done | all | contexts | projects | review | users. */
export function ListShape({ list = 'next', size = 16, className }) {
  const hatch = `shape-hatch-${(hatchCounter += 1)}`;
  const fill = C[list] ?? C.next;
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
      stroke="var(--ink)"
      strokeWidth="2"
      strokeLinejoin="round"
    >
      {list === 'all' ? (
        <>
          <defs>
            <pattern id={hatch} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="4" height="4" fill="var(--paper)" />
              <rect width="2" height="4" fill="var(--ink)" />
            </pattern>
          </defs>
          <rect x="1" y="1" width="14" height="14" fill={`url(#${hatch})`} />
        </>
      ) : (
        (FIGURES[list] ?? FIGURES.next)(fill)
      )}
    </svg>
  );
}

export default ListShape;
