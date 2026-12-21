import assert from 'node:assert/strict';
import fs from 'node:fs';
import gettext from 'gettext-parser';
import { locales, catalogPath } from './locales';

const template = gettext.po.parse(
	fs.readFileSync( 'languages/wptypia-ab-test-block.pot' )
);
const check = process.argv.includes( '--check' );
const only = check ? undefined : process.env.AB_TEST_BLOCK_LOCALE;
if ( ! check ) {
	fs.mkdirSync( 'languages/js', { recursive: true } );
}
const write = ( file: string, data: Buffer | string ) => {
	if ( check ) {
		assert.ok(
			fs.readFileSync( file ).equals( Buffer.from( data ) ),
			'Stale file ' + file
		);
	} else {
		fs.writeFileSync( file, data );
	}
};

function tokens( value: string ) {
	return (
		value.match(
			/%(?:\d+\$)?[ds%]|window\.(?:dataLayer|kexpLayer)|data-abtest-cta|\?abtest=|\?your_key=/g
		) ?? []
	).sort();
}

for ( const { code } of locales ) {
	if ( code === 'en_US' || ( only && only !== code ) ) {
		continue;
	}
	const po = gettext.po.parse(
		fs.readFileSync( 'translations/' + code + '.po', 'utf8' )
	);
	assert.equal( po.headers.language, code );
	const rule = po.headers[ 'plural-forms' ];
	const count = Number( rule.match( /nplurals=(\d+)/ )?.[ 1 ] );
	assert.ok( count >= 1 && count <= 6 );
	const messages: Record< string, unknown > = {
		'': { domain: 'messages', lang: code, 'plural-forms': rule },
	};
	const php = structuredClone( po );
	let total = 0;
	for ( const context of Object.keys( template.translations ) ) {
		const group = template.translations[ context ];
		for ( const id of Object.keys( group ).filter( Boolean ) ) {
			const original = group[ id ];
			const entry = po.translations[ context ]?.[ id ];
			const key = code + ' ' + id;
			assert.ok(
				entry && ! entry.comments?.flag?.includes( 'fuzzy' ),
				key
			);
			assert.equal( entry.msgid_plural, original.msgid_plural, key );
			assert.equal(
				entry.msgstr.length,
				original.msgid_plural ? count : 1,
				key
			);
			for ( const value of entry.msgstr ) {
				assert.ok(
					value.trim() &&
						! /<\/?[a-z]|[\u0000-\u001f\ufffd]/i.test( value ),
					key
				);
				assert.deepEqual( tokens( value ), tokens( id ), key );
			}
			const refs = original.comments.reference.split( /\s+/ );
			if ( refs.some( ( ref: string ) => ref.includes( '.js:' ) ) ) {
				messages[ context ? context + '\u0004' + id : id ] =
					entry.msgstr;
			}
			if (
				! refs.some( ( ref: string ) =>
					/\.(?:php|json)(?:$|:)/.test( ref )
				)
			) {
				delete php.translations[ context ][ id ];
			}
			total++;
		}
	}
	assert.ok(
		total >= 416 && Object.keys( messages ).length > 280,
		'Check POT extraction'
	);
	write(
		'languages/wptypia-ab-test-block-' + code + '.mo',
		gettext.mo.compile( php )
	);
	write(
		catalogPath( code ),
		JSON.stringify( {
			domain: 'messages',
			locale_data: { messages },
		} ) + '\n'
	);
	process.stdout.write( code + ' • ' + total + ' messages\n' );
}
