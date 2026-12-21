import fs from 'node:fs';
import path from 'node:path';
import gettext from 'gettext-parser';
import { locales } from './locales';

type Entry = { msgid: string; msgid_plural?: string; msgstr: string[] };

function image( filename: string ) {
	return (
		'data:image/png;base64,' +
		fs
			.readFileSync( path.join( '.wordpress-org', filename ) )
			.toString( 'base64' )
	);
}

export function buildReview( release: string ) {
	const pot = gettext.po.parse(
		fs.readFileSync( 'languages/wptypia-ab-test-block.pot' )
	);
	const keys = Object.keys( pot.translations ).flatMap( ( context ) =>
		Object.keys( pot.translations[ context ] )
			.filter( Boolean )
			.map( ( id ) => ( { context, id } ) )
	);
	const dataset = locales.map( ( item ) => {
		const { code, suffix } = item;
		const catalog = suffix
			? gettext.po.parse(
					fs.readFileSync( 'translations/' + code + '.po', 'utf8' )
			  )
			: pot;
		return {
			...item,
			banner: image( 'banner-1544x500' + suffix + '.png' ),
			shots: [ 1, 2, 3, 4, 5, 6, 7 ].map( ( step ) =>
				image( 'screenshot-' + step + suffix + '.png' )
			),
			strings: keys.map( ( { context, id } ) => {
				const entry: Entry = catalog.translations[ context ][ id ];
				const forms = suffix
					? entry.msgstr
					: [ id, entry.msgid_plural ].filter( Boolean );
				return [ [ ...new Set( forms ) ].join( '\n' ), context ];
			} ),
		};
	} );
	const page = fs
		.readFileSync( 'docs/localization-review.template.html', 'utf8' )
		.replace(
			'>[]</script>',
			() =>
				'>' +
				JSON.stringify( dataset ).replace( /</g, '\\u003c' ) +
				'</script>'
		);
	fs.writeFileSync(
		path.join( release, 'localization-review.ko.html' ),
		page
	);
}
