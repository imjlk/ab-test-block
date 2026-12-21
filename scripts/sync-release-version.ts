import fs from 'node:fs';
import { RELEASE_VERSION } from './wordpress-org-utils';

// Rebuilding the submission must never increment its public version.
const check = process.argv.includes( '--check' );
const changed: string[] = [];

function sync( file: string, pattern: RegExp ) {
	const original = fs.readFileSync( file, 'utf8' );
	if ( ! pattern.test( original ) ) {
		throw new Error( 'Missing release version in ' + file );
	}
	const next = original.replace(
		pattern,
		( _, prefix: string ) => prefix + RELEASE_VERSION
	);
	if ( next !== original ) {
		changed.push( file );
		if ( ! check ) {
			fs.writeFileSync( file, next );
		}
	}
}

for ( const file of [
	'package.json',
	'src/blocks/experiment/block.json',
	'src/blocks/variant/block.json',
] ) {
	sync( file, /^([ \t]*"version"\s*:\s*")[^"]+/m );
}
sync( 'wptypia-ab-test-block.php', /^( \* Version:[ \t]*).+$/m );
sync( 'readme.txt', /^(Stable tag:[ \t]*).+$/m );
for ( const file of [
	'languages/wptypia-ab-test-block.pot',
	...fs
		.readdirSync( 'translations' )
		.filter( ( name ) => name.endsWith( '.po' ) )
		.map( ( name ) => 'translations/' + name ),
] ) {
	sync( file, /^("Project-Id-Version: WPTypia A\/B Test Block )[^\\"]+/m );
}

if ( check && changed.length ) {
	throw new Error(
		`Expected ${ RELEASE_VERSION } in ${ changed.join(
			', '
		) }. Run bun run release:prepare.`
	);
}
process.stdout.write( `Release version ${ RELEASE_VERSION } verified.\n` );
