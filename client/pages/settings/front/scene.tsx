// The house is SVG markup built from numbers and `house.css` colours only (`art.ts`), never from anything typed; its
// walls are plain repeats with no identity of their own.
/* oxlint-disable react/no-danger, react/no-array-index-key */
import { Fragment, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { openState } from '#lib/subsystem';

import {
  CLOUD,
  lamp,
  MODULE_ART,
  noLogo,
  ROOMS,
  standing,
  type ModuleArtKey,
  type RoomKey,
  type RoomState,
} from './art.js';

/** The geometry of the approved sketch: the top floor, the slab, the ground floor and its base. */
const TOP = 96;
const SLAB = 10;
const ROOM = 148;
const BASE = 10;
const FLOOR = TOP + SLAB + ROOM;
export const SCENE_HEIGHT = FLOOR + BASE;

export interface SceneModule {
  readonly key: ModuleArtKey;
  readonly name: string;
  readonly off: boolean;
  /** What a click opens: the module's home, or the features page when it is off. */
  readonly to?: string;
}

export interface SceneRoom {
  readonly key: RoomKey;
  readonly name: string;
  readonly to?: string;
}

export interface SceneCompany {
  readonly name: string;
  readonly logo?: string;
}

/** A backup inside its deadline shows its time; anything else is the red dashed cloud; unknown draws none. */
export type SceneBackup = { readonly ok: boolean; readonly label: string };

const markup = (svg: string) => ({ __html: svg });

/** A room or an object that opens a page; drawn without a link when the viewer has nowhere to go. */
function Hit({
  to,
  label,
  lit,
  onLit,
  children,
}: {
  readonly to?: string;
  readonly label: string;
  readonly lit?: boolean;
  readonly onLit?: (on: boolean) => void;
  readonly children: ReactNode;
}): ReactElement {
  const hover = onLit
    ? {
        onMouseEnter: () => onLit(true),
        onMouseLeave: () => onLit(false),
        onFocus: () => onLit(true),
        onBlur: () => onLit(false),
      }
    : undefined;
  if (!to)
    return (
      <g aria-hidden {...hover}>
        {children}
      </g>
    );
  return (
    <Link
      to={to}
      state={openState(null)}
      aria-label={label}
      className='house-hit'
      data-lit={lit ? 'true' : undefined}
      {...hover}
    >
      {children}
    </Link>
  );
}

/** The last two words of the company's name, one to a line: what fits the signboard. */
function signLines(name: string): readonly string[] {
  return name.trim().split(/\s+/u).filter(Boolean).slice(-2);
}

export function Scene({
  width: W,
  modules,
  rooms,
  company,
  state,
  backup,
  lit,
  onLit,
}: {
  readonly width: number;
  readonly modules: readonly SceneModule[];
  readonly rooms: readonly SceneRoom[];
  readonly company?: SceneCompany;
  readonly state: RoomState;
  readonly backup?: SceneBackup;
  readonly lit?: RoomKey;
  readonly onLit: (room: RoomKey | undefined) => void;
}): ReactElement {
  const count = Math.max(1, rooms.length);
  const rw = W / count;
  const k = Math.min(1.12, (rw - 34) / 226);
  const at = (index: number) => rw * (index + 0.5);
  const has = (key: RoomKey) => rooms.some((room) => room.key === key);
  const board = W > 1000 ? 176 : 148;
  const x0 = has('company') ? board + 14 : 14;
  const companyRoom = rooms.find((room) => room.key === 'company');
  const serverRoom = rooms.find((room) => room.key === 'server');
  const signW = board - 12;
  const wide = board > 160;
  const logoW = wide ? 54 : 44;
  const logoX = wide ? 8 : 3;
  const textX = wide ? 86 : 71;
  const textRoom = signW + 5.5 - textX - 8;
  const serverIndex = rooms.findIndex((room) => room.key === 'server');
  const wireX = at(serverIndex) + 59 * k;
  // The upper floor ends before the cloud (56px each side of its wire), also when the page is wider than 1320px.
  const x1 = has('server')
    ? Math.min(W - 146 * Math.min(1, W / 1050) - 14, wireX - 61)
    : W - 14;
  const cw = (x1 - x0) / Math.max(1, modules.length);
  return (
    <svg
      data-slot='settings-house'
      width={W}
      height={SCENE_HEIGHT}
      viewBox={`0 0 ${W} ${SCENE_HEIGHT}`}
      fill='none'
      strokeLinejoin='round'
      strokeLinecap='round'
      className='block'
    >
      {modules.length > 0 ? (
        <g>
          {modules.map((module, index) => {
            const x = x0 + index * cw;
            const mid = x + cw / 2;
            const tip = Math.max(76, module.name.length * 8 + 22);
            return (
              <Hit key={module.key} to={module.to} label={module.name}>
                <rect
                  x={x}
                  y={8}
                  width={cw}
                  height={TOP - 8}
                  fill='var(--h-cell)'
                />
                <rect
                  x={x}
                  y={8}
                  width={cw}
                  height={TOP - 8}
                  fill={
                    module.off
                      ? 'var(--h-off)'
                      : `var(--m-${MODULE_ART[module.key].palette}-M)`
                  }
                  opacity='var(--h-op)'
                />
                <g
                  className='house-lift'
                  data-part={module.off ? 'module-off' : 'module'}
                  opacity={module.off ? 0.45 : undefined}
                  style={module.off ? { filter: 'grayscale(1)' } : undefined}
                  dangerouslySetInnerHTML={markup(
                    standing(module.key, mid, TOP, 60),
                  )}
                />
                <rect
                  className='house-focus'
                  x={x + 4}
                  y={11}
                  width={cw - 8}
                  height={TOP - 14}
                  rx={6}
                />
                <g className='house-tip' aria-hidden data-part='tip'>
                  <rect
                    x={mid - tip / 2}
                    y={20}
                    width={tip}
                    height={24}
                    rx={7}
                    fill='var(--h-tip)'
                  />
                  <text
                    x={mid}
                    y={36.5}
                    textAnchor='middle'
                    fontSize={13}
                    fontWeight={600}
                    fill='var(--h-tip-text)'
                  >
                    {module.name}
                  </text>
                </g>
              </Hit>
            );
          })}
          {Array.from({ length: modules.length + 1 }, (_, index) => (
            <rect
              key={index}
              x={x0 + index * cw - 3}
              y={8}
              width={6}
              height={TOP - 8}
              fill='var(--h-D)'
            />
          ))}
          <rect
            x={x0 - 13}
            y={0}
            width={x1 - x0 + 26}
            height={6}
            rx={3}
            fill='var(--h-M)'
          />
          <rect
            x={x0 - 13}
            y={4}
            width={x1 - x0 + 26}
            height={6}
            rx={2}
            fill='var(--h-D)'
          />
        </g>
      ) : null}
      <rect
        y={TOP}
        width={W}
        height={SCENE_HEIGHT - TOP}
        fill='var(--h-cell)'
      />
      <rect
        y={TOP}
        width={W}
        height={SCENE_HEIGHT - TOP}
        fill='var(--h-tint)'
      />
      {rooms.map((room, index) => (
        <Hit
          key={room.key}
          to={room.to}
          label={room.name}
          lit={lit === room.key}
          onLit={(on) => onLit(on ? room.key : undefined)}
        >
          <rect
            className='house-glow'
            x={at(index) - rw / 2}
            y={TOP + SLAB}
            width={rw}
            height={ROOM}
            fill='var(--h-w)'
          />
          <rect
            className='house-focus'
            x={at(index) - rw / 2 + 6}
            y={TOP + SLAB + 3}
            width={rw - 12}
            height={ROOM - 6}
            rx={8}
          />
          <g
            className='house-lift'
            dangerouslySetInnerHTML={markup(
              lamp(at(index) + ROOMS[room.key].lamp * k, TOP + SLAB, 1.05) +
                `<g transform="translate(${at(index)} ${FLOOR}) scale(${k})">${ROOMS[room.key].draw(state)}</g>`,
            )}
          />
        </Hit>
      ))}
      {companyRoom && company ? (
        <Hit
          to={companyRoom.to}
          label={company.name || companyRoom.name}
          onLit={(on) => onLit(on ? 'company' : undefined)}
        >
          <g className='house-lift' data-part='signboard'>
            <path
              d={`M36 70V${TOP}M${signW - 14} 70V${TOP}`}
              stroke='var(--h-D)'
              strokeWidth={5}
              strokeLinecap='butt'
            />
            <rect
              className='house-focus'
              x={5.5}
              y={25.5}
              width={signW}
              height={48}
              rx={8}
              fill='var(--h-cell)'
              stroke='var(--h-D)'
              strokeWidth={3.5}
            />
            {company.logo ? (
              <>
                <rect
                  x={12 + logoX}
                  y={32}
                  width={logoW + 4}
                  height={35}
                  rx={4}
                  fill='#fff'
                />
                <image
                  data-part='logo'
                  href={company.logo}
                  x={14 + logoX}
                  y={34}
                  width={logoW}
                  height={31}
                  preserveAspectRatio='xMidYMid meet'
                />
              </>
            ) : (
              <g
                data-part='logo-missing'
                dangerouslySetInnerHTML={markup(
                  noLogo(17 + logoX, 33.5, logoW - 12),
                )}
              />
            )}
            {signLines(company.name).map((line, index) => (
              <Fragment key={index}>
                <text
                  x={textX}
                  y={45.5 + index * 19}
                  fontSize={14}
                  fontWeight={700}
                  fill='var(--h-tx)'
                  textLength={line.length > 7 ? textRoom : undefined}
                  lengthAdjust='spacingAndGlyphs'
                >
                  {line.toLocaleUpperCase('vi')}
                </text>
              </Fragment>
            ))}
          </g>
        </Hit>
      ) : null}
      <rect y={TOP} width={W} height={6} fill='var(--h-M)' />
      <rect y={TOP + 5} width={W} height={5} fill='var(--h-D)' />
      {serverRoom && backup ? (
        <Hit
          to={serverRoom.to}
          label={backup.label}
          onLit={(on) => onLit(on ? 'server' : undefined)}
        >
          <path
            d={`M${wireX} ${TOP + SLAB}V${FLOOR - 121 * k}`}
            stroke={backup.ok ? 'var(--h-M)' : 'var(--h-red)'}
            strokeWidth={3}
            strokeDasharray={backup.ok ? undefined : '.1 6.5'}
          />
          <g
            className='house-lift'
            data-part={backup.ok ? 'cloud' : 'cloud-missing'}
            transform={`translate(${wireX - 57} ${TOP - 61})`}
          >
            <path
              className='house-focus'
              d={CLOUD}
              fill='var(--h-cell)'
              stroke={backup.ok ? 'var(--h-M)' : 'var(--h-red)'}
              strokeWidth={backup.ok ? 3 : 2.5}
              strokeDasharray={backup.ok ? undefined : '6 6'}
            />
            {backup.ok ? (
              <>
                <path
                  d='M27 37l6.5 6.5L45 31'
                  stroke='var(--h-good)'
                  strokeWidth={5}
                />
                <text
                  x={54}
                  y={42.5}
                  fontSize={14}
                  fontWeight={650}
                  fill='var(--h-tx)'
                >
                  {backup.label.slice(-5)}
                </text>
              </>
            ) : (
              <>
                <path d='M57 20v16' stroke='var(--h-red)' strokeWidth={5.5} />
                <circle cx={57} cy={46} r={3.2} fill='var(--h-red)' />
              </>
            )}
          </g>
        </Hit>
      ) : null}
      {Array.from({ length: count + 1 }, (_, index) => (
        <rect
          key={index}
          x={Math.min(Math.max(rw * index - 3, 0), W - 6)}
          y={TOP + SLAB}
          width={6}
          height={ROOM}
          fill='var(--h-D)'
        />
      ))}
      <rect y={FLOOR} width={W} height={BASE} fill='var(--h-D)' />
    </svg>
  );
}

/** One room standing alone, for narrow screens: the server's room takes the cloud inside it when it is big enough. */
export function RoomPicture({
  room,
  width,
  height,
  scale: k,
  state,
  backup,
}: {
  readonly room: RoomKey;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly state: RoomState;
  readonly backup?: SceneBackup;
}): ReactElement {
  const big = height > 110;
  const x = width / 2 - (big && room === 'server' ? 34 : 0);
  const floor = height - 7;
  let svg = big ? lamp(x + ROOMS[room].lamp * k, 0, k) : '';
  if (big && room === 'server' && backup) {
    const color = backup.ok ? 'var(--h-M)' : 'var(--h-red)';
    svg += `<path d="M${x + 110 * k + 3} ${floor - 96}H${width - 41}V46" stroke="${color}" stroke-width="3" ${backup.ok ? '' : 'stroke-dasharray=".1 6.5"'}/>`;
    svg += `<g transform="translate(${width - 78} 8) scale(.66)"><path d="${CLOUD}" fill="var(--h-cell)" stroke="${color}" stroke-width="3" ${backup.ok ? '' : 'stroke-dasharray="6 6"'}/>`;
    svg += backup.ok
      ? '<path d="M38 37l10 10 20-22" stroke="var(--h-good)" stroke-width="7"/></g>'
      : '<path d="M57 20v16" stroke="var(--h-red)" stroke-width="5.5"/><circle cx="57" cy="46" r="3.2" fill="var(--h-red)"/></g>';
  }
  svg += `<g transform="translate(${x} ${floor}) scale(${k})">${ROOMS[room].draw(state)}</g>`;
  svg += `<rect y="${floor}" width="${width}" height="7" fill="var(--h-D)"/>`;
  return (
    <svg
      aria-hidden
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      fill='none'
      strokeLinejoin='round'
      strokeLinecap='round'
      className='block max-w-full'
      dangerouslySetInnerHTML={markup(svg)}
    />
  );
}
