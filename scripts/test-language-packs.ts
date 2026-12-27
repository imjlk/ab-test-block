// Assemble local translation fixtures outside the plugin and its SVN layout.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { catalogPath, locales } from './locales';
import { PLUGIN_SLUG } from './wordpress-org-utils';

const target = path.resolve( 'dist', 'test-language-packs', 'plugins' );
fs.mkdirSync( target, { recursive: true } );
// Core names the editor JSON after the script's unminified relative path.
const script = createHash( 'md5' )
	.update( 'build/blocks/experiment/index.js' )
	.digest( 'hex' );
for ( const { code, suffix } of locales ) {
	if ( ! suffix ) {
		continue;
	}
	const base = PLUGIN_SLUG + '-' + code;
	fs.copyFileSync(
		path.join( 'languages', base + '.mo' ),
		path.join( target, base + '.mo' )
	);
	fs.copyFileSync(
		catalogPath( code ),
		path.join( target, base + '-' + script + '.json' )
	);
}
process.stdout.write( 'Test language packs prepared in ' + target + '\n' );
