// 统一的线性图标集（内联 SVG，不依赖图标库）
import React from 'react';

type IconProps = {
	size?: number;
	strokeWidth?: number;
	style?: React.CSSProperties;
};

const Base: React.FC<IconProps & {children: React.ReactNode}> = ({size = 16, strokeWidth = 1.8, style, children}) => (
	<svg
		width={size}
		height={size}
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		strokeWidth={strokeWidth}
		strokeLinecap="round"
		strokeLinejoin="round"
		style={style}
	>
		{children}
	</svg>
);

export const IconPlus: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<path d="M12 5v14M5 12h14" />
	</Base>
);

export const IconSparkles: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
		<path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z" />
	</Base>
);

export const IconRefresh: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<path d="M21 12a9 9 0 1 1-2.64-6.36" />
		<path d="M21 3v6h-6" />
	</Base>
);

export const IconUpload: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<path d="M12 16V4" />
		<path d="M7 9l5-5 5 5" />
		<path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
	</Base>
);

export const IconTrash: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<path d="M4 7h16" />
		<path d="M9 7V4h6v3" />
		<path d="M6 7l1 13h10l1-13" />
	</Base>
);

export const IconPlay: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<path d="M7 4.5l12 7.5-12 7.5v-15z" fill="currentColor" stroke="none" />
	</Base>
);

export const IconFilm: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<rect x="3" y="4" width="18" height="16" rx="2.5" />
		<path d="M7 4v16M17 4v16M3 9h4M17 9h4M3 15h4M17 15h4" />
	</Base>
);

export const IconImage: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<rect x="3" y="4" width="18" height="16" rx="2.5" />
		<circle cx="8.5" cy="9.5" r="1.5" />
		<path d="M21 15l-5-5-8 8" />
	</Base>
);

export const IconMic: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<rect x="9" y="3" width="6" height="11" rx="3" />
		<path d="M5 11a7 7 0 0 0 14 0" />
		<path d="M12 18v3M9 21h6" />
	</Base>
);

export const IconCode: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<path d="M8 7l-5 5 5 5" />
		<path d="M16 7l5 5-5 5" />
		<path d="M13.5 4l-3 16" />
	</Base>
);

export const IconChat: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<path d="M21 12a8.5 8.5 0 0 1-8.5 8.5c-1.4 0-2.7-.3-3.9-.9L3 21l1.4-5.1A8.5 8.5 0 1 1 21 12z" />
	</Base>
);

export const IconSend: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<path d="M21 3L10 14" />
		<path d="M21 3l-7 18-4-7-7-4 18-7z" />
	</Base>
);

export const IconCheck: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<path d="M4.5 12.5l5 5 10-11" />
	</Base>
);

export const IconX: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<path d="M6 6l12 12M18 6L6 18" />
	</Base>
);

export const IconFolder: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
	</Base>
);

export const IconAlert: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<circle cx="12" cy="12" r="9" />
		<path d="M12 7.5v5M12 16.2v.2" />
	</Base>
);

export const IconVolume: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5H4z" />
		<path d="M15.5 8.5a5 5 0 0 1 0 7" />
		<path d="M18 6a8.5 8.5 0 0 1 0 12" />
	</Base>
);

export const IconWand: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<path d="M4 20L15 9" />
		<path d="M14 4l1 2.5L17.5 7.5 15 8.5 14 11l-1-2.5L10.5 7.5 13 6.5 14 4z" />
		<path d="M19 13l.7 1.8 1.8.7-1.8.7L19 18l-.7-1.8-1.8-.7 1.8-.7L19 13z" />
	</Base>
);

export const IconDownload: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<path d="M12 4v12" />
		<path d="M7 11l5 5 5-5" />
		<path d="M4 20h16" />
	</Base>
);

export const IconLoader: React.FC<IconProps & {spin?: boolean}> = ({spin = true, ...p}) => (
	<Base {...p} style={{animation: spin ? 'spin 0.9s linear infinite' : undefined, ...p.style}}>
		<path d="M12 3a9 9 0 1 0 9 9" />
	</Base>
);

export const IconSettings: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<circle cx="12" cy="12" r="3" />
		<path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.9 19.3a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.7 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9.1A1.7 1.7 0 0 0 10.13 3V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.09a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1.03z" />
	</Base>
);

export const IconInfo: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<circle cx="12" cy="12" r="9" />
		<path d="M12 11v5" />
		<path d="M12 8h.01" />
	</Base>
);

export const IconKey: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<circle cx="8" cy="15" r="4" />
		<path d="M10.8 12.2L20 3" />
		<path d="M16 7l3 3" />
		<path d="M18.5 4.5l2 2" />
	</Base>
);

export const IconShield: React.FC<IconProps> = (p) => (
	<Base {...p}>
		<path d="M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6l7-3z" />
		<path d="M9 12l2 2 4-4" />
	</Base>
);
