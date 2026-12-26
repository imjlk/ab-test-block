import { buildReview } from './localization-review';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
	assertReleaseVersionConsistency,
	stageWordPressOrgLayout,
} from './wordpress-org-utils';

const version = assertReleaseVersionConsistency();
const release = path.resolve(
	'dist',
	'wptypia-ab-test-block-' +
		version +
		( process.argv.includes( '--review' ) ? '-review' : '' )
);
const staged = stageWordPressOrgLayout( path.join( release, 'svn' ) );
fs.copyFileSync(
	'wptypia-ab-test-block.zip',
	path.join( release, 'wptypia-ab-test-block.zip' )
);
const guide = fs
	.readFileSync( 'docs/guide.ko.html', 'utf8' )
	.replace(
		/src="([\w-]+\.png)"/g,
		( _, asset ) =>
			'src="data:image/png;base64,' +
			fs.readFileSync( path.join( 'docs', asset ) ).toString( 'base64' ) +
			'"'
	)
	.replace(
		/\.\.\/(\.wordpress-org\/[\w-]+\.png)/g,
		( _, asset ) =>
			'data:image/png;base64,' +
			fs.readFileSync( asset ).toString( 'base64' )
	);
fs.writeFileSync( path.join( release, 'guide.ko.html' ), guide );
for ( const document of [ '소개문.ko.md', 'submission.md' ] ) {
	fs.copyFileSync(
		path.join( 'docs', document ),
		path.join( release, document )
	);
}
buildReview( release );
fs.copyFileSync( 'tools/wp-cli.php', path.join( release, 'wp-cli.php' ) );
fs.copyFileSync(
	'languages/wptypia-ab-test-block.pot',
	path.join( release, 'wptypia-ab-test-block.pot' )
);
const translationsZip = path.join( release, 'translation-sources.zip' );
fs.rmSync( translationsZip, { force: true } );
execFileSync( 'zip', [
	'-q',
	'-X',
	'-r',
	translationsZip,
	'translations',
	'languages/wptypia-ab-test-block.pot',
] );
const assetsZip = path.join( release, 'wordpress-org-assets.zip' );
fs.rmSync( assetsZip, { force: true } );
execFileSync( 'zip', [ '-q', '-X', '-r', assetsZip, 'assets' ], {
	cwd: staged.targetRoot,
} );
process.stdout.write( 'Prepared ' + release + '\n' );
