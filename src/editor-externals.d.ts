// WordPress supplies these editor SlotFill APIs through script dependencies.
declare module '@wordpress/editor' {
	export const PluginMoreMenuItem: import('@wordpress/element').ComponentType< {
		onClick: () => void;
		children: string;
		icon: string;
	} >;
}
declare module '@wordpress/plugins' {
	export function registerPlugin(
		name: string,
		options: { render: () => import('@wordpress/element').ReactNode }
	): void;
}
