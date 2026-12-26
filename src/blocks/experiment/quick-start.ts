import type { BlockRecord } from './editor-types';
import type { VariantKey } from '../../types';

export type ButtonLabels = Record< VariantKey, string >;

export type ButtonTest = {
	labels: ButtonLabels;
	url: string;
	ids: string[];
};

export const TEMPLATE_LINK = '#starter-cta';

export function isSampleLink( value: string ) {
	return [ '', '#', TEMPLATE_LINK, '#subscribe' ].includes( value.trim() );
}

// Only create links to web pages or anchors. Reject protocol-relative URLs,
// browser-normalized backslashes and control characters before parsing.
export function isTestDestination( value: string ) {
	const url = value.trim();
	if ( isSampleLink( url ) || /[\s\u0000-\u001f\u007f<>"\\]/u.test( url ) ) {
		return false;
	}
	if ( /^\/(?!\/)|^#./.test( url ) ) {
		return true;
	}
	if ( ! /^https?:\/\/[^/?#]/i.test( url ) ) {
		return false;
	}
	try {
		const parsed = new URL( url );
		return !! parsed.hostname && ! parsed.username && ! parsed.password;
	} catch {
		return false;
	}
}

export function checkButtonLabels( labels: string[] ) {
	const cleaned = labels.map( ( label ) =>
		label.trim().replace( /\s+/g, ' ' ).normalize()
	);
	if ( cleaned.includes( '' ) ) {
		return 'empty';
	}
	return new Set( cleaned ).size === cleaned.length ? 'ready' : 'duplicate';
}

// core/button stores its text as RichText HTML. Treat quick-start input as text.
export function buttonText( label: string ) {
	return label
		.trim()
		.replace( /&/g, '&amp;' )
		.replace( /</g, '&lt;' )
		.replace( />/g, '&gt;' );
}

// Only offer the shared form when every variant is a single plain button.
// RichText, block bindings and different destinations need the native editor.
export function readButtonTest(
	keys: VariantKey[],
	variants: Map< VariantKey, BlockRecord >
): ButtonTest | undefined {
	const labels = { a: '', b: '', c: '' };
	const ids: string[] = [];
	let url = '';
	for ( const key of keys ) {
		const blocks = variants.get( key )?.innerBlocks;
		const group = blocks?.[ 0 ];
		const button = group?.innerBlocks?.[ 0 ];
		if (
			blocks?.length !== 1 ||
			group?.name !== 'core/buttons' ||
			group.innerBlocks?.length !== 1 ||
			button?.name !== 'core/button' ||
			button.innerBlocks?.length ||
			button.attributes.metadata ||
			button.attributes.tagName === 'button'
		) {
			return;
		}
		const link = String( button.attributes.url ?? '' );
		if (
			( ids.length && link !== url ) ||
			( link && ! isTestDestination( link ) )
		) {
			return;
		}
		const html = String( button.attributes.text ?? '' );
		const plain = html
			.replace( /&lt;/g, '<' )
			.replace( /&gt;/g, '>' )
			.replace( /&amp;/g, '&' );
		if ( buttonText( plain ) !== html || /[\r\n]/.test( plain ) ) {
			return;
		}
		ids.push( button.clientId );
		labels[ key ] = plain;
		url = link;
	}
	return { ids, labels, url };
}

export function templateButtonIds( blocks: BlockRecord[] ): string[] {
	const ids: string[] = [];
	for ( const block of blocks ) {
		if ( block.name === 'abtest-block/test' ) {
			continue;
		}
		if (
			block.name === 'core/button' &&
			block.attributes.url === TEMPLATE_LINK &&
			String( block.attributes.className ?? '' )
				.split( /\s+/ )
				.includes( 'abtest-cta' )
		) {
			ids.push( block.clientId );
		}
		if ( block.innerBlocks?.length ) {
			ids.push( ...templateButtonIds( block.innerBlocks ) );
		}
	}
	return ids;
}

// An image, anchor, binding or styled empty paragraph is still authored content.
export function isStarterTemplateSeedState( blocks: BlockRecord[] ) {
	if ( ! blocks.length ) {
		return true;
	}
	const [ block ] = blocks;
	return (
		blocks.length === 1 &&
		block.name === 'core/paragraph' &&
		! block.innerBlocks?.length &&
		! String( block.attributes.content ?? '' ).trim() &&
		Object.entries( block.attributes ).every(
			( [ key, value ] ) =>
				( [ 'content', 'placeholder', 'dropCap' ].includes( key ) &&
					( key !== 'dropCap' || ! value ) ) ||
				value === undefined
		)
	);
}
