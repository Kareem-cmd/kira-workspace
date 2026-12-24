import { memo, useId } from 'react';

// A layered vector landscape. The ridges are drawn once and only the light sweeps move.
export const Horizon = memo(function Horizon() {
  const prefix = useId().replace(/:/g, '');
  const paint = (id: string) => 'url(#' + prefix + id + ')';
  const mountains = [
    'M0 138 31 128 52 139 82 120 97 125 142 105 195 134 222 143 286 110 314 117 345 93 367 112 392 105 453 141 487 132 541 156 610 129 680 171 900 170',
    'M0 108 25 128 61 139 76 135 110 153 136 148 178 164 219 153 252 158 295 141 318 146 360 131 418 87 450 100 502 134 532 131 585 151 640 139 831 190',
    'M0 150 54 161 105 155 141 170 175 169 229 183 286 163 330 161 374 154 399 139 423 143 476 117 493 124 505 121 568 158 606 160 673 134 830 201',
  ];
  return (
    <svg
      className="horizon"
      viewBox="0 0 860 240"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={prefix + 'sky'} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="var(--sky)" />
          <stop offset=".45" stopColor="var(--dusk)" />
          <stop offset=".74" stopColor="var(--flare)" />
          <stop offset="1" stopColor="var(--deep)" />
        </linearGradient>
        <radialGradient id={prefix + 'haze'}>
          <stop stopColor="var(--sun)" />
          <stop offset=".38" stopColor="var(--flare)" stopOpacity=".7" />
          <stop offset="1" stopColor="var(--flare)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={prefix + 'land'} x1="0" x2=".15" y1="0" y2=".9">
          <stop stopColor="var(--dusk)" />
          <stop offset=".8" stopColor="var(--deep)" />
        </linearGradient>
        <linearGradient id={prefix + 'front'} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="var(--mid)" />
          <stop offset=".8" stopColor="var(--deep)" />
        </linearGradient>
        <linearGradient id={prefix + 'ray'}>
          <stop stopColor="var(--sun)" stopOpacity=".06" />
          <stop offset=".42" stopColor="var(--sun)" />
          <stop offset=".76" stopColor="var(--flare)" />
          <stop offset="1" stopColor="var(--sun)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path fill={paint('sky')} d="M0 0H860V240H0z" />
      <ellipse cx="198" cy="155" rx="340" ry="169" fill={paint('haze')} />
      <g className="dust">
        {Array.from({ length: 92 }, (_, i) => (
          <circle
            key={i}
            cx={(i * 317.34) % 790}
            cy={(i * i * 13.337 + i * 20) % 129}
            r={i % 7 === 0 ? 1.15 : 0.66}
            fill="white"
            opacity={0.18 + (i % 5) * 0.13}
          />
        ))}
      </g>
      <g className="shooting">
        <path d="m354 60 87 -35" stroke={paint('ray')} strokeWidth="1.1" />
        <circle cx="354" cy="60" r="1.6" fill="white" />
      </g>
      <g stroke="var(--sun)" fill="none">
        {[137, 167, 209].map((x, i) => (
          <ellipse
            key={x}
            cx="194"
            cy="114"
            rx={x}
            ry={x * 0.75}
            strokeWidth=".7"
            opacity={0.33 - i * 0.065}
            strokeDasharray={i === 1 ? '2 5' : undefined}
          />
        ))}
      </g>
      {mountains.map((d, i) => (
        <g key={i}>
          <path
            d={d + ' V245 H0Z'}
            fill={i === 2 ? paint('front') : paint('land')}
            opacity={[0.34, 0.65, 1][i]}
          />
          <path
            d={d}
            fill="none"
            stroke={paint('ray')}
            strokeOpacity={0.75 - i * 0.12}
            strokeWidth=".9"
          />
        </g>
      ))}
      <g fill="none" stroke={paint('ray')}>
        {Array.from({ length: 22 }, (_, i) => (
          <path
            key={i}
            strokeWidth={i === 4 ? 1.45 : 0.76}
            opacity={i === 4 ? 0.92 : 0.44 - i * 0.013}
            d={`M-10 ${156 + i * 3.6} C126 ${137 + 6 * i} 155 ${243 - 2 * i} 312 ${180 + i * 3.7} S486 ${119 + i * 6} 690 ${191 + i * 4}`}
          />
        ))}
      </g>
      <path d="M-15 192 Q72 168 164 201T396 189T669 210V246H-15Z" fill="var(--deep)" opacity=".52" />
      <g className="beacons">
        {[31, 61, 98, 340, 418, 455, 493, 496, 560].map((x, i) => (
          <g key={i} transform={`translate(${x} ${[174, 187, 178, 175, 137, 146, 124, 128, 162][i]})`}>
            <circle r="4" fill="var(--sun)" opacity=".16" />
            <circle r="1.2" fill="#fff8ee" />
          </g>
        ))}
      </g>
    </svg>
  );
});
